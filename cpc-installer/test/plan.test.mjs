// Installer planning against a simulated 16 MB badge flash made from the real WHY2025 launcher partition table
// and empty AppFS image (sebastius/why2025-tanmatsu docs/firmware/p4, aa9f1bd). Writes AppFS images to out/ for
// verify_appfs.py, which reads them with the AppFS project's own Python reader.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  parsePartitionTable, findAppfs, planInstall, planRemove, guardWrites, validatePlan, checkImage, readAppfsMeta,
  CPC_APP, LEGACY_TITLES, PT_OFFSET, PT_SIZE, MAX_APP_SIZE, WHY2025_APPFS,
} from "../js/plan.js";
import { SECTOR, readMeta, listApps, metadataState } from "../js/appfs.js";
import { testDir, makeFlash, applyWrites, makeImage, appBytes, ok, count } from "./helpers.mjs";

const throwsCode = (fn, code, what) => {
  try { fn(); } catch (e) { ok(e.code === code, `${what}: expected ${code}, got ${e.code}: ${e.message}`); return e; }
  ok(false, `${what}: expected ${code}, nothing thrown`);
};

let flash = makeFlash();
const pt = () => flash.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE);
const parts = parsePartitionTable(pt());
console.log(parts.map((p) => `${p.label}@0x${p.offset.toString(16)}+0x${p.size.toString(16)}`).join(" "));
const appfs = findAppfs(parts);
ok(appfs.offset === 0x420000 && appfs.size === 8 * 1024 * 1024, "WHY2025 AppFS location");
const sector0 = () => flash.slice(appfs.offset, appfs.offset + SECTOR);
const appsNow = () => listApps(readMeta(sector0(), appfs.size));
const pageBytes = (a) => appBytes(flash, appfs.offset, readMeta(sector0(), appfs.size), a);
const snapshot = flash.slice();

// ---------------------------------------------------------------- normal life: install, other app, update, remove
const cpc1 = makeImage(1_300_000, 1);
let p = planInstall(sector0(), appfs, { ...CPC_APP, revision: 1, data: cpc1 });
ok(p.before.length === 0 && !p.update && p.freshAppfs === false, "first install into the launcher's empty AppFS");
applyWrites(flash, p.writes);
ok(appsNow().map((a) => a.slug).join() === CPC_APP.slug, "CPC listed");

const other = makeImage(700_000, 2, "other-1.0");
p = planInstall(sector0(), appfs, { slug: "com.github.sebastius.sshterm", title: "SSH Terminal", revision: 5, data: other });
applyWrites(flash, p.writes);
ok(appsNow().length === 2, "another app installed next to CPC");
const otherBytes = pageBytes(appsNow().find((a) => a.slug.includes("sshterm")));

const oldCpc = appsNow().find((a) => a.slug === CPC_APP.slug);
const cpc2 = makeImage(1_500_000, 3);
p = planInstall(sector0(), appfs, { ...CPC_APP, revision: 2, data: cpc2 });
ok(p.update && p.before.length === 2 && p.after.length === 2, "update keeps both apps in the list");
// the update writes no page of the old CPC copy (it must survive an interruption)
const oldPages = new Set(Array.from({ length: Math.ceil(oldCpc.size / SECTOR) }, (_, i) => oldCpc.first + i));
ok(p.writes.slice(0, -1).every((w) => !oldPages.has((w.address - appfs.offset) / SECTOR - 1)), "no old CPC page reused");
applyWrites(flash, p.writes);
ok(appsNow().find((a) => a.slug === CPC_APP.slug).version === 2, "CPC revision 2 after update");
ok(Buffer.compare(pageBytes(appsNow().find((a) => a.slug.includes("sshterm"))), otherBytes) === 0, "other app's data unchanged");
mkdirSync(join(testDir, "out"), { recursive: true });
writeFileSync(join(testDir, "out", "appfs-after-update.bin"), flash.subarray(appfs.offset, appfs.offset + appfs.size));
writeFileSync(join(testDir, "out", "expect-cpc.bin"), cpc2);
writeFileSync(join(testDir, "out", "expect-other.bin"), other);

for (let i = 0; i < flash.length; i++) {  // nothing outside AppFS was ever written
  if (i === appfs.offset) i = appfs.offset + appfs.size;
  if (i < flash.length && flash[i] !== snapshot[i]) ok(false, `byte 0x${i.toString(16)} outside AppFS changed`);
}
ok(true, "nothing outside AppFS changed");

