// The read-only hardware test (hwtest.html): the guard that blocks every flash write/erase, and the probe logic,
// against simulated badges and against the real esptool-js ESPLoader with a fake serial port.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { ESPLoader } from "../vendor/esptool-js/esptool.js";
import { guardReadOnly, OP, FORBIDDEN_OPS, WRITE_METHODS, ReadOnlyViolation } from "../js/readonly.js";
import { runMd5Probe, regionsToRead } from "../js/hwtest.js";
import { timing } from "../js/flashio.js";
import { md5 } from "../js/md5.js";
import { makeFlash, ok, count } from "./helpers.mjs";

timing.scale = 0.002;
timing.settleMs = 0;  // the 250 ms pause after reads has its own test (md5timeout.test.mjs)
const here = dirname(fileURLToPath(import.meta.url));
const js = (f) => readFileSync(join(here, "..", "js", f), "utf8");
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

// ------------------------------------------------ guard on a fake loader
class FakeLoader {
  constructor(flash, { stub = true, md5fn = null } = {}) {
    Object.assign(this, { flash, IS_STUB: stub, ops: [], chip: { CHIP_NAME: "ESP32-P4" }, md5fn });
  }
  async command(op) { this.ops.push(op); return [0, new Uint8Array(0)]; }
  async readFlash(a, n) { await this.command(OP.READ_FLASH); return this.flash.slice(a, a + n); }
  async flashMd5sum(a, n) {
    await this.command(OP.SPI_FLASH_MD5);
    return this.md5fn ? this.md5fn(a, n, this.flash) : md5(this.flash.subarray(a, a + n));
  }
  async writeFlash() { await this.command(OP.FLASH_DEFL_BEGIN); }
  async eraseFlash() { await this.command(OP.ERASE_FLASH); }
  async runSpiflashCommand(cmd) { return 0; }
}
{
  const L = new FakeLoader(makeFlash()), g = guardReadOnly(L);
  for (const op of FORBIDDEN_OPS) {
    let e = null;
    try { await L.command(op, new Uint8Array(4)); } catch (x) { e = x; }
    ok(e instanceof ReadOnlyViolation, `connect phase: op 0x${op.toString(16)} blocked`);
  }
  ok(!L.ops.some((o) => FORBIDDEN_OPS.includes(o)), "no forbidden op reached the port");
  for (const op of [OP.SYNC, OP.READ_REG, OP.WRITE_REG, OP.MEM_BEGIN, OP.MEM_DATA, OP.MEM_END, OP.GET_SECURITY_INFO])
    ok((await L.command(op)) !== undefined, `connect phase: op 0x${op.toString(16)} (connect / stub into RAM) allowed`);
  ok((await L.runSpiflashCommand(0x9f)) === 0, "connect phase: flash ID read allowed");
  for (const spi of [0x06, 0x02, 0x20, 0xd8, 0xc7, 0x01]) {
    let e = null;
    try { await L.runSpiflashCommand(spi); } catch (x) { e = x; }
    ok(e instanceof ReadOnlyViolation, `SPI flash command 0x${spi.toString(16)} (write/erase/status) blocked`);
  }
  for (const m of WRITE_METHODS) {
    let e = null;
    try { await L[m]({ fileArray: [{ data: new Uint8Array(4), address: 0x420000 }] }); } catch (x) { e = x; }
    ok(e instanceof ReadOnlyViolation, `${m}() blocked`);
  }
  g.lock();
  for (const op of [OP.MEM_BEGIN, OP.MEM_DATA, OP.MEM_END, OP.WRITE_REG, OP.SYNC, OP.CHANGE_BAUDRATE, ...FORBIDDEN_OPS]) {
    let e = null;
    try { await L.command(op); } catch (x) { e = x; }
    ok(e instanceof ReadOnlyViolation, `read phase: op 0x${op.toString(16)} blocked`);
  }
  let e = null;
  try { await L.runSpiflashCommand(0x9f); } catch (x) { e = x; }
  ok(e instanceof ReadOnlyViolation, "read phase: no SPI commands at all");
  ok(await L.readFlash(0x8000, 16) instanceof Uint8Array, "read phase: readFlash allowed");
  ok(typeof await L.flashMd5sum(0x8000, 16) === "string", "read phase: flashMd5sum allowed");
  ok(!L.ops.some((o) => FORBIDDEN_OPS.includes(o)), "still no forbidden op reached the port");
}

