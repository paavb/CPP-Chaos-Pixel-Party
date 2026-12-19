// Interrupted installs and updates, and verified reads.
// An interruption is modelled at many byte positions of every write (esptool erases a region's 4 KB sectors,
// then writes it): after each, the badge's AppFS must still be valid, every other app intact, the old CPC (for an
// update) still complete and listed, and running the install again must finish correctly.
import { findAppfs, parsePartitionTable, planInstall, CPC_APP, PT_OFFSET, PT_SIZE } from "../js/plan.js";
import { SECTOR, readMeta, listApps, metadataState } from "../js/appfs.js";
import { verifiedRead } from "../js/flashio.js";
import { md5 } from "../js/md5.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { testDir, makeFlash, applyWrites, makeImage, appBytes, ok, count } from "./helpers.mjs";
import { timing } from "../js/flashio.js";
timing.settleMs = 0;  // the 250 ms pause after reads has its own test (md5timeout.test.mjs)

const base = makeFlash();
const appfs = findAppfs(parsePartitionTable(base.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE)));
const sec = (f) => f.slice(appfs.offset, appfs.offset + SECTOR);
const apps = (f) => listApps(readMeta(sec(f), appfs.size));
const bytesOf = (f, a) => appBytes(f, appfs.offset, readMeta(sec(f), appfs.size), a);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const other = makeImage(700_000, 2, "other");
const cpcOld = makeImage(1_200_000, 3, "0.0.9");
const cpcNew = makeImage(1_400_000, 4, "0.1.0");

// starting points: (a) another app only (fresh CPC install), (b) another app and an older CPC (update)
function start(withOldCpc) {
  const f = base.slice();
  applyWrites(f, planInstall(sec(f), appfs, { slug: "com.example.other", title: "Other", data: other }).writes);
  if (withOldCpc) applyWrites(f, planInstall(sec(f), appfs, { ...CPC_APP, revision: 1, data: cpcOld }).writes);
  return f;
}

for (const update of [false, true]) {
  const s0 = start(update);
  const plan = planInstall(sec(s0), appfs, { ...CPC_APP, revision: 2, data: cpcNew });
  const total = plan.writes.reduce((n, w) => n + w.data.length, 0);
  const commitStart = total - plan.writes.at(-1).data.length;
  // cut points: every write's start, +1, middle, end-1; and every 1 KB inside the metadata commit
  const cuts = new Set([0, total]);
  let pos = 0;
  for (const w of plan.writes) {
    for (const c of [0, 1, w.data.length >> 1, w.data.length - 1]) cuts.add(pos + c);
    pos += w.data.length;
  }
  for (let c = commitStart; c < total; c += 1024) cuts.add(c);
  for (const cut of [...cuts].sort((a, b) => a - b)) {
    const f = s0.slice();
    applyWrites(f, plan.writes, cut);
    const what = `${update ? "update" : "install"} cut at ${cut}/${total}`;
    ok(metadataState(sec(f)) === "valid", `${what}: AppFS metadata valid`);
    const list = apps(f);
    const o = list.find((a) => a.slug === "com.example.other");
    ok(o && same(bytesOf(f, o), other), `${what}: other app intact`);
    const c = list.filter((a) => a.slug === CPC_APP.slug);
    ok(c.length <= 1, `${what}: never two CPC entries`);
    // atomic: exactly the old state or exactly the new, complete one; the old one until the commit has begun.
    // (Near the end of the commit the remaining bytes can already equal erased flash, 0xFF: then it is complete.)
    const isOld = update ? c.length === 1 && c[0].version === 1 && same(bytesOf(f, c[0]), cpcOld) : c.length === 0;
    const isNew = c.length === 1 && c[0].version === 2 && same(bytesOf(f, c[0]), cpcNew);
    ok(isOld || isNew, `${what}: old or new state, nothing in between`);
    if (cut <= commitStart) ok(isOld, `${what}: old state before the commit`);
    if (cut === total) ok(isNew, `${what}: new state after the commit`);
    // running the installer again from here finishes the job
    applyWrites(f, planInstall(sec(f), appfs, { ...CPC_APP, revision: 2, data: cpcNew }).writes);
    const again = apps(f);
    const c2 = again.filter((a) => a.slug === CPC_APP.slug);
    ok(c2.length === 1 && c2[0].version === 2 && same(bytesOf(f, c2[0]), cpcNew), `${what}: re-run completes`);
    ok(same(bytesOf(f, again.find((a) => a.slug === "com.example.other")), other), `${what}: re-run keeps other app`);
  }
  console.log(`${update ? "update" : "install"}: ${cuts.size} interruption points checked`);
}

// A fragmented chain (an update that reuses freed pages plus later ones), for verify_appfs.py
{
  const f = start(true);
  const plan = planInstall(sec(f), appfs, { ...CPC_APP, revision: 2, data: cpcNew });
  applyWrites(f, plan.writes);  // new CPC on fresh pages; the old one's pages are free now
  const cpc3 = makeImage(1_400_000, 5, "0.1.1");  // 22 pages: the 19 freed ones plus 3 further on
  applyWrites(f, planInstall(sec(f), appfs, { ...CPC_APP, revision: 3, data: cpc3 }).writes);
  const meta = readMeta(sec(f), appfs.size);
  const c = listApps(meta).find((a) => a.slug === CPC_APP.slug);
  let page = c.first, contiguous = true;
  for (let n = 1; n < Math.ceil(c.size / SECTOR); n++) {
    const next = meta.raw[128 + page * 128 + 116];
    if (next !== page + 1) contiguous = false;
    page = next;
  }
  ok(!contiguous, "the scenario really fragments the chain");
  ok(same(bytesOf(f, c), cpc3), "fragmented update readable");
  mkdirSync(join(testDir, "out"), { recursive: true });
  writeFileSync(join(testDir, "out", "appfs-fragmented.bin"), f.subarray(appfs.offset, appfs.offset + appfs.size));
  writeFileSync(join(testDir, "out", "expect-fragmented-cpc.bin"), cpc3);
  console.log(`fragmented-chain image written (CPC chain contiguous: ${contiguous})`);
}

// ---------------------------------------------------------------- verified reads with a simulated loader
{
  const flash = makeFlash();
  const loader = (corrupt = 0, short = false) => {
    let bad = corrupt;
    return {
      IS_STUB: true,
      async readFlash(a, n) {
        const d = flash.slice(a, a + (short ? n - 1 : n));
        if (bad > 0) { bad--; d[d.length >> 1] ^= 0x40; }
        return d;
      },
      async flashMd5sum(a, n) { return md5(flash.subarray(a, a + n)); },
    };
  };
  const exact = flash.slice(PT_OFFSET, PT_OFFSET + PT_SIZE);
  ok(same(await verifiedRead(loader(0), PT_OFFSET, PT_SIZE), exact), "clean read accepted");
  ok(same(await verifiedRead(loader(1), PT_OFFSET, PT_SIZE), exact), "one bad read is retried");
  let code = "";
  try { await verifiedRead(loader(99), appfs.offset, SECTOR); } catch (e) { code = e.code; }
  ok(code === "READ_MISMATCH", "persistent bad reads refused");
  code = "";
  try { await verifiedRead(loader(0, true), PT_OFFSET, PT_SIZE); } catch (e) { code = e.code; }
  ok(code === "READ_MISMATCH", "short reads refused");
  // Every other flashMd5sum failure mode: test/md5check.test.mjs.
}

console.log(`interruption and read tests: all passed (${count()} checks)`);