p = planRemove(sector0(), appfs, CPC_APP.slug);
ok(p.writes.length === 1 && p.writes[0].address >= appfs.offset && p.writes[0].address < appfs.offset + SECTOR, "remove = one metadata write");
applyWrites(flash, p.writes);
ok(appsNow().map((a) => a.slug).join() === "com.github.sebastius.sshterm", "remove keeps the other app");
writeFileSync(join(testDir, "out", "appfs-after-remove.bin"), flash.subarray(appfs.offset, appfs.offset + appfs.size));
ok(planRemove(sector0(), appfs, CPC_APP.slug).writes.length === 0, "remove when not installed writes nothing");

// ---------------------------------------------------------------- AppFS metadata: valid / erased / corrupt
{
  const s = sector0();
  ok(metadataState(s) === "valid", "launcher AppFS is valid");
  const bad = s.slice(); bad[20] ^= 1; bad[32768 + 20] ^= 1;  // both copies fail their CRC
  ok(metadataState(bad) === "corrupt", "both copies bad = corrupt");
  throwsCode(() => planInstall(bad, appfs, { ...CPC_APP, data: cpc1 }), "APPFS_CORRUPT", "install on corrupt metadata");
  throwsCode(() => planRemove(bad, appfs, CPC_APP.slug), "APPFS_CORRUPT", "remove on corrupt metadata");
  const oneBad = s.slice(); oneBad[20] ^= 1; oneBad[32768 + 20] ^= 1;
  oneBad.set(s.subarray(0, 32768), 0);  // copy 0 intact again
  ok(metadataState(oneBad) === "valid", "one good copy is enough");
  const unknown = s.slice(); unknown.set(new TextEncoder().encode("AppFsXXX"), 0); unknown.set(new TextEncoder().encode("AppFsXXX"), 32768);
  ok(metadataState(unknown) === "corrupt", "unknown format = corrupt");
  const readErr = s.slice(); readErr.fill(0, 4096, 8192);  // e.g. a USB read that returned zeros
  readErr[32768 + 20] ^= 0xff;
  ok(metadataState(readErr) === "corrupt", "garbled read = corrupt");
  const erased = new Uint8Array(SECTOR).fill(0xff);
  ok(metadataState(erased) === "erased" && readAppfsMeta(erased, appfs).fresh, "all 0xFF = erased, accepted as empty");
  const nearlyErased = erased.slice(); nearlyErased[40000] = 0xfe;
  ok(metadataState(nearlyErased) === "corrupt", "one stray byte is not 'erased'");
  ok(metadataState(s.subarray(0, 1000)) === "corrupt", "short read = corrupt");
  // install into an erased AppFS goes to copy 0 and is readable afterwards
  const f2 = makeFlash(); f2.fill(0xff, appfs.offset, appfs.offset + SECTOR);
  const pe = planInstall(f2.slice(appfs.offset, appfs.offset + SECTOR), appfs, { ...CPC_APP, data: cpc1 });
  ok(pe.freshAppfs && pe.writes.at(-1).address === appfs.offset, "fresh AppFS: commit to copy 0");
  applyWrites(f2, pe.writes);
  ok(listApps(readMeta(f2.slice(appfs.offset, appfs.offset + SECTOR), appfs.size)).length === 1, "fresh install readable");
}

