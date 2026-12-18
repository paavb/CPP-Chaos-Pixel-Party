// Shared test helpers: real WHY2025 fixtures, a simulated 16 MB badge flash with esptool's erase-then-write
// behaviour, and synthetic but structurally valid ESP32-P4 app images.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PT_OFFSET, PT_SIZE } from "../js/plan.js";

export const testDir = dirname(fileURLToPath(import.meta.url));
export const rootDir = join(testDir, "..", "..");

export function fixture(name) {
  const p = join(testDir, name);
  if (!existsSync(p)) throw new Error(`test fixture missing: ${p}`);
  return new Uint8Array(readFileSync(p));
}

// A badge flash as the WHY2025 launcher leaves it: its real partition table and its real empty AppFS.
export function makeFlash() {
  const pt = fixture("fixture-partition-table.bin");
  const appfsImg = fixture("fixture-appfs-empty.bin");
  if (pt.length !== PT_SIZE) throw new Error("partition table fixture has the wrong size");
  if (appfsImg.length !== 0x8000) throw new Error("empty AppFS fixture has the wrong size");
  const flash = new Uint8Array(16 * 1024 * 1024).fill(0xff);
  flash.set(pt, PT_OFFSET);
  flash.set(appfsImg, 0x420000);
  return flash;
}

// esptool writes a region by erasing its 4 KB sectors, then writing. Applying "upTo" bytes of the plan models an
// interruption anywhere: the region being written is erased and only partly written.
export function applyWrites(flash, writes, upTo = Infinity) {
  let budget = upTo;
  for (const w of writes) {
    if (budget <= 0) return;
    const start = w.address - (w.address % 4096);
    const end = Math.ceil((w.address + w.data.length) / 4096) * 4096;
    flash.fill(0xff, start, end);  // erase first (whole sectors)
    const n = Math.min(budget, w.data.length);
    flash.set(w.data.subarray(0, n), w.address);
    budget -= w.data.length;
  }
}

// A valid ESP32-P4 application image of about `size` bytes: header, one segment starting with esp_app_desc_t,
// padding, XOR checksum, appended SHA-256. Content is pseudo-random from `seed`.
export function makeImage(size, seed = 1, version = "0.1.0") {
  let segLen = Math.max(256, size - 24 - 8 - 1 - 32);
  while ((24 + 8 + segLen) % 16 !== 15) segLen--;  // no padding needed before the checksum byte
  const total = 24 + 8 + segLen + 1 + 32;
  const d = new Uint8Array(total);
  const dv = new DataView(d.buffer);
  d[0] = 0xe9; d[1] = 1; d[2] = 2; d[3] = 0x4f;
  dv.setUint32(4, 0x4ff00000, true);
  d[12] = 18; d[13] = 0;  // chip id ESP32-P4
  d[23] = 1;              // hash appended
  dv.setUint32(24, 0x4ff00000, true);
  dv.setUint32(28, segLen, true);
  let x = seed >>> 0;
  for (let i = 32; i < 32 + segLen; i++) { x = (x * 1103515245 + 12345) >>> 0; d[i] = x >>> 24; }
  dv.setUint32(32, 0xabcd5432, true);  // esp_app_desc_t magic
  d.fill(0, 48, 112);
  d.set(new TextEncoder().encode(version), 48);
  d.set(new TextEncoder().encode("application"), 80);
  let cks = 0xef;
  for (let i = 32; i < 32 + segLen; i++) cks ^= d[i];
  d[32 + segLen] = cks;
  d.set(createHash("sha256").update(d.subarray(0, 33 + segLen)).digest(), 33 + segLen);
  return d;
}

// An app's bytes, following its page chain in the metadata (descriptor byte 116 = next page, 0 = last),
// as the launcher's AppFS reads them. Pages need not be contiguous.
export function appBytes(flash, appfsOffset, meta, app) {
  const out = new Uint8Array(app.size);
  let page = app.first, done = 0;
  for (let n = 0; n < 255 && done < app.size; n++) {
    const start = appfsOffset + (page + 1) * 65536;
    const take = Math.min(65536, app.size - done);
    out.set(flash.subarray(start, start + take), done);
    done += take;
    page = meta.raw[128 + page * 128 + 116];
    if (page === 0) break;
  }
  if (done !== app.size) throw new Error(`chain of ${app.slug} ends early`);
  return out;
}

let checks = 0;
export function ok(cond, what) {
  checks++;
  if (!cond) throw new Error("FAILED: " + what);
}
export const count = () => checks;
