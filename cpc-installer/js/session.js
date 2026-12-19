// The installer's work on a connected badge, independent of the page: verified reads, the plan, the user's
// confirmation, a check that the badge did not change since it was read, the writes, and an independent
// read-back. `loader` is esptool-js's ESPLoader (or a simulation in the tests).
import { SECTOR, listApps, freeBytes } from "./appfs.js";
import { md5 } from "./md5.js";
import { verifiedRead, badgeMd5, requireStub } from "./flashio.js";
import {
  PT_OFFSET, PT_SIZE, CPC_APP, PlanError, parsePartitionTable, findAppfs, readAppfsMeta, planInstall, planRemove, validatePlan,
} from "./plan.js";

const hex = (n) => "0x" + n.toString(16);

// Reads (verified) what the badge has: partition table, AppFS metadata, installed CPC and its version.
export async function inspect(loader) {
  requireStub(loader);  // no stub, no checksums: stop before the first read
  const appfs = findAppfs(parsePartitionTable(await verifiedRead(loader, PT_OFFSET, PT_SIZE)));
  const sector0 = await verifiedRead(loader, appfs.offset, SECTOR);
  const meta = readAppfsMeta(sector0, appfs);
  const apps = listApps(meta);
  const cpc = apps.find((a) => a.slug === CPC_APP.slug) || null;
  let cpcVersion = "";
  if (cpc) {  // esp_app_desc_t.version of the installed copy (image offset 48)
    const head = await verifiedRead(loader, appfs.offset + (cpc.first + 1) * SECTOR, 112);
    const magic = head[32] | (head[33] << 8) | (head[34] << 16) | (head[35] << 24);
    if (head[0] === 0xe9 && magic >>> 0 === 0xabcd5432) {
      const v = head.subarray(48, 80);
      cpcVersion = new TextDecoder().decode(v.subarray(0, v.indexOf(0) < 0 ? 32 : v.indexOf(0)));
    }
  }
  return { appfs, sector0, meta, apps, cpc, cpcVersion, free: freeBytes(meta) };
}

// What the confirmation screen shows.
export function describeInstall(state, plan, image) {
  const dataWrites = plan.writes.slice(0, -1), metaWrite = plan.writes.at(-1);
  return {
    action: plan.update ? "update" : "install",
    currentVersion: state.cpc ? (state.cpcVersion || "unknown") : null,
    currentRevision: state.cpc ? state.cpc.version : null,
    newVersion: image.version,
    newRevision: image.revision,
    // same or lower revision than installed: a reinstall or a downgrade, said plainly on the confirmation screen
    note: !state.cpc ? "" : image.revision === state.cpc.version ? "Same revision as installed: this reinstalls it." :
      image.revision < state.cpc.version ? `Older than the installed revision ${state.cpc.version}: this is a downgrade.` : "",
    needBytes: dataWrites.reduce((n, w) => n + Math.ceil(w.data.length / SECTOR) * SECTOR, 0),
    freeBytes: plan.freeBefore,
    kept: state.apps.filter((a) => a.slug !== CPC_APP.slug).map((a) => a.title || a.slug),
    regions: [
      ...dataWrites.map((w) => ({ from: hex(w.address), to: hex(w.address + w.data.length - 1), what: "CPP app data (free pages)" })),
      { from: hex(metaWrite.address), to: hex(metaWrite.address + metaWrite.data.length - 1), what: "app list (the copy not in use)" },
    ],
    appfs: `${hex(state.appfs.offset)}–${hex(state.appfs.offset + state.appfs.size - 1)}`,
  };
}

