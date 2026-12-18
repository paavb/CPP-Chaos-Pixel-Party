// Checksum timeouts and repeated checksum requests, against the real esptool-js ESPLoader and Transport (the
// vendored 0.7.1 code) talking to a simulated stub over a fake serial device. Covers:
//  - esptool-js's own MD5 timeout (3 s minimum) reproduces the badge failure "Serial data stream stopped" for an
//    answer after 3.5 s; with useMd5Timeout() the minimum is 8 s and that answer is accepted and checked;
//  - an answer after more than 8 s still fails (and is never a PASS);
//  - the timeout esptool is given for each size, repeated requests, idempotence, other timeouts untouched;
//  - the 250 ms pause after a flash read: the stub's trailing MD5 packet no longer arrives during the next
//    checksum request;
//  - the read-only hardware test end to end with a slow answer and a too slow answer.
import { ESPLoader, Transport } from "../vendor/esptool-js/esptool.js";
import {
  timing, useMd5Timeout, badgeMd5, verifiedRead, esptoolMd5TimeoutMs, md5TimeoutMs, MD5_MIN_TIMEOUT_MS, READ_SETTLE_MS,
} from "../js/flashio.js";
import { runMd5Probe } from "../js/hwtest.js";
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { guardReadOnly, OP } from "../js/readonly.js";
import { md5 } from "../js/md5.js";
import { makeFlash, ok, count } from "./helpers.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hexToBytes = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));

function slip(bytes) {
  const out = [0xc0];
  for (const b of bytes) {
    if (b === 0xc0) out.push(0xdb, 0xdc);
    else if (b === 0xdb) out.push(0xdb, 0xdd);
    else out.push(b);
  }
  out.push(0xc0);
  return Uint8Array.from(out);
}
function unslip(frame) {
  const out = [];
  for (let i = 1; i < frame.length - 1; i++) {
    if (frame[i] === 0xdb) { out.push(frame[++i] === 0xdc ? 0xc0 : 0xdb); } else out.push(frame[i]);
  }
  return Uint8Array.from(out);
}
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const response = (op, data) => {
  const r = new Uint8Array(8 + data.length);
  r[0] = 1; r[1] = op; r[2] = data.length & 0xff; r[3] = data.length >> 8;
  r.set(data, 8);
  return slip(r);
};

// A simulated esptool stub on a fake serial device. md5Delay(i, address, size) gives the delay of the i-th
// checksum answer in ms (Infinity: never). After a READ_FLASH it sends the trailing 16-byte digest packet
// (as the real stub does), digestAt ms after the last data packet was acknowledged, optionally in two pieces.
class FakeStub {
  constructor(flash, { md5Delay = () => 5, digestAt = [10], log = false } = {}) {
    Object.assign(this, { flash, md5Delay, digestAt, md5Count: 0, ops: [], timers: [] });
    this.device = {
      getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
      readable: null,
      writable: { getWriter: () => ({ write: async (t) => this.receive(t), releaseLock() {} }) },
    };
    this.transport = new Transport(this.device, false);
    this.loader = new ESPLoader({ transport: this.transport, baudrate: 115200, terminal: { clean() {}, writeLine() {}, write() {} } });
    this.loader.IS_STUB = true;
    this.loader.chip = { CHIP_NAME: "ESP32-P4" };
    this.reading = null;
  }
  later(ms, bytes) {
    if (ms === Infinity) return;
    this.timers.push(setTimeout(() => { this.transport.buffer = this.transport.appendArray(this.transport.buffer, bytes); }, ms));
  }
  stop() { for (const t of this.timers) clearTimeout(t); }
  receive(frame) {
    const p = unslip(frame);
    if (this.reading && p.length === 4) {  // acknowledgement of a read packet
      if (u32(p, 0) >= this.reading.size) {
        const digest = slip(hexToBytes(md5(this.flash.subarray(this.reading.address, this.reading.address + this.reading.size))));
        if (this.digestAt.length === 1) this.later(this.digestAt[0], digest);
        else { const h = digest.length >> 1; this.later(this.digestAt[0], digest.subarray(0, h)); this.later(this.digestAt[1], digest.subarray(h)); }
        this.reading = null;
      }
      return;
    }
    const op = p[1];
    this.ops.push(op);
    const data = p.subarray(8);
    if (op === OP.SPI_FLASH_MD5) {
      const address = u32(data, 0), size = u32(data, 4);
      const h = hexToBytes(md5(this.flash.subarray(address, address + size)));
      this.later(this.md5Delay(this.md5Count++, address, size), response(op, Uint8Array.from([...h, 0, 0])));
    } else if (op === OP.READ_FLASH) {
      const address = u32(data, 0), size = u32(data, 4), sector = u32(data, 8);
      this.reading = { address, size };
      this.later(1, response(op, Uint8Array.from([0, 0])));
      for (let o = 0, i = 0; o < size; o += sector, i++)
        this.later(3 + i, slip(this.flash.subarray(address + o, address + Math.min(o + sector, size))));
    } else {
      throw new Error("fake stub: unexpected command 0x" + op.toString(16));
    }
  }
}

