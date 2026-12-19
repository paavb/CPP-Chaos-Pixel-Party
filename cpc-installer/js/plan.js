// What the installer writes, worked out and checked before anything is written. No browser APIs here, so the
// Node tests (cpc-installer/test/) run exactly this code against simulated badge flash.
//
// Safety rules enforced in code, not only in the UI:
//  - the partition table must carry a correct MD5 entry, be well formed (aligned, inside the 16 MB flash, no
//    overlaps, unique labels) and have exactly one AppFS partition, at 0x420000 and exactly 8 MB (the WHY2025
//    launcher layout); anything else: no write;
//  - the AppFS metadata must be valid, or the whole metadata sector erased (a never-used AppFS). Damaged or
//    unreadable metadata is refused: treating it as empty would make the badge forget every other app;
//  - an install only uses pages that are free now (the old CPC copy stays intact until the commit), data first,
//    then one metadata copy: the one that is not current (A/B with serial and CRC32: the commit is atomic);
//  - every write lies inside the AppFS partition, writes do not overlap, data never goes into the metadata
//    sector or into a page that was in use: bootloader, partition table, launcher, NVS, /int and the ESP32-C6
//    firmware are never written by this tool.
import { readMeta, listApps, addApp, commitMeta, removeApp, freeBytes, metadataState, SECTOR, META_COPY_SIZE } from "./appfs.js";
import { md5 } from "./md5.js";
import { parseImage } from "./esp_image.js";

import { FLASH_SIZE } from "./limits.js";
export { MAX_APP_SIZE, FLASH_SIZE } from "./limits.js";

// The app's identity in AppFS and on the SD card. Permanent: see docs/APP_IDENTITY.md before changing it.
// The slug is unchanged since CPC 0.1.0 so that CPP installs as an update of CPC, not as a second app.
export const CPC_APP = {
  slug: "io.github.chaospaintcanvas.cpc",
  title: "Chaos Pixel Party",
};
// Titles this app had before (an app with one of these under another slug is the same app).
export const LEGACY_TITLES = ["Chaos Paint Canvas"];

export const PT_OFFSET = 0x8000;
export const PT_SIZE = 0xc00;
export const APPFS_TYPE = 0x43;
export const APPFS_SUBTYPE = 0x03;
export const WHY2025_APPFS = { offset: 0x420000, size: 0x800000 };

export class PlanError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

const td = new TextDecoder();
const hex = (n) => "0x" + n.toString(16);

// ESP-IDF partition table: 32-byte entries (magic 0x50AA), then the MD5 entry (0xEBEB, 14 x 0xFF, MD5 of all
// entries before it), then 0xFF. The WHY2025 launcher table has the MD5 entry; without it, no write.
export function parsePartitionTable(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
  let o = 0;
  for (; o + 32 <= bytes.length; o += 32) {
    const magic = dv.getUint16(o, true);
    if (magic !== 0x50aa) break;
    const label = bytes.subarray(o + 12, o + 28);
    const end = label.indexOf(0);
    parts.push({
      type: bytes[o + 2],
      subtype: bytes[o + 3],
      offset: dv.getUint32(o + 4, true),
      size: dv.getUint32(o + 8, true),
      label: td.decode(end < 0 ? label : label.subarray(0, end)),
      flags: dv.getUint32(o + 28, true),
    });
  }
  if (!parts.length)
    throw new PlanError("No partition table found on this badge. Is it a WHY2025 badge with the Tanmatsu launcher?", "PT_MISSING");
  if (o + 32 > bytes.length || dv.getUint16(o, true) !== 0xebeb)
    throw new PlanError("The badge's partition table has no checksum entry. Nothing was written.", "PT_NO_MD5");
  const stored = [...bytes.subarray(o + 16, o + 32)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (md5(bytes.subarray(0, o)) !== stored || !bytes.subarray(o + 2, o + 16).every((b) => b === 0xff))
    throw new PlanError("The badge's partition table failed its checksum (a read error or a damaged table). " +
      "Nothing was written. Reconnect and try again.", "PT_BAD_MD5");
  return parts;
}

// Structure: aligned, inside the flash, after the table, no overlaps, unique labels.
export function validatePartitions(parts) {
  const labels = new Set();
  for (const p of parts) {
    const align = p.type === 0x00 ? 0x10000 : 0x1000;  // app partitions on 64 KB, data on 4 KB
    if (p.size === 0 || p.offset % align || p.size % 0x1000)
      throw new PlanError(`Partition "${p.label}" is not aligned (${hex(p.offset)}, ${hex(p.size)}).`, "PT_BAD");
    if (p.offset < PT_OFFSET + 0x1000 || p.offset + p.size > FLASH_SIZE)
      throw new PlanError(`Partition "${p.label}" lies outside the usable flash (${hex(p.offset)}).`, "PT_BAD");
    if (labels.has(p.label)) throw new PlanError(`Two partitions are called "${p.label}".`, "PT_BAD");
    labels.add(p.label);
  }
  const sorted = [...parts].sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].offset < sorted[i - 1].offset + sorted[i - 1].size)
      throw new PlanError(`Partitions "${sorted[i - 1].label}" and "${sorted[i].label}" overlap.`, "PT_BAD");
  return parts;
}