// ---------------------------------------------------------------- partition table checks
function buildTable(entries) {
  const t = new Uint8Array(PT_SIZE).fill(0xff);
  const dv = new DataView(t.buffer);
  entries.forEach((e, i) => {
    const o = i * 32;
    dv.setUint16(o, 0x50aa, true); t[o + 2] = e.type; t[o + 3] = e.subtype;
    dv.setUint32(o + 4, e.offset, true); dv.setUint32(o + 8, e.size, true);
    t.fill(0, o + 12, o + 28); t.set(new TextEncoder().encode(e.label), o + 12);
    dv.setUint32(o + 28, e.flags || 0, true);
  });
  const o = entries.length * 32;
  dv.setUint16(o, 0xebeb, true);
  t.set(createHash("md5").update(t.subarray(0, o)).digest(), o + 16);
  return t;
}
const real = parsePartitionTable(pt());
ok(buildTable(real).every((b, i) => b === pt()[i]), "table builder reproduces the real table byte for byte");
const withChange = (fn) => { const c = real.map((x) => ({ ...x })); fn(c); return buildTable(c); };
{
  const flipped = pt().slice(); flipped[40] ^= 1;
  throwsCode(() => parsePartitionTable(flipped), "PT_BAD_MD5", "flipped bit in an entry");
  const badSum = pt().slice(); badSum[real.length * 32 + 20] ^= 1;
  throwsCode(() => parsePartitionTable(badSum), "PT_BAD_MD5", "damaged MD5 value");
  const noSum = pt().slice(); noSum.fill(0xff, real.length * 32, real.length * 32 + 32);
  throwsCode(() => parsePartitionTable(noSum), "PT_NO_MD5", "no MD5 entry");
  throwsCode(() => parsePartitionTable(new Uint8Array(PT_SIZE).fill(0xff)), "PT_MISSING", "erased table");
  throwsCode(() => parsePartitionTable(new Uint8Array(PT_SIZE)), "PT_MISSING", "zeros");
  const cases = [
    ["AppFS moved", (c) => { const a = c.find((x) => x.type === 0x43); a.offset = 0x430000; a.size = 0x7f0000; }, "APPFS_LAYOUT"],
    ["AppFS 4 MB", (c) => { c.find((x) => x.type === 0x43).size = 0x400000; }, "APPFS_LAYOUT"],
    ["overlap", (c) => { c.find((x) => x.label === "locfd").offset = 0xc10000; }, "PT_BAD"],
    ["two AppFS", (c) => { c.push({ type: 0x43, subtype: 3, offset: 0xf00000, size: 0x10000, label: "appfs2" }); }, "PT_BAD"],
    ["unaligned", (c) => { c.find((x) => x.label === "nvs").offset += 0x100; }, "PT_BAD"],
    ["outside flash", (c) => { c.find((x) => x.label === "locfd").size = 0x800000; }, "PT_BAD"],
    ["duplicate label", (c) => { c.find((x) => x.label === "otadata").label = "nvs"; }, "PT_BAD"],
    ["no AppFS (BadgeVMS-like)", (c) => { c.splice(c.findIndex((x) => x.type === 0x43), 1); }, "NO_APPFS"],
  ];
  for (const [what, change, code] of cases) throwsCode(() => findAppfs(parsePartitionTable(withChange(change))), code, what);
  ok(WHY2025_APPFS.offset === 0x420000 && WHY2025_APPFS.size === 0x800000, "required AppFS layout constant");
}

// ---------------------------------------------------------------- write plan guards
{
  const meta = readAppfsMeta(sector0(), appfs);
  const good = planInstall(sector0(), appfs, { ...CPC_APP, data: cpc1 }).writes;
  ok(validatePlan(good, appfs, meta) === good, "a real plan passes");
  const used = appsNow()[0];  // sshterm's first page
  const mk = (addr, len) => ({ address: addr, data: new Uint8Array(len) });
  const metaW = good.at(-1);
  throwsCode(() => validatePlan([mk(0x20000, 16), metaW], appfs, meta), "PLAN_OUTSIDE", "launcher address");
  throwsCode(() => validatePlan([mk(0x8000, 16), metaW], appfs, meta), "PLAN_OUTSIDE", "partition table address");
  throwsCode(() => validatePlan([mk(appfs.offset + appfs.size - 8, 16), metaW], appfs, meta), "PLAN_OUTSIDE", "past the end");
  throwsCode(() => validatePlan([good[0], good[0], metaW], appfs, meta), "PLAN_OVERLAP", "overlap");
  throwsCode(() => validatePlan([metaW, good[0]], appfs, meta), "PLAN_ORDER", "metadata not last");
  throwsCode(() => validatePlan([good[0]], appfs, meta), "PLAN_ORDER", "no metadata write");
  const current = { address: appfs.offset + meta.index * 32768, data: metaW.data };
  throwsCode(() => validatePlan([good[0], current], appfs, meta), "PLAN_META", "commit over the current copy");
  throwsCode(() => validatePlan([mk(appfs.offset + (used.first + 1) * SECTOR, 1000), metaW], appfs, meta), "PLAN_PAGE_IN_USE", "page of another app");
  throwsCode(() => validatePlan([mk(appfs.offset + 5 * SECTOR + 512, 1000), metaW], appfs, meta), "PLAN_ALIGN", "unaligned data");
  throwsCode(() => guardWrites([mk(0x20000, 16)], appfs), "PLAN_OUTSIDE", "guardWrites");
}