const flash = makeFlash();
const want = (a, n) => md5(flash.subarray(a, a + n));
async function attempt(fn) {
  const t0 = Date.now();
  try { return { value: await fn(), ms: Date.now() - t0 }; } catch (e) { return { error: e, ms: Date.now() - t0 }; }
}

// ------------------------------------------------ timeout esptool is given
{
  const s = new FakeStub(flash);
  const seen = [];
  const cc = s.loader.checkCommand.bind(s.loader);
  s.loader.checkCommand = (name, op, data, chk, resp, timeout) => { if (op === OP.SPI_FLASH_MD5) seen.push(timeout); return cc(name, op, data, chk, resp, timeout); };
  await s.loader.flashMd5sum(0x2000, 0x1000);
  ok(seen[0] === 3000, `esptool-js alone: 3000 ms for a 4 KB checksum (got ${seen[0]})`);
  useMd5Timeout(s.loader);
  useMd5Timeout(s.loader);  // idempotent
  for (const [size, expect] of [[0x1000, 8000], [0xc00, 8000], [0x10000, 8000], [0x100000, 8000 * 1.048576], [0x200000, 8000 * 2.097152]]) {
    seen.length = 0;
    ok(await s.loader.flashMd5sum(0x420000, size) === want(0x420000, size), `checksum of 0x${size.toString(16)} correct`);
    ok(Math.abs(seen[0] - expect) < 1e-6 && Math.abs(esptoolMd5TimeoutMs(size) - expect) < 1e-6,
      `0x${size.toString(16)} bytes: esptool waits ${Math.round(seen[0])} ms`);
    ok(md5TimeoutMs(size) > seen[0] + 4000, "outer limit stays well above esptool's");
  }
  ok(!Object.prototype.hasOwnProperty.call(s.loader, "timeoutPerMb"), "timeoutPerMb restored after the call");
  ok(s.loader.timeoutPerMb(s.loader.ERASE_REGION_TIMEOUT_PER_MB, 0x1000) === 3000 && s.loader.timeoutPerMb(s.loader.MD5_TIMEOUT_PER_MB, 0x1000) === 3000,
    "other esptool timeouts untouched (and MD5 outside a checksum call too)");
  ok(MD5_MIN_TIMEOUT_MS === 8000 && READ_SETTLE_MS === 250, "constants: 8000 ms minimum, 250 ms pause");
  // repeated requests: every one gets the long timeout and the same answer
  seen.length = 0;
  const answers = [];
  for (let i = 0; i < 6; i++) answers.push(await s.loader.flashMd5sum(0x8000, 0xc00));
  ok(seen.length === 6 && seen.every((t) => t === 8000), "6 repeated requests: 8000 ms each");
  ok(answers.every((a) => a === want(0x8000, 0xc00)), "6 repeated requests: same correct answer");
  s.stop();
}

// ------------------------------------------------ the badge failure, reproduced and fixed
{
  const slow = () => 3500;
  let s = new FakeStub(flash, { md5Delay: slow });
  let r = await attempt(() => s.loader.flashMd5sum(0x2000, 0x1000));
  ok(r.error && /Serial data stream stopped/.test(r.error.message) && r.ms >= 2990 && r.ms < 3400,
    `esptool-js alone: answer after 3.5 s fails like on the badge (${r.error && r.error.message}, ${r.ms} ms)`);
  s.stop();
  s = new FakeStub(flash, { md5Delay: slow });
  s.loader.IS_STUB = true;
  r = await attempt(() => badgeMd5(s.loader, 0x2000, 0x1000));
  ok(r.value === want(0x2000, 0x1000), `with the 8 s minimum: answer after 3.5 s accepted and correct (${r.ms} ms)`);
  s.stop();
  // still bounded: after 8 s it fails, as a coded error, never as a result
  s = new FakeStub(flash, { md5Delay: () => 8600 });
  r = await attempt(() => badgeMd5(s.loader, 0x2000, 0x1000));
  ok(r.error && r.error.code === "MD5_FAILED" && /Serial data stream stopped/.test(r.error.message) && r.ms >= 7990 && r.ms < 8500,
    `answer after 8.6 s: MD5_FAILED at ~8 s (${r.error && r.error.code}, ${r.ms} ms)`);
  s.stop();
  // a slow but wrong answer is still wrong
  s = new FakeStub(makeFlash(), { md5Delay: () => 3500 });
  s.flash[0x2000 + 7] ^= 1;  // the badge's flash differs from what we compare with
  r = await attempt(() => badgeMd5(s.loader, 0x2000, 0x1000));
  ok(r.value && r.value !== want(0x2000, 0x1000), "slow answer is returned as is, and compared by the caller");
  s.stop();
}