export function findAppfs(parts) {
  validatePartitions(parts);
  const all = parts.filter((p) => p.type === APPFS_TYPE && p.subtype === APPFS_SUBTYPE);
  if (!all.length) {
    const labels = parts.map((p) => p.label).join(", ");
    throw new PlanError(`This badge has no app storage (AppFS) partition (it has: ${labels}). It is probably still ` +
      "running the original BadgeVMS firmware. CPP is an app for the Tanmatsu launcher: install the launcher " +
      "first (see 'Before you start'), then come back.", "NO_APPFS");
  }
  if (all.length > 1) throw new PlanError("This badge has more than one AppFS partition: unknown layout, nothing written.", "PT_BAD");
  const appfs = all[0];
  if (appfs.offset !== WHY2025_APPFS.offset || appfs.size !== WHY2025_APPFS.size)
    throw new PlanError(`App storage is at ${hex(appfs.offset)} with ${appfs.size} bytes; the WHY2025 launcher has it at ` +
      `${hex(WHY2025_APPFS.offset)} with 8 MB. This installer only writes to that known layout.`, "APPFS_LAYOUT");
  return appfs;
}

// The AppFS metadata as read from the badge: valid, or erased (never used), or refused.
export function readAppfsMeta(sector0, appfs) {
  const state = metadataState(sector0);
  if (state === "corrupt")
    throw new PlanError("The badge's app list (AppFS metadata) could not be read correctly or is damaged. Nothing " +
      "was written: installing now could make the badge forget its other apps. Restart the badge into the launcher " +
      "(it checks and repairs its app storage), then try again.", "APPFS_CORRUPT");
  return readMeta(sector0, appfs.size);
}

export function checkImage(data) {
  parseImage(data);  // header, chip, size, structure; the hashes are checked by validateImage (async)
  return true;
}

// Every write inside the partition, no overlaps, data only into pages that were free, exactly one metadata
// write, last, into the copy that is not current. Throws before anything is written.
export function validatePlan(writes, appfs, oldMeta) {
  const ranges = [];
  writes.forEach((w, i) => {
    const end = w.address + w.data.length;
    if (!w.data.length || w.address < appfs.offset || end > appfs.offset + appfs.size)
      throw new PlanError(`Refusing to write ${hex(w.address)}..${hex(end)}: outside the app storage partition.`, "PLAN_OUTSIDE");
    for (const [a, b] of ranges)
      if (w.address < b && end > a) throw new PlanError("The write plan overlaps itself.", "PLAN_OVERLAP");
    ranges.push([w.address, end]);
    const rel = w.address - appfs.offset;
    const isMeta = rel < SECTOR;
    if (isMeta !== (i === writes.length - 1))
      throw new PlanError("The app list must be written last, and only once.", "PLAN_ORDER");
    if (isMeta) {
      const current = oldMeta.fresh ? -1 : oldMeta.index;
      if ((rel !== 0 && rel !== META_COPY_SIZE) || w.data.length !== META_COPY_SIZE || rel / META_COPY_SIZE === current)
        throw new PlanError("The app list update would overwrite the current copy.", "PLAN_META");
    } else {
      if (rel % SECTOR) throw new PlanError("App data must start on a 64 KB page.", "PLAN_ALIGN");
      // page n is the 64 KB sector n + 1; its descriptor's "used" byte (offset 117) must say free (0xFF)
      const first = rel / SECTOR - 1, count = Math.ceil(w.data.length / SECTOR);
      for (let page = first; page < first + count; page++)
        if (oldMeta.raw[128 + page * 128 + 117] !== 0xff)
          throw new PlanError(`Page ${page} is in use by an installed app: refusing to write it.`, "PLAN_PAGE_IN_USE");
    }
  });
  return writes;
}