// ------------------------------------------------ guard on the real esptool-js loader (fake serial port)
{
  const sent = [];
  const transport = {
    tracing: false, baudrate: 115200,
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
    device: { getInfo: () => ({ usbVendorId: 0x1a86 }) },
    flushInput() {}, hexConvert: () => "", trace() {},
    async write(d) { sent.push(d); },
    async read() { throw new Error("fake port: no answer"); },
    async drainInput() {},
  };
  const L = new ESPLoader({ transport, baudrate: 115200, terminal: { clean() {}, writeLine() {}, write() {} } });
  L.IS_STUB = true;
  L.chip = { CHIP_NAME: "ESP32-P4", SPI_REG_BASE: 0, SPI_USR_OFFS: 0, SPI_USR1_OFFS: 0, SPI_USR2_OFFS: 0, SPI_W0_OFFS: 0 };
  const g = guardReadOnly(L);
  g.lock();
  const ops = () => sent.map((d) => d[1]);
  for (const call of [
    () => L.writeFlash({ fileArray: [{ data: new Uint8Array(4096), address: 0x420000 }], flashSize: "keep", flashMode: "keep", flashFreq: "keep", eraseAll: false, compress: true }),
    () => L.eraseFlash(), () => L.flashBegin(4096, 0x420000), () => L.flashDeflBegin(4096, 100, 0x420000),
    () => L.flashBlock(new Uint8Array(16), 0), () => L.flashDeflBlock(new Uint8Array(16), 0), () => L.flashFinish(), () => L.flashDeflFinish(),
    () => L.command(OP.ERASE_REGION, new Uint8Array(8)), () => L.memBegin(16, 1, 16, 0x4ff00000), () => L.writeReg(0x500d0000, 1),
  ]) {
    let e = null;
    try { await call(); } catch (x) { e = x; }
    ok(e instanceof ReadOnlyViolation, `real esptool-js: blocked (${e && e.message.slice(0, 50)})`);
  }
  ok(sent.length === 0, "real esptool-js: nothing at all sent to the port for any write/erase attempt");
  try { await L.flashMd5sum(0x8000, 0xc00); } catch (_) { /* fake port does not answer */ }
  try { await L.readFlash(0x8000, 0xc00); } catch (_) { /* fake port does not answer */ }
  ok(JSON.stringify(ops()) === JSON.stringify([OP.SPI_FLASH_MD5, OP.READ_FLASH]), `real esptool-js: md5 and read go out as 0x13 / 0xd2 (${ops()})`);
  ok(sent.every((d) => !FORBIDDEN_OPS.includes(d[1])), "real esptool-js: no forbidden op in anything sent");
  ok(g.blocked.length >= 11, "every attempt recorded as blocked");
}

// ------------------------------------------------ probe logic
async function probe(L) {
  const g = guardReadOnly(L);
  g.lock();
  const lines = [];
  const rep = await runMd5Probe(L, { log: (t) => lines.push(t), revision: 100 });
  return { rep, g, lines };
}
{
  const f = makeFlash();
  const { rep, g } = await probe(new FakeLoader(f));
  ok(rep.pass && rep.problems.length === 0, "good badge: PASS");
  ok(rep.regions.length >= 4 && rep.regions.every((r) => r.match), `good badge: ${rep.regions.length} regions match`);
  ok(rep.regions.some((r) => r.name.includes("partition table")) && rep.regions.some((r) => r.name.includes("AppFS")), "partition table and AppFS checked");
  ok(rep.stubFile === "esp32p4-rev1", "stub choice reported from the chip revision");
  ok(rep.large && rep.large.first === md5(f.subarray(0x420000, 0x520000)), "1 MB badge-side MD5 checked");
  ok(g.blocked.length === 0, "probe never tries to write");
}
const failing = [
  ["ROM mode", (f) => new FakeLoader(f, { stub: false }), /stub/],
  ["wrong checksums", (f) => new FakeLoader(f, { md5fn: () => "0".repeat(32) }), /differs|same MD5/],
  ["ROM-format answer", (f) => new FakeLoader(f, { md5fn: (a, n, fl) => [...md5(fl.subarray(a, a + n))].map((c) => c.charCodeAt(0).toString(16)).join("") }), /32 hex/],
  ["not repeatable", (f) => { let i = 0; return new FakeLoader(f, { md5fn: (a, n, fl) => (i++ % 2 ? "f".repeat(32) : md5(fl.subarray(a, a + n))) }); }, /differ/],
  ["never answers", (f) => new FakeLoader(f, { md5fn: () => new Promise(() => {}) }), /no answer/],
  ["throws", (f) => new FakeLoader(f, { md5fn: () => { throw new Error("Timeout"); } }), /failed/],
  ["no flashMd5sum", (f) => { const L = new FakeLoader(f); L.flashMd5sum = undefined; return L; }, /no flashMd5sum/],
  ["other chip", (f) => { const L = new FakeLoader(f); L.chip = { CHIP_NAME: "ESP32-C6" }; return L; }, /not an ESP32-P4/],
];
for (const [name, mk, why] of failing) {
  const { rep, g } = await probe(mk(makeFlash()));
  ok(!rep.pass && rep.problems.some((p) => why.test(p)), `${name}: FAIL (${rep.problems[0]})`);
  ok(g.blocked.length === 0, `${name}: still no write attempt`);
}
ok(regionsToRead([{ type: 0, offset: 0x20000, size: 0x200000, label: "factory" }, { type: 1, offset: 0x9000, size: 0x6000, label: "nvs" }])
  .some((r) => r.address === 0x20000) , "app partitions get a region, data partitions do not");