// ------------------------------------------------ the pause after a read
{
  // Trailing digest 20 ms after the last acknowledgement.
  for (const [settleMs, expectStray] of [[0, true], [READ_SETTLE_MS, false]]) {
    timing.settleMs = settleMs;
    const s = new FakeStub(flash, { digestAt: [20], md5Delay: () => 40 });
    let stray = 0;
    const rp = s.loader.readPacket.bind(s.loader);
    s.loader.readPacket = async (op, t) => {
      const tr = s.transport, read = tr.read.bind(tr);
      tr.read = async (ms) => { const p = await read(ms); if (op === OP.SPI_FLASH_MD5 && p[0] !== 1) stray++; return p; };
      try { return await rp(op, t); } finally { delete tr.read; }
    };
    const data = await verifiedRead(s.loader, 0x2000, 0x1000);
    ok(md5(data) === want(0x2000, 0x1000), `pause ${settleMs} ms: read confirmed`);
    ok((stray > 0) === expectStray, `pause ${settleMs} ms: ${stray} stray packet(s) during the checksum request`);
    s.stop();
  }
  // Digest in two pieces around the moment the checksum request flushes the input: without the pause the
  // request breaks ("Invalid head of packet"), never a pass; with the pause it is clean.
  for (const [settleMs, fine] of [[15, false], [READ_SETTLE_MS, true]]) {
    timing.settleMs = settleMs;
    const s = new FakeStub(flash, { digestAt: [5, 60], md5Delay: () => 80 });
    const r = await attempt(() => verifiedRead(s.loader, 0x2000, 0x1000));
    if (fine) ok(r.value && md5(r.value) === want(0x2000, 0x1000), "split trailing packet, 250 ms pause: clean");
    else ok(r.error && r.error.code === "MD5_FAILED", `split trailing packet, no pause: stops with ${r.error && r.error.code} (${r.error && r.error.message.slice(0, 60)})`);
    s.stop();
  }
  timing.settleMs = READ_SETTLE_MS;
}

