// Read-only hardware test for flashMd5sum on a real WHY2025 badge (logic; the page is hwtest.html, the
// Web Serial glue is hwtest_page.js). It reads a few flash regions over USB, asks the badge for the MD5 of the
// same regions, and compares. It never writes or erases: readonly.js blocks every such esptool command.
import { md5 } from "./md5.js";
import {
  MD5_HEX, md5TimeoutMs, esptoolMd5TimeoutMs, useMd5Timeout, settle, MD5_MIN_TIMEOUT_MS, timing, CHECKSUM_CODE_ID,
} from "./flashio.js";
import { parsePartitionTable, WHY2025_APPFS } from "./plan.js";

export const PT = { address: 0x8000, size: 0xc00 };

// Must equal flashio.js's CHECKSUM_CODE_ID (see there).
export const HWTEST_CODE_ID = "md5-timeout-8000-settle-250-diag-1";

// TEMPORARY diagnostics (December 2026, checksum timeouts on the badge): one line and one record per
// checksum request. Remove once the timeouts are understood.
export const MD5_DIAGNOSTICS = true;
const OP_MD5 = 0x13;

// Regions read over USB and checked against the badge's MD5. Kept small: 115200 baud reads ~10 KB/s.
export function regionsToRead(partitions) {
  const r = [
    { name: "partition table", ...PT },
    { name: "bootloader start", address: 0x2000, size: 0x1000 },
    { name: "AppFS metadata (both copies)", address: WHY2025_APPFS.offset, size: 0x10000 },
  ];
  for (const p of partitions || []) {
    if (p.type === 0 && p.size >= 0x1000) r.push({ name: `start of app partition '${p.label}'`, address: p.offset, size: 0x1000 });
  }
  return r;
}

// Badge-side MD5 only (no USB read): timing and repeatability on a larger region.
export const LARGE_REGION = { name: "first 1 MB of AppFS (MD5 only)", address: WHY2025_APPFS.offset, size: 0x100000 };

function timed(promise, ms) {
  let timer;
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms); }),
  ]);
}

async function badgeMd5Raw(loader, address, size, now, diag = null, what = null) {
  const t0 = now();
  const rec = diag && what ? {
    n: diag.requests.length + 1, region: what.region, attempt: what.attempt,
    address: "0x" + address.toString(16), size,
    wrapperActive: !!(loader.flashMd5sum && loader.flashMd5sum.cpcMd5Timeout),
    loaderId: loader.cpcLoaderId || null,
    esptoolTimeoutConfiguredMs: esptoolMd5TimeoutMs(size), ownTimeoutMs: md5TimeoutMs(size),
    esptoolTimeoutUsedMs: null, startMs: Math.round(t0 - diag.t0), startIso: new Date().toISOString(),
  } : null;
  const mark = diag && diag.commands ? diag.commands.length : 0;
  let out;
  try {
    const raw = await timed(Promise.resolve().then(() => loader.flashMd5sum(address, size)), md5TimeoutMs(size));
    out = { raw, ms: Math.round(now() - t0), valid: typeof raw === "string" && MD5_HEX.test(raw) };
  } catch (e) {
    out = { error: (e && e.message) || String(e), ms: Math.round(now() - t0), valid: false };
  }
  if (rec) {
    const used = diag.commands ? diag.commands.slice(mark).filter((c) => c.op === OP_MD5).map((c) => c.timeout) : [];
    rec.esptoolTimeoutUsedMs = used.length ? used[used.length - 1] : null;
    rec.endMs = Math.round(now() - diag.t0);
    rec.endIso = new Date().toISOString();
    rec.ms = out.ms;
    rec.outcome = out.error ? "error: " + out.error : out.valid ? "answer " + out.raw : "invalid answer " + String(out.raw).slice(0, 80);
    diag.requests.push(rec);
    diag.log(`[md5 #${rec.n}] ${rec.region} @${rec.address}+0x${size.toString(16)} request ${rec.attempt}/2: ` +
      `esptool timeout used ${rec.esptoolTimeoutUsedMs ?? "?"} ms (configured ${Math.round(rec.esptoolTimeoutConfiguredMs)}), ` +
      `own ${Math.round(rec.ownTimeoutMs)} ms, wrapper ${rec.wrapperActive ? "on" : "OFF"}, ` +
      `start ${rec.startMs} ms, end ${rec.endMs} ms (${rec.ms} ms): ${out.error ? "FAILED " + out.error : out.valid ? "ok" : "invalid"}`);
  }
  return out;
}

