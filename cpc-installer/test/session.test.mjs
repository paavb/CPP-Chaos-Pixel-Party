// The installer flow end to end against a simulated badge: verified reads, confirmation, unchanged-check,
// writes with esptool's erase-then-write behaviour, read-back verification, USB loss and recovery, and the
// messages a user sees.
import { webcrypto } from "node:crypto";
import { install, remove, inspect } from "../js/session.js";
import { explain } from "../js/messages.js";
import { CPC_APP, planInstall, findAppfs, parsePartitionTable, PT_OFFSET, PT_SIZE } from "../js/plan.js";
import { SECTOR, readMeta, listApps } from "../js/appfs.js";
import { md5 } from "../js/md5.js";
import { makeFlash, applyWrites, makeImage, appBytes, ok, count } from "./helpers.mjs";
import { timing } from "../js/flashio.js";
timing.settleMs = 0;  // the 250 ms pause after reads has its own test (md5timeout.test.mjs)

class SimLoader {
  constructor(flash, { failAfter = Infinity, badReads = 0, lieOnWrite = false } = {}) {
    Object.assign(this, { flash, failAfter, badReads, lieOnWrite, written: 0, writes: 0, IS_STUB: true });
  }
  async readFlash(a, n) {
    const d = this.flash.slice(a, a + n);
    if (this.badReads > 0) { this.badReads--; d[n >> 1] ^= 1; }
    return d;
  }
  async flashMd5sum(a, n) { return md5(this.flash.subarray(a, a + n)); }
  async writeFlash({ fileArray, reportProgress, calculateMD5Hash, eraseAll }) {
    if (eraseAll) throw new Error("test: erase-all must never be requested");
    this.writes++;
    for (let i = 0; i < fileArray.length; i++) {
      const { data, address } = fileArray[i];
      const s = address - (address % 4096), e = Math.ceil((address + data.length) / 4096) * 4096;
      this.flash.fill(0xff, s, e);
      for (let o = 0; o < data.length; o += 4096) {
        const n = Math.min(4096, data.length - o);
        if (this.written + n > this.failAfter) {
          this.flash.set(data.subarray(o, o + (this.failAfter - this.written)), address + o);
          throw new Error("Failed to execute 'read' on 'ReadableStreamDefaultReader': The device has been lost.");
        }
        this.flash.set(data.subarray(o, o + n), address + o);
        this.written += n;
        reportProgress && reportProgress(i, o + n, data.length);
      }
      if (this.lieOnWrite) this.flash[address + 10] ^= 1;  // a broken writer that does not check
      else if (calculateMD5Hash(data) !== md5(this.flash.subarray(address, address + data.length))) throw new Error("MD5 of file does not match data in flash!");
    }
  }
}

const appfsOf = (f) => findAppfs(parsePartitionTable(f.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE)));
const appsIn = (f) => { const a = appfsOf(f); return listApps(readMeta(f.slice(a.offset, a.offset + SECTOR), a.size)); };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const ui = (answer = true, onConfirm) => {
  const u = { stages: [], summary: null, logs: [], last: 0 };
  Object.assign(u, {
    stage: (s) => u.stages.push(s), log: (t) => u.logs.push(t), progress: (f) => { ok(f >= u.last - 1e-9 && f <= 1 + 1e-9, "progress 0..1, rising"); u.last = f; },
    confirm: async (s) => { u.summary = s; if (onConfirm) onConfirm(); return answer; },
  });
  return u;
};
const other = makeImage(700_000, 2, "other");
function badgeWithOther() {
  const f = makeFlash(), a = appfsOf(f);
  applyWrites(f, planInstall(f.slice(a.offset, a.offset + SECTOR), a, { slug: "com.example.other", title: "Other", data: other }).writes);
  return f;
}
const newImg = { data: makeImage(1_300_000, 3, "0.1.0"), version: "0.1.0", revision: 1 };