// ------------------------------------------------ the hardware test end to end (guarded, read-only)
async function probe(md5Delay, run = runMd5Probe) {
  const s = new FakeStub(flash, { md5Delay });
  s.loader.cpcLoaderId = "loader-test";
  const g = guardReadOnly(s.loader);
  g.lock();
  const rep = await run(s.loader, { revision: 100, commandLog: g.commands });
  s.stop();
  return { rep, g, s };
}
{
  // first checksum of the bootloader start slow (3.5 s), as observed on the badge
  const slowBoot = (i, a, n) => (a === 0x2000 && n === 0x1000 && i % 2 === 0 ? 3500 : 5);
  let { rep, g, s } = await probe(slowBoot);
  const boot = rep.regions.find((r) => r.address === 0x2000);
  ok(rep.pass, `probe: slow bootloader checksum now PASS (${rep.problems.join("; ")})`);
  ok(boot.match && boot.md5Ms >= 3400 && boot.esptoolTimeoutMs === 8000, `probe: bootloader ${boot.md5Ms} ms, limit 8000 ms`);
  ok(rep.timeouts.esptoolMinMs === 8000 && rep.timeouts.settleAfterReadMs === 250, "probe report shows the timeouts");
  ok(g.blocked.length === 0 && s.ops.every((o) => o === OP.READ_FLASH || o === OP.SPI_FLASH_MD5), "probe: only reads and checksums sent");
  // too slow: FAIL, never PASS
  ({ rep, g, s } = await probe((i, a, n) => (a === 0x2000 && n === 0x1000 && i % 2 === 0 ? 8600 : 5)));
  ok(!rep.pass && rep.problems.some((p) => /bootloader start: flashMd5sum failed in request 1 of 2 \(Serial data stream stopped/.test(p)),
    `probe: answer after 8.6 s is a FAIL (${rep.problems[0]})`);
  ok(g.blocked.length === 0, "probe: still nothing blocked");
  ({ rep } = await probe(() => 5));
  ok(rep.pass, "probe: all fast answers PASS");
}

// ------------------------------------------------ the ota_0 report: same code path and timeout for every request
{
  // first checksum of ota_0 (0x20000, 4 KB) answered after 3.5 s, as on the badge (3009 ms failure)
  const slowOta0 = (i, a, n) => (a === 0x20000 && n === 0x1000 && i % 2 === 0 ? 3500 : 5);
  const { rep, g } = await probe(slowOta0);
  const reqs = rep.diagnostics.requests;
  const ota0 = reqs.filter((r) => r.region.includes("ota_0")), boot = reqs.filter((r) => r.address === "0x2000");
  ok(rep.pass, `current code: slow first ota_0 checksum PASS (${rep.problems.join("; ")})`);
  ok(reqs.every((r) => r.ownTimeoutMs > r.esptoolTimeoutUsedMs + 4000), "own limit above esptool's for every request");
  ok(ota0.length === 2 && ota0[0].attempt === 1 && ota0[0].ms >= 3400 && ota0[0].outcome.startsWith("answer"), "ota_0 request 1 waited 3.5 s and got its answer");
  ok(reqs.every((r) => r.esptoolTimeoutUsedMs >= 8000 && r.wrapperActive && r.loaderId === "loader-test"),
    "every request (bootloader, ota_0, ota_1, 1 MB…) went out with >= 8000 ms, through the wrapper, on one loader");
  ok(boot[0].esptoolTimeoutUsedMs === ota0[0].esptoolTimeoutUsedMs && boot[0].esptoolTimeoutUsedMs === 8000, "bootloader and ota_0: same 8000 ms");
  ok(g.commands.filter((c) => c.op === OP.SPI_FLASH_MD5).length === reqs.length, "guard saw exactly the logged checksum requests");
}

// ------------------------------------------------ the badge symptom reproduced: a stale hwtest.js without the wrapper
{
  // hwtest.js as in the zip of 15:18 (commit 906c61c), next to the current modules: it links (it only imports
  // names the current flashio.js still has), never calls useMd5Timeout, and its checksum requests use esptool's 3 s.
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(tmpdir(), "cpc stale "));
  try {
    cpSync(join(here, "..", "js"), join(tmp, "js"), { recursive: true });
    cpSync(join(here, "..", "vendor"), join(tmp, "vendor"), { recursive: true });
    // a copy of that file (git show 906c61c:cpc-installer/js/hwtest.js), so the test also runs without Git
    const old = readFileSync(join(here, "fixtures", "hwtest-stale-906c61c.js"), "utf8");
    writeFileSync(join(tmp, "js", "hwtest.js"), old);
    const stale = await import(pathToFileURL(join(tmp, "js", "hwtest.js")).href);
    const slowOta0 = (i, a, n) => (a === 0x20000 && n === 0x1000 && i % 2 === 0 ? 3500 : 5);
    const { rep, g } = await probe(slowOta0, stale.runMd5Probe);
    const ota0 = rep.regions.find((r) => r.address === 0x20000);
    ok(!rep.pass && rep.problems.some((p) => /start of app partition 'ota_0': flashMd5sum failed \(Serial data stream stopped/.test(p)),
      `stale hwtest.js: the exact badge failure (${rep.problems[0]})`);
    ok(ota0.md5Ms >= 2990 && ota0.md5Ms < 3400 && ota0.badge === undefined && ota0.badgeAgain === md5(flash.subarray(0x20000, 0x21000)),
      `stale hwtest.js: md5Ms ${ota0.md5Ms}, first answer missing, second correct (as reported)`);
    const staleTimeouts = g.commands.filter((c) => c.op === OP.SPI_FLASH_MD5).map((c) => Math.round(c.timeout));
    console.log("  stale hwtest.js checksum timeouts:", staleTimeouts.join(" "));
    ok(staleTimeouts.slice(0, -2).every((t) => t === 3000) && staleTimeouts.slice(-2).every((t) => t === 8389),
      "stale hwtest.js: every 4-64 KB checksum request had 3000 ms, only the 1 MB ones more (8389 ms, by size)");
    ok(rep.diagnostics === undefined, "stale hwtest.js: no diagnostics in its report (how to recognise it)");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log(`checksum timeout and repeat tests: all passed (${count()} checks)`);