// ------------------------------------------------ static: who can write
{
  const files = readdirSync(join(here, "..", "js")).filter((f) => f.endsWith(".js"));
  const callers = (re) => files.filter((f) => re.test(code(js(f))));
  ok(JSON.stringify(callers(/\.writeFlash\s*\(/)) === JSON.stringify(["session.js"]), "only session.js calls writeFlash");
  ok(callers(/\.(eraseFlash|eraseRegion|flashBegin|flashDeflBegin)\s*\(/).length === 0, "no installer code erases or starts a raw flash write");
  ok(!/eraseAll:\s*true/.test(code(js("session.js"))), "erase-all never requested");
  for (const f of ["hwtest.js", "hwtest_page.js", "readonly.js"]) {
    const s = code(js(f));
    ok(!/from "\.\/(session|appfs|plan_write|installer)\.js"/.test(s), `${f} imports nothing that writes`);
    ok(!/\.(writeFlash|eraseFlash|eraseRegion|flashBegin|flashDeflBegin|flashBlock|flashDeflBlock|writeReg|memBegin)\s*\(/.test(s), `${f} calls no write method`);
  }
  const page = code(js("hwtest_page.js"));
  ok(page.indexOf("guardReadOnly(loader)") < page.indexOf("loader.main(") && page.indexOf("loader.main(") < page.indexOf("guard.lock()") &&
     page.indexOf("guard.lock()") < page.indexOf("runMd5Probe("), "page order: guard, connect, lock, probe");
}

// ------------------------------------------------ diagnostics: version stamps and command timeouts
{
  const id = (f, name) => (js(f).match(new RegExp(name + ' = "([^"]+)"')) || [])[1];
  const ids = [id("flashio.js", "CHECKSUM_CODE_ID"), id("hwtest.js", "HWTEST_CODE_ID"), id("hwtest_page.js", "PAGE_CODE_ID")];
  ok(ids.every((x) => x && x === ids[0]), `the three checksum test files carry the same code id (${ids})`);
  const L = new FakeLoader(makeFlash());
  L.DEFAULT_TIMEOUT = 3000;
  const g = guardReadOnly(L);
  await L.command(OP.SYNC);
  g.lock();
  await L.command(OP.SPI_FLASH_MD5, new Uint8Array(16), 0, true, 8000);
  ok(g.commands.length === 2 && g.commands[0].timeout === 3000 && g.commands[1].timeout === 8000 && g.commands[1].op === OP.SPI_FLASH_MD5,
    "guard records each command with the timeout esptool uses");
  const { rep } = await probe(new FakeLoader(makeFlash()));
  const d = rep.diagnostics;
  ok(d && d.requests.length === 2 * rep.regions.length + 2, `one diagnostic record per checksum request (${d && d.requests.length})`);
  ok(d.requests.every((r, i) => r.n === i + 1 && (r.attempt === 1 || r.attempt === 2) && r.wrapperActive &&
    r.esptoolTimeoutConfiguredMs >= 8000 && r.ownTimeoutMs > 0 &&  // own limit scaled down in this file
    r.endMs >= r.startMs && r.address.startsWith("0x")),
    "records: number, request 1/2, wrapper on, esptool and own timeout, start/end, address");
  ok(d.wrapperActiveAfterSetup === true && d.hwtestCodeId === d.checksumCodeId, "report shows wrapper active and matching code ids");
}

console.log(`read-only hardware test tests: all passed (${count()} checks)`);