// Kept for the existing tests and callers: the partition guard alone.
export function guardWrites(writes, appfs) {
  for (const w of writes) {
    const end = w.address + w.data.length;
    if (w.address < appfs.offset || end > appfs.offset + appfs.size || w.data.length === 0)
      throw new PlanError(`Refusing to write ${hex(w.address)}..${hex(end)}: outside the app storage partition.`, "PLAN_OUTSIDE");
  }
  return writes;
}

// Install or update one app, keeping the others. Returns the checked writes: data pages, then the commit.
export function planInstall(sector0, appfs, { slug, title, revision, data }) {
  checkImage(data);
  const oldMeta = readAppfsMeta(sector0, appfs);
  const meta = readAppfsMeta(sector0, appfs);  // the copy that is changed; oldMeta stays as read
  const before = listApps(meta);
  // another copy of the same app under another slug (an older or hand-made install): never a second CPC.
  // The slug rule only applies when the app being installed is a CPC itself.
  const cpcLike = (s) => /chaos.?(paint|pixel)/i.test(s);
  const sameTitle = (t) => t === title || (cpcLike(slug) && LEGACY_TITLES.includes(t));
  const twin = before.find((a) => a.slug !== slug && (sameTitle(a.title) || (cpcLike(slug) && cpcLike(a.slug))));
  if (twin)
    throw new PlanError(`"${title}" is already installed under another name (${twin.slug}). Remove that copy in the ` +
      "launcher first, so the badge does not end up with two.", "DUPLICATE_TITLE");
  const freeBefore = freeBytes(meta);
  const writes = addApp(meta, { slug, title, version: revision || 1, data })
    .map((w) => ({ address: appfs.offset + w.offset, data: w.data }));
  const c = commitMeta(meta);
  writes.push({ address: appfs.offset + c.offset, data: c.data });
  validatePlan(writes, appfs, oldMeta);
  return {
    before, after: listApps(meta), freeBefore, freeAfter: freeBytes(meta), freshAppfs: !!oldMeta.fresh,
    update: before.some((a) => a.slug === slug), writes,
  };
}

export function planRemove(sector0, appfs, slug) {
  const oldMeta = readAppfsMeta(sector0, appfs);
  const meta = readAppfsMeta(sector0, appfs);
  const before = listApps(meta);
  if (!removeApp(meta, slug)) return { before, after: before, writes: [] };
  const c = commitMeta(meta);
  const writes = validatePlan([{ address: appfs.offset + c.offset, data: c.data }], appfs, oldMeta);
  return { before, after: listApps(meta), writes };
}

// The files for /sd/apps/<slug>/ (the launcher lists apps there and copies one into AppFS when started).
export function sdFiles(metadata, icons, exeName, data) {
  return [
    [`apps/${CPC_APP.slug}/metadata.json`, new TextEncoder().encode(JSON.stringify(metadata, null, 2))],
    ...Object.entries(icons).map(([name, bytes]) => [`apps/${CPC_APP.slug}/${name}`, bytes]),
    [`apps/${CPC_APP.slug}/${exeName}`, data],
  ];
}
