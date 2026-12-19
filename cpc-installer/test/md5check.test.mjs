// flashMd5sum: every way the badge's checksum can fail, injected at every point where the installer asks for
// one, with proof that nothing is written or erased when a check fails before writing.
import { install, remove, inspect } from "../js/session.js";
import { explain } from "../js/messages.js";
import { badgeMd5, verifiedRead, requireStub, md5TimeoutMs, timing } from "../js/flashio.js";
import { PlanError, PT_OFFSET, PT_SIZE, CPC_APP, planInstall, findAppfs, parsePartitionTable } from "../js/plan.js";
import { SECTOR, readMeta, listApps } from "../js/appfs.js";
import { md5 } from "../js/md5.js";
import { makeFlash, applyWrites, makeImage, ok, count } from "./helpers.mjs";

timing.scale = 0.002;  // "never answers" cases give up after ~40 ms instead of ~21 s
timing.settleMs = 0;   // the 250 ms pause after reads has its own test (md5timeout.test.mjs)

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const appfsOf = (f) => findAppfs(parsePartitionTable(f.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE)));
const appsIn = (f) => { const a = appfsOf(f); return listApps(readMeta(f.slice(a.offset, a.offset + SECTOR), a.size)); };

// The ways a flashMd5sum answer can go wrong. Each returns what the fake esptool does instead.
const FAULTS = {
  wrong: (h) => (h[0] === "0" ? "1" : "0") + h.slice(1),             // valid format, wrong checksum, once
  wrongAlways: (h) => (h[0] === "0" ? "1" : "0") + h.slice(1),       // ... from then on, every time
  rom64: (h) => [...h].map((c) => c.charCodeAt(0).toString(16)).join(""),  // ROM-mode answer (64 hex)
  upper: (h) => h.toUpperCase(),                                       // not what esptool-js returns
  short: (h) => h.slice(0, 31),
  garbage: () => "zz",
  empty: () => "",
  bytes: (h) => new Uint8Array(16),
  undefined: () => undefined,
  lost: () => { throw new Error("Failed to execute 'read' on 'ReadableStreamDefaultReader': The device has been lost."); },
  timeout: () => { throw new Error("Timeout"); },
  invalid: () => { throw new Error("invalid response"); },
  espError: () => { const e = new Error("Failed to calculate md5"); e.name = "ESPError"; throw e; },
  hang: () => new Promise(() => {}),                                   // never answers
};
const FORMAT_FAULTS = ["rom64", "upper", "short", "garbage", "empty", "bytes", "undefined"];
const THROW_FAULTS = ["lost", "timeout", "invalid", "espError"];

class FaultLoader {
  constructor(flash, { faultAt = -1, fault = null, stub = true } = {}) {
    Object.assign(this, { flash, faultAt, fault, IS_STUB: stub, md5Calls: 0, writes: 0, erases: 0, md5Log: [] });
  }
  async readFlash(a, n) { return this.flash.slice(a, a + n); }
  flashMd5sum(a, n) {
    const i = this.md5Calls++;
    this.md5Log.push([a, n]);
    const h = md5(this.flash.subarray(a, a + n));
    if (i === this.faultAt || (this.fault === "wrongAlways" && this.faultAt >= 0 && i > this.faultAt)) return Promise.resolve().then(() => FAULTS[this.fault](h));
    return Promise.resolve(h);
  }
  async writeFlash({ fileArray, calculateMD5Hash, eraseAll }) {
    if (eraseAll) throw new Error("test: erase-all must never be requested");
    this.writes++;
    for (const { data, address } of fileArray) {
      this.flash.fill(0xff, address - (address % 4096), Math.ceil((address + data.length) / 4096) * 4096);
      this.flash.set(data, address);
      if (calculateMD5Hash(data) !== md5(this.flash.subarray(address, address + data.length))) throw new Error("MD5 of file does not match data in flash!");
    }
  }
  async eraseFlash() { this.erases++; }
  async eraseRegion() { this.erases++; }
}