// ---------------------------------------------------------------- install, with confirmation contents
{
  const f = badgeWithOther(), before = f.slice(), u = ui();
  const r = await install(new SimLoader(f), newImg, u);
  ok(!r.cancelled && u.stages.join() === "read,plan,write,verify", "stages in order");
  const s = u.summary;
  ok(s.action === "install" && s.currentVersion === null && s.newVersion === "0.1.0" && s.newRevision === 1, "summary: new install 0.1.0 rev 1");
  ok(s.kept.join() === "Other", "summary: kept apps");
  ok(s.needBytes === 20 * SECTOR && s.freeBytes > s.needBytes, "summary: room needed and free");
  ok(s.regions.length >= 2 && s.regions.every((x) => parseInt(x.from) >= 0x420000 && parseInt(x.to) < 0xc20000), "summary: regions inside AppFS");
  ok(/app list/.test(s.regions.at(-1).what), "summary: app list written last");
  for (let i = 0; i < f.length; i++) if (f[i] !== before[i] && (i < 0x420000 || i >= 0xc20000)) ok(false, "byte outside AppFS changed");
  const apps = appsIn(f);
  ok(apps.length === 2 && apps.find((a) => a.slug === CPC_APP.slug).version === 1, "installed");
}

// ---------------------------------------------------------------- cancel writes nothing
{
  const f = badgeWithOther(), before = f.slice(), L = new SimLoader(f);
  const r = await install(L, newImg, ui(false));
  ok(r.cancelled && L.writes === 0 && same(f, before), "cancel: nothing written");
}

// ---------------------------------------------------------------- update shows the installed version
{
  const f = badgeWithOther();
  await install(new SimLoader(f), { data: makeImage(1_000_000, 4, "0.0.9"), version: "0.0.9", revision: 1 }, ui());
  const u = ui();
  await install(new SimLoader(f), { ...newImg, revision: 2 }, u);
  ok(u.summary.action === "update" && u.summary.currentVersion === "0.0.9" && u.summary.currentRevision === 1, "update summary: from 0.0.9 rev 1");
  ok(u.summary.note === "", "higher revision: no note");
  const again = ui(false);
  await install(new SimLoader(f), { ...newImg, revision: 2 }, again);
  ok(/reinstalls/.test(again.summary.note), "same revision: reinstall note");
  const down = ui(false);
  await install(new SimLoader(f), { ...newImg, revision: 1 }, down);
  ok(/downgrade/.test(down.summary.note), "lower revision: downgrade note");
  const st = await inspect(new SimLoader(f));
  ok(st.cpcVersion === "0.1.0" && st.cpc.version === 2, "inspect reads the installed version");
}

// ---------------------------------------------------------------- USB lost while writing, then recovery
for (const failAfter of [0, 4096, 200_000, 1_300_000, 1_310_000]) {
  const f = badgeWithOther();
  await install(new SimLoader(f), { data: makeImage(1_000_000, 4, "0.0.9"), version: "0.0.9", revision: 1 }, ui());
  const oldCpc = appsIn(f).find((a) => a.slug === CPC_APP.slug);
  const a = appfsOf(f);
  const oldBytes = appBytes(f, a.offset, readMeta(f.slice(a.offset, a.offset + SECTOR), a.size), oldCpc);
  const u = ui();
  let err = null;
  try { await install(new SimLoader(f, { failAfter }), { ...newImg, revision: 2 }, u); } catch (e) { err = e; }
  ok(err, `USB loss at ${failAfter}: error raised`);
  const m = explain(err, u.stages.at(-1));
  ok(m.written && /lost while writing/.test(m.title) && m.steps.some((x) => /safe/.test(x)), `USB loss at ${failAfter}: clear message with recovery`);
  const now = appsIn(f), c = now.find((x) => x.slug === CPC_APP.slug);
  ok(now.length === 2 && c.version === 1, `USB loss at ${failAfter}: badge still has old CPC and the other app`);
  ok(same(appBytes(f, a.offset, readMeta(f.slice(a.offset, a.offset + SECTOR), a.size), c), oldBytes), `USB loss at ${failAfter}: old CPC intact`);
  await install(new SimLoader(f), { ...newImg, revision: 2 }, ui());  // the recovery steps: run it again
  ok(appsIn(f).find((x) => x.slug === CPC_APP.slug).version === 2 && appsIn(f).length === 2, `USB loss at ${failAfter}: re-run completes`);
}