async function writeAll(loader, writes, onProgress) {
  const total = writes.reduce((n, w) => n + w.data.length, 0);
  const offs = writes.map((_, i) => writes.slice(0, i).reduce((n, w) => n + w.data.length, 0));
  await loader.writeFlash({
    fileArray: writes.map((w) => ({ data: w.data, address: w.address })),
    flashMode: "keep", flashFreq: "keep", flashSize: "keep", eraseAll: false, compress: true,
    reportProgress: (i, written, size) => onProgress && onProgress((offs[i] + (written / size) * writes[i].data.length) / total),
    calculateMD5Hash: md5,  // esptool-js compares each region's MD5 after writing
  });
}

// The badge must still hold exactly what the plan was made from (nothing else wrote to it in between).
async function unchanged(loader, appfs, sector0) {
  const now = await badgeMd5(loader, appfs.offset, SECTOR);
  if (now !== md5(sector0))
    throw new PlanError("The badge's app storage changed since it was read. Nothing was written; start again.", "BADGE_CHANGED");
}

// Independent check after writing: every region's MD5 computed by the badge, and the app list read back.
async function verifyWritten(loader, appfs, writes, expectSlugRevision) {
  for (const w of writes)
    if ((await badgeMd5(loader, w.address, w.data.length)) !== md5(w.data))
      throw new PlanError(`Verification failed at ${hex(w.address)}: the badge holds different data.`, "VERIFY_FAILED");
  const meta = readAppfsMeta(await verifiedRead(loader, appfs.offset, SECTOR), appfs);
  const apps = listApps(meta);
  if (expectSlugRevision) {
    const c = apps.find((a) => a.slug === expectSlugRevision.slug);
    if (!c || c.version !== expectSlugRevision.revision)
      throw new PlanError("Verification failed: the app list on the badge does not show the new CPP.", "VERIFY_FAILED");
  }
  return apps;
}

// ui: { stage(name), confirm(summary) -> Promise<bool>, progress(fraction), log(text) }
export async function install(loader, image, ui) {
  ui.stage("read");
  const state = await inspect(loader);
  ui.stage("plan");
  const plan = planInstall(state.sector0, state.appfs, { ...CPC_APP, revision: image.revision, data: image.data });
  const summary = describeInstall(state, plan, image);
  if (!(await ui.confirm(summary))) return { cancelled: true, summary };
  validatePlan(plan.writes, state.appfs, readAppfsMeta(state.sector0, state.appfs));  // once more, right before
  await unchanged(loader, state.appfs, state.sector0);
  ui.stage("write");
  for (const w of plan.writes) ui.log(`write ${hex(w.address)} ${w.data.length} bytes`);
  await writeAll(loader, plan.writes, ui.progress);
  ui.stage("verify");
  const apps = await verifyWritten(loader, state.appfs, plan.writes, { slug: CPC_APP.slug, revision: image.revision });
  return { cancelled: false, summary, apps };
}

export async function remove(loader, ui) {
  ui.stage("read");
  const state = await inspect(loader);
  ui.stage("plan");
  const plan = planRemove(state.sector0, state.appfs, CPC_APP.slug);
  if (!plan.writes.length) return { cancelled: false, notInstalled: true, apps: state.apps };
  const summary = {
    action: "remove", currentVersion: state.cpcVersion || "unknown", currentRevision: state.cpc.version,
    kept: state.apps.filter((a) => a.slug !== CPC_APP.slug).map((a) => a.title || a.slug),
    regions: [{ from: hex(plan.writes[0].address), to: hex(plan.writes[0].address + plan.writes[0].data.length - 1), what: "app list (the copy not in use)" }],
  };
  if (!(await ui.confirm(summary))) return { cancelled: true, summary };
  await unchanged(loader, state.appfs, state.sector0);
  ui.stage("write");
  await writeAll(loader, plan.writes, ui.progress);
  ui.stage("verify");
  const apps = await verifyWritten(loader, state.appfs, plan.writes, null);
  if (apps.some((a) => a.slug === CPC_APP.slug))
    throw new PlanError("Verification failed: CPP is still in the app list.", "VERIFY_FAILED");
  return { cancelled: false, summary, apps };
}