// Runs the test. `log(text)` gets progress lines. Returns a report; report.pass is true only if every check
// passed. Expects a loader that is connected (loader.main() done) and guarded (readonly.js, locked).
export async function runMd5Probe(loader, { log = () => {}, now = () => Date.now(), revision = null, commandLog = null } = {}) {
  const rep = { pass: false, problems: [], chip: null, revision, stub: null, regions: [], large: null, sanity: null };
  const diag = MD5_DIAGNOSTICS ? { t0: now(), commands: commandLog, requests: [], log } : null;
  if (diag) {
    rep.diagnostics = { hwtestCodeId: HWTEST_CODE_ID, checksumCodeId: CHECKSUM_CODE_ID, loaderId: loader && loader.cpcLoaderId || null,
      commandLogAvailable: !!commandLog, requests: diag.requests };
    log(`Diagnostics: hwtest.js ${HWTEST_CODE_ID}, flashio.js ${CHECKSUM_CODE_ID}, esptool minimum ${MD5_MIN_TIMEOUT_MS} ms, ` +
      `pause after read ${timing.settleMs} ms, loader ${rep.diagnostics.loaderId || "?"}`);
    if (HWTEST_CODE_ID !== CHECKSUM_CODE_ID) log("WARNING: hwtest.js and flashio.js are from different versions (stale browser cache?)");
  }
  const fail = (p) => { rep.problems.push(p); log("FAIL: " + p); };
  rep.chip = loader && loader.chip ? loader.chip.CHIP_NAME : null;
  rep.stub = loader ? loader.IS_STUB === true : false;
  if (revision !== null) rep.stubFile = revision < 300 ? "esp32p4-rev1" : "esp32p4";
  log(`Chip: ${rep.chip}, revision ${revision === null ? "unknown" : revision}, flasher stub running: ${rep.stub}`);
  if (rep.chip !== "ESP32-P4") fail(`not an ESP32-P4 (${rep.chip})`);
  if (!loader || typeof loader.flashMd5sum !== "function") { fail("this esptool has no flashMd5sum()"); return rep; }
  if (typeof loader.readFlash !== "function") { fail("this esptool has no readFlash()"); return rep; }
  if (!rep.stub) { fail("esptool's flasher stub is not running (ROM mode): the installer refuses this"); return rep; }
  useMd5Timeout(loader);  // the same checksum timeouts as the installer: at least 8 s in esptool
  if (diag) {
    rep.diagnostics.wrapperActiveAfterSetup = !!loader.flashMd5sum.cpcMd5Timeout;
    log(`Diagnostics: checksum timeout wrapper ${rep.diagnostics.wrapperActiveAfterSetup ? "active" : "NOT active"}`);
  }
  rep.timeouts = { esptoolMinMs: MD5_MIN_TIMEOUT_MS, settleAfterReadMs: timing.settleMs };

  let partitions = [];
  for (let i = 0; ; i++) {
    const regions = regionsToRead(partitions);
    if (i >= regions.length) break;
    const g = regions[i];
    const entry = { ...g };
    rep.regions.push(entry);
    const t0 = now();
    let data;
    try {
      data = await timed(Promise.resolve().then(() => loader.readFlash(g.address, g.size)), 60000 + g.size);
    } catch (e) {
      entry.readError = (e && e.message) || String(e);
      fail(`${g.name}: reading failed (${entry.readError})`);
      continue;
    }
    entry.readMs = Math.round(now() - t0);
    await settle();  // as the installer: let the stub's trailing read packet arrive before the checksum request
    if (!(data instanceof Uint8Array) || data.length !== g.size) {
      fail(`${g.name}: read returned ${data && data.length} of ${g.size} bytes`);
      continue;
    }
    entry.local = md5(data);
    const a = await badgeMd5Raw(loader, g.address, g.size, now, diag, { region: g.name, attempt: 1 });
    const b = await badgeMd5Raw(loader, g.address, g.size, now, diag, { region: g.name, attempt: 2 });
    entry.badge = a.raw; entry.badgeAgain = b.raw; entry.md5Ms = a.ms; entry.md5AgainMs = b.ms;
    entry.esptoolTimeoutMs = esptoolMd5TimeoutMs(g.size);
    if (a.error || b.error) {
      fail(`${g.name}: flashMd5sum failed in request ${a.error ? 1 : 2} of 2 (${a.error || b.error})`);
      entry.failedRequest = a.error ? (b.error ? "both" : "first") : "second";
      continue;
    }
    if (!a.valid || !b.valid) { fail(`${g.name}: flashMd5sum answer is not 32 hex characters (${String(a.raw).slice(0, 80)})`); continue; }
    if (a.raw !== b.raw) { fail(`${g.name}: two flashMd5sum answers differ (${a.raw} / ${b.raw})`); continue; }
    entry.match = a.raw === entry.local;
    log(`${g.name} @0x${g.address.toString(16)} +0x${g.size.toString(16)}: USB ${entry.local}, badge ${a.raw} ` +
      `${entry.match ? "MATCH" : "MISMATCH"} (read ${entry.readMs} ms, MD5 ${a.ms} ms)`);
    if (!entry.match) { fail(`${g.name}: MD5 of the data read over USB differs from the badge's MD5`); continue; }
    if (i === 0) {
      try { partitions = parsePartitionTable(data); log(`Partition table: ${partitions.map((p) => p.label).join(", ")}`); }
      catch (e) { fail(`partition table could not be parsed (${e.message})`); }
    }
  }

  // The same MD5 for different content would make the check worthless: two regions whose USB data differ must
  // get different badge answers.
  const done = rep.regions.filter((r) => r.match);
  const distinct = done.filter((r, i) => done.findIndex((s) => s.local === r.local) === i);
  const answers = new Set(distinct.map((r) => r.badge));
  rep.sanity = { distinctContents: distinct.length, distinctAnswers: answers.size };
  if (answers.size !== distinct.length) fail("different flash contents got the same MD5 from the badge");

  const l1 = await badgeMd5Raw(loader, LARGE_REGION.address, LARGE_REGION.size, now, diag, { region: LARGE_REGION.name, attempt: 1 });
  const l2 = await badgeMd5Raw(loader, LARGE_REGION.address, LARGE_REGION.size, now, diag, { region: LARGE_REGION.name, attempt: 2 });
  rep.large = { ...LARGE_REGION, first: l1.raw, second: l2.raw, ms: l1.ms, secondMs: l2.ms,
    esptoolTimeoutMs: esptoolMd5TimeoutMs(LARGE_REGION.size), timeoutMs: md5TimeoutMs(LARGE_REGION.size) };
  if (l1.error || l2.error) fail(`${LARGE_REGION.name}: flashMd5sum failed in request ${l1.error ? 1 : 2} of 2 (${l1.error || l2.error})`);
  else if (!l1.valid || l1.raw !== l2.raw) fail(`${LARGE_REGION.name}: answers invalid or not repeatable`);
  else log(`${LARGE_REGION.name}: ${l1.raw} twice, ${l1.ms} ms`);

  rep.pass = rep.problems.length === 0;
  log(rep.pass ? "RESULT: PASS: flashMd5sum works on this badge." : `RESULT: FAIL (${rep.problems.length} problems).`);
  return rep;
}