// ---------------------------------------------------------------- refusals before writing
async function refused(f, loader, image, code, what, onConfirm) {
  const before = f.slice(), u = ui(true, onConfirm);
  let err = null;
  try { await install(loader, image, u); } catch (e) { err = e; }
  ok(err && err.code === code, `${what}: ${code} (${err && (err.code + " " + err.message)})`);
  ok(loader.writes === 0, `${what}: no write`);
  if (!onConfirm) ok(same(f, before), `${what}: flash unchanged`);
  const m = explain(err, u.stages.at(-1));
  ok(!m.written && m.steps.length > 0, `${what}: message says nothing was written`);
}
{
  const f = badgeWithOther(), a = appfsOf(f);
  await refused(f, new SimLoader(f), newImg, "BADGE_CHANGED", "badge changed after reading", () => { f[a.offset + 100] ^= 1; });
  const g = badgeWithOther(); g[0x420000 + 20] ^= 1; g[0x420000 + 32768 + 20] ^= 1;
  await refused(g, new SimLoader(g), newImg, "APPFS_CORRUPT", "corrupt metadata");
  const h = badgeWithOther();
  await refused(h, new SimLoader(h, { badReads: 99 }), newImg, "READ_MISMATCH", "unreliable USB reads");
  const k = badgeWithOther(); k[PT_OFFSET + 40] ^= 1;
  await refused(k, new SimLoader(k), newImg, "PT_BAD_MD5", "damaged partition table");
  const t = badgeWithOther(), ta = appfsOf(t);
  applyWrites(t, planInstall(t.slice(ta.offset, ta.offset + SECTOR), ta, { slug: "nl.someone.chaospaint", title: "My paint", data: other }).writes);
  await refused(t, new SimLoader(t), newImg, "DUPLICATE_TITLE", "another CPC under another slug");
  const okRetry = badgeWithOther();
  await install(new SimLoader(okRetry, { badReads: 1 }), newImg, ui());
  ok(appsIn(okRetry).some((x) => x.slug === CPC_APP.slug), "one bad read is retried and the install goes on");
}

// ---------------------------------------------------------------- verification catches a writer that lies
{
  const f = badgeWithOther();
  let err = null;
  try { await install(new SimLoader(f, { lieOnWrite: true }), newImg, ui()); } catch (e) { err = e; }
  ok(err && err.code === "VERIFY_FAILED", "read-back verification catches bad writes");
}

// ---------------------------------------------------------------- remove
{
  const f = badgeWithOther();
  await install(new SimLoader(f), newImg, ui());
  const before = f.slice(), L = new SimLoader(f);
  ok((await remove(L, ui(false))).cancelled && L.writes === 0 && same(f, before), "remove cancelled: nothing written");
  const u = ui();
  const r = await remove(new SimLoader(f), u);
  ok(!r.cancelled && u.summary.currentVersion === "0.1.0" && u.summary.kept.join() === "Other", "remove summary");
  ok(appsIn(f).map((a) => a.slug).join() === "com.example.other", "removed, other app kept");
  ok((await remove(new SimLoader(f), ui())).notInstalled, "remove when not installed: nothing to do");
}

// ---------------------------------------------------------------- messages for raw errors
{
  const e = (m) => new Error(m);
  ok(/did not answer/.test(explain(e("Failed to connect with the device"), "connect").title), "no answer");
  ok(/lost/.test(explain(e("NetworkError: The device has been lost."), "read").title), "lost while reading");
  ok(!explain(e("NetworkError: The device has been lost."), "read").written, "lost while reading: nothing written");
  ok(explain(e("Timeout"), "write").written, "timeout while writing counts as interrupted");
  ok(/Something went wrong/.test(explain(e("weird"), "plan").title), "unknown error before writing");
}

console.log(`installer session tests: all passed (${count()} checks)`);