const ui = () => ({ stages: [], stage(s) { this.stages.push(s); }, log() {}, progress() {}, confirm: async () => true });
const image = (rev, seed = 7) => ({ data: makeImage(900_000, seed, "0.1.0"), version: "0.1.0", revision: rev });
function badgeWithCpc() {
  const f = makeFlash(), a = appfsOf(f);
  applyWrites(f, planInstall(f.slice(a.offset, a.offset + SECTOR), a, { ...CPC_APP, revision: 1, data: image(1, 3).data }).writes);
  return f;
}

// ------------------------------------------------ 1. successful checks
{
  const f = makeFlash(), L = new FaultLoader(f);
  ok(await badgeMd5(L, PT_OFFSET, PT_SIZE) === md5(f.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE)), "badgeMd5: correct answer accepted");
  ok(same(await verifiedRead(L, PT_OFFSET, PT_SIZE), f.subarray(PT_OFFSET, PT_OFFSET + PT_SIZE)), "verifiedRead: confirmed data returned");
  L.md5Calls = 0; L.md5Log = [];
  const r = await install(L, image(1), ui());
  ok(!r.cancelled && r.apps.some((x) => x.slug === CPC_APP.slug), "install with good checksums succeeds");
  ok(L.writes === 1 && L.erases === 0, "one writeFlash call, no erase calls");
  // Where the installer asks: partition table, app list, (installed CPC header), app list before writing, every
  // written region, and the app list read back.
  ok(L.md5Log[0][0] === PT_OFFSET && L.md5Log[0][1] === PT_SIZE, "first checksum: partition table");
  ok(L.md5Log[1][1] === SECTOR, "second checksum: AppFS metadata");
  ok(md5TimeoutMs(SECTOR) > 0 && md5TimeoutMs(8 << 20) > md5TimeoutMs(SECTOR), "timeout grows with size");
}

// ------------------------------------------------ 2. missing function / no stub
for (const [name, mk] of [
  ["no flashMd5sum", (f) => { const L = new FaultLoader(f); L.flashMd5sum = undefined; return L; }],
  ["no readFlash", (f) => { const L = new FaultLoader(f); L.readFlash = undefined; return L; }],
  ["flashMd5sum not a function", (f) => { const L = new FaultLoader(f); L.flashMd5sum = "yes"; return L; }],
  ["ROM mode (no stub)", (f) => new FaultLoader(f, { stub: false })],
  ["IS_STUB missing", (f) => { const L = new FaultLoader(f); delete L.IS_STUB; return L; }],
]) {
  const f = makeFlash(), before = f.slice(), L = mk(f);
  let err = null;
  try { await install(L, image(1), ui()); } catch (e) { err = e; }
  ok(err instanceof PlanError && /^MD5_(UNSUPPORTED|NO_STUB)$/.test(err.code), `${name}: refused (${err && err.code})`);
  ok(L.writes === 0 && L.erases === 0 && same(f, before), `${name}: nothing written or erased`);
  ok(explain(err, "read").written === false, `${name}: user told nothing was written`);
  let e2 = null;
  try { await remove(mk(badgeWithCpc()), ui()); } catch (e) { e2 = e; }
  ok(e2 && /^MD5_/.test(e2.code), `${name}: remove refused too`);
}
ok((() => { try { requireStub(null); } catch (e) { return e.code === "MD5_UNSUPPORTED"; } return false; })(), "no loader at all refused");

