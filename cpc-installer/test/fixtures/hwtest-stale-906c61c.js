// Read-only hardware test for flashMd5sum on a real WHY2025 badge (logic; the page is hwtest.html, the
// Web Serial glue is hwtest_page.js). It reads a few flash regions over USB, asks the badge for the MD5 of the
// same regions, and compares. It never writes or erases: readonly.js blocks every such esptool command.
import { md5 } from "./md5.js";
import { MD5_HEX, md5TimeoutMs } from "./flashio.js";
import { parsePartitionTable, WHY2025_APPFS } from "./plan.js";

export const PT = { address: 0x8000, size: 0xc00 };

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

async function badgeMd5Raw(loader, address, size, now) {
  const t0 = now();
  try {
    const raw = await timed(Promise.resolve().then(() => loader.flashMd5sum(address, size)), md5TimeoutMs(size));
    return { raw, ms: Math.round(now() - t0), valid: typeof raw === "string" && MD5_HEX.test(raw) };
  } catch (e) {
    return { error: (e && e.message) || String(e), ms: Math.round(now() - t0), valid: false };
  }
}

// Runs the test. `log(text)` gets progress lines. Returns a report; report.pass is true only if every check
// passed. Expects a loader that is connected (loader.main() done) and guarded (readonly.js, locked).
export async function runMd5Probe(loader, { log = () => {}, now = () => Date.now(), revision = null } = {}) {
  const rep = { pass: false, problems: [], chip: null, revision, stub: null, regions: [], large: null, sanity: null };
  const fail = (p) => { rep.problems.push(p); log("FAIL: " + p); };
  rep.chip = loader && loader.chip ? loader.chip.CHIP_NAME : null;
  rep.stub = loader ? loader.IS_STUB === true : false;
  if (revision !== null) rep.stubFile = revision < 300 ? "esp32p4-rev1" : "esp32p4";
  log(`Chip: ${rep.chip}, revision ${revision === null ? "unknown" : revision}, flasher stub running: ${rep.stub}`);
  if (rep.chip !== "ESP32-P4") fail(`not an ESP32-P4 (${rep.chip})`);
  if (!loader || typeof loader.flashMd5sum !== "function") { fail("this esptool has no flashMd5sum()"); return rep; }
  if (typeof loader.readFlash !== "function") { fail("this esptool has no readFlash()"); return rep; }
  if (!rep.stub) { fail("esptool's flasher stub is not running (ROM mode): the installer refuses this"); return rep; }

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
    if (!(data instanceof Uint8Array) || data.length !== g.size) {
      fail(`${g.name}: read returned ${data && data.length} of ${g.size} bytes`);
      continue;
    }
    entry.local = md5(data);
    const a = await badgeMd5Raw(loader, g.address, g.size, now);
    const b = await badgeMd5Raw(loader, g.address, g.size, now);
    entry.badge = a.raw; entry.badgeAgain = b.raw; entry.md5Ms = a.ms;
    if (a.error || b.error) { fail(`${g.name}: flashMd5sum failed (${a.error || b.error})`); continue; }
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

  const l1 = await badgeMd5Raw(loader, LARGE_REGION.address, LARGE_REGION.size, now);
  const l2 = await badgeMd5Raw(loader, LARGE_REGION.address, LARGE_REGION.size, now);
  rep.large = { ...LARGE_REGION, first: l1.raw, second: l2.raw, ms: l1.ms, timeoutMs: md5TimeoutMs(LARGE_REGION.size) };
  if (l1.error || l2.error) fail(`${LARGE_REGION.name}: flashMd5sum failed (${l1.error || l2.error})`);
  else if (!l1.valid || l1.raw !== l2.raw) fail(`${LARGE_REGION.name}: answers invalid or not repeatable`);
  else log(`${LARGE_REGION.name}: ${l1.raw} twice, ${l1.ms} ms`);

  rep.pass = rep.problems.length === 0;
  log(rep.pass ? "RESULT: PASS: flashMd5sum works on this badge." : `RESULT: FAIL (${rep.problems.length} problems).`);
  return rep;
}