// ---------------------------------------------------------------- images and identity
throwsCode(() => checkImage(new Uint8Array(100)), undefined, "not an image");
ok((() => { try { checkImage(makeImage(MAX_APP_SIZE + 64, 5)); return false; } catch (e) { return /at most/.test(e.message); } })(), "too big refused");
{
  const twinFlash = makeFlash();
  const s = () => twinFlash.slice(appfs.offset, appfs.offset + SECTOR);
  applyWrites(twinFlash, planInstall(s(), appfs, { slug: "com.example.cpc-old", title: CPC_APP.title, data: cpc1 }).writes);
  throwsCode(() => planInstall(s(), appfs, { ...CPC_APP, data: cpc1 }), "DUPLICATE_TITLE", "second CPC under another slug");
  const f3 = makeFlash(), s3 = () => f3.slice(appfs.offset, appfs.offset + SECTOR);
  applyWrites(f3, planInstall(s3(), appfs, { slug: "nl.someone.chaos-paint", title: "Paint", data: cpc1 }).writes);
  throwsCode(() => planInstall(s3(), appfs, { ...CPC_APP, data: cpc1 }), "DUPLICATE_TITLE", "CPC-like slug, other title");
  applyWrites(f3, planInstall(s3(), appfs, { slug: "com.example.notes", title: "Notes", data: other }).writes);
  ok(listApps(readMeta(s3(), appfs.size)).length === 2, "another app can still be installed next to a CPC");
}
// CPP rename: an installed CPC 0.1.x (same slug, old title) is updated in place and gets the new title;
// an old-titled copy under another slug still counts as the same app.
{
  ok(CPC_APP.title === "Chaos Pixel Party" && CPC_APP.slug === "io.github.chaospaintcanvas.cpc", "CPP title, CPC slug kept");
  const f = makeFlash(), s = () => f.slice(appfs.offset, appfs.offset + SECTOR);
  applyWrites(f, planInstall(s(), appfs, { slug: "com.example.notes", title: "Notes", data: other }).writes);
  applyWrites(f, planInstall(s(), appfs, { slug: CPC_APP.slug, title: LEGACY_TITLES[0], revision: 2, data: cpc1 }).writes);
  const p = planInstall(s(), appfs, { ...CPC_APP, revision: 3, data: cpc1 });
  ok(p.update, "CPC 0.1.x -> CPP is an update, not a new app");
  applyWrites(f, p.writes);
  const apps = listApps(readMeta(s(), appfs.size));
  ok(apps.length === 2 && apps.some((a) => a.slug === "com.example.notes"), "other app kept by the rename update");
  const mine = apps.find((a) => a.slug === CPC_APP.slug);
  ok(mine.title === "Chaos Pixel Party" && mine.version === 3, "app list shows the new title and revision");
  const g = makeFlash(), sg = () => g.slice(appfs.offset, appfs.offset + SECTOR);
  applyWrites(g, planInstall(sg(), appfs, { slug: "com.example.oldcanvas", title: "Chaos Paint Canvas", data: cpc1 }).writes);
  throwsCode(() => planInstall(sg(), appfs, { ...CPC_APP, data: cpc1 }), "DUPLICATE_TITLE", "old CPC title under another slug");
  const h = makeFlash(), sh = () => h.slice(appfs.offset, appfs.offset + SECTOR);
  applyWrites(h, planInstall(sh(), appfs, { slug: "com.example.notes", title: "Chaos Paint Canvas", data: other }).writes);
  applyWrites(h, planInstall(sh(), appfs, { slug: "com.example.other", title: "Other", data: other }).writes);
  ok(listApps(readMeta(sh(), appfs.size)).length === 2, "legacy title only matters when installing CPP itself");
}

// ---------------------------------------------------------------- not enough room for an update
{
  const f = makeFlash();
  const s = () => f.slice(appfs.offset, appfs.offset + SECTOR);
  const big = makeImage(MAX_APP_SIZE - 100, 9);  // 50 pages each
  applyWrites(f, planInstall(s(), appfs, { ...CPC_APP, revision: 1, data: big }).writes);
  applyWrites(f, planInstall(s(), appfs, { slug: "x.filler.a", title: "Filler A", data: makeImage(MAX_APP_SIZE - 100, 10) }).writes);
  const free = listApps(readMeta(s(), appfs.size));
  ok(free.length === 2, "AppFS with CPC and a filler");
  const before = s();
  const e = throwsCode(() => planInstall(s(), appfs, { ...CPC_APP, revision: 2, data: big }), "NO_ROOM", "update without room");
  ok(/stays untouched/.test(e.message), "the message explains why an update needs its own room");
  ok(Buffer.compare(Buffer.from(before), Buffer.from(s())) === 0, "nothing changed");
  // a small update still fits (27 free pages; the old CPC's 50 pages become free afterwards)
  applyWrites(f, planInstall(s(), appfs, { ...CPC_APP, revision: 3, data: makeImage(1_000_000, 11) }).writes);
  ok(listApps(readMeta(s(), appfs.size)).find((a) => a.slug === CPC_APP.slug).version === 3, "small update fits");
  // fill up again; then a new install without room is refused too
  applyWrites(f, planInstall(s(), appfs, { slug: "x.filler.c", title: "Filler C", data: makeImage(MAX_APP_SIZE - 100, 13) }).writes);
  throwsCode(() => planInstall(s(), appfs, { slug: "x.filler.b", title: "Filler B", data: makeImage(MAX_APP_SIZE - 100, 12) }), "NO_ROOM", "install without room");
}

console.log(`installer plan tests: all passed (${count()} checks)`);