// ------------------------------------------------ 3./4. every fault at every checksum call
// A clean run tells how many checksum calls there are and which come before the first write.
async function cleanCalls(mkFlash, action) {
  const L = new FaultLoader(mkFlash());
  let firstWriteAt = -1;
  const w = L.writeFlash.bind(L);
  L.writeFlash = (o) => { firstWriteAt = L.md5Calls; return w(o); };
  await action(L);
  return { total: L.md5Calls, firstWriteAt };
}
const scenarios = [
  ["fresh install", () => makeFlash(), (L) => install(L, image(1), ui())],
  ["update", badgeWithCpc, (L) => install(L, image(2), ui())],
  ["remove", badgeWithCpc, (L) => remove(L, ui())],
];
let preWriteCases = 0, postWriteCases = 0, recovered = 0;
for (const [sname, mkFlash, action] of scenarios) {
  const { total, firstWriteAt } = await cleanCalls(mkFlash, action);
  ok(firstWriteAt >= 3 && total > firstWriteAt, `${sname}: ${firstWriteAt} checksums before writing, ${total - firstWriteAt} after`);
  for (let at = 0; at < total; at++) {
    for (const fault of Object.keys(FAULTS)) {
      const f = mkFlash(), before = f.slice(), oldApps = appsIn(f);
      const L = new FaultLoader(f, { faultAt: at, fault });
      const u = ui();
      let err = null;
      try { await action(L); } catch (e) { err = e; }
      const what = `${sname}, ${fault} at checksum ${at}`;
      if (err === null) {
        // Only a single wrong answer during a verified read may be overcome, by reading again.
        ok(fault === "wrong" && L.md5Calls === total + 1, `${what}: completed only through a re-read`);
        recovered++;
        continue;
      }
      ok(err instanceof PlanError, `${what}: stops with a PlanError (${err && (err.code || err.message)})`);
      if (at < firstWriteAt) {
        preWriteCases++;
        ok(L.writes === 0 && L.erases === 0, `${what}: writeFlash/erase never called`);
        ok(same(f, before), `${what}: flash unchanged`);
        const want = fault.startsWith("wrong") ? /^(READ_MISMATCH|BADGE_CHANGED)$/ : fault === "hang" ? /^MD5_TIMEOUT$/ :
          THROW_FAULTS.includes(fault) ? /^MD5_FAILED$/ : /^MD5_BAD_ANSWER$/;
        ok(want.test(err.code), `${what}: code ${err.code}`);
        if (fault === "wrong") ok(err.code === "BADGE_CHANGED" && at === firstWriteAt - 1, `${what}: only the single pre-write check fails on one wrong answer`);
        ok(explain(err, "read").written === false, `${what}: message says nothing was written`);
      } else {
        postWriteCases++;
        ok(L.writes === 1 && L.erases === 0, `${what}: no further writes after the failed check`);
        ok(/^(VERIFY_FAILED|READ_MISMATCH|MD5_)/.test(err.code), `${what}: reported as a verify problem (${err.code})`);
        const m = explain(err, "verify");
        ok(m.written === true && !/Nothing was written/.test(m.title), `${what}: message does not claim nothing was written`);
        ok(Array.isArray(appsIn(f)) && appsIn(f).length >= oldApps.length - 1, `${what}: app list still readable`);
      }
    }
  }
}
ok(preWriteCases > 0 && postWriteCases > 0 && recovered > 0, `fault cases: ${preWriteCases} stopped before writing, ${postWriteCases} after, ${recovered} recovered by a re-read`);
console.log(`  ${preWriteCases} faults stopped before writing, ${postWriteCases} after writing, ${recovered} single bad answers recovered by a re-read`);

// The pre-write check catches a badge that changed between reading and writing, via the badge's own MD5.
{
  const f = makeFlash(), L = new FaultLoader(f);
  const u = ui();
  let before = null;
  u.confirm = async () => { f[appfsOf(f).offset + 100] ^= 1; before = f.slice(); return true; };  // something else writes meanwhile
  let err = null;
  try { await install(L, image(1), u); } catch (e) { err = e; }
  ok(err && err.code === "BADGE_CHANGED" && L.writes === 0 && same(f, before), "changed badge detected by flashMd5sum, nothing written");
}

// Ranges outside the flash are never sent.
{
  const L = new FaultLoader(makeFlash());
  for (const [a, n] of [[-1, 10], [0, 0], [16 << 20, 1], [(16 << 20) - 10, 11], [1.5, 4]]) {
    let code = "";
    try { await badgeMd5(L, a, n); } catch (e) { code = e.code; }
    ok(code === "MD5_BAD_RANGE", `range ${a}+${n} refused`);
  }
  ok(L.md5Calls === 0, "refused ranges never reach esptool");
}

// The esptool-js error from a lost USB connection keeps its text (messages.js recognises USB loss by it).
{
  let err = null;
  try { await badgeMd5(new FaultLoader(makeFlash(), { faultAt: 0, fault: "lost" }), PT_OFFSET, PT_SIZE); } catch (e) { err = e; }
  ok(err.code === "MD5_FAILED" && /device has been lost/.test(err.message) && err.cause, "USB loss: cause kept");
}

console.log(`flashMd5sum tests: all passed (${count()} checks)`);
