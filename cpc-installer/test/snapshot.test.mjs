// The read-only drawing viewer's parser (snapshot.js) against files written by cpc-core's own C code, plus
// every kind of damage. The viewer only reads the bytes it is given.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSnapshot, pixelAt, paintedCells, crc32, SnapshotError } from "../js/snapshot.js";
import { ok, count } from "./helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const core = join(here, "..", "..", "cpc-core");
const tmp = mkdtempSync(join(tmpdir(), "cpc snap "));
let file;
try {
  const exe = join(tmp, "make_snapshot");
  execFileSync(process.env.CC || "cc", ["-std=c99", "-O1", "-I", join(core, "include"), join(here, "make_snapshot.c"),
    join(core, "src", "cpc_canvas.c"), join(core, "src", "cpc_crypto.c"), "-o", exe]);
  const out = join(tmp, "D2.cpcz");
  const n = Number(execFileSync(exe, [out], { encoding: "utf8" }).trim());
  file = new Uint8Array(readFileSync(out));
  ok(file.length === n, `C wrote ${n} bytes`);
} finally { rmSync(tmp, { recursive: true, force: true }); }

const s = parseSnapshot(file);
ok(s.w === 40 && s.h === 36 && s.zone === "D2" && s.venueToken === 0x1234abcd && s.headSeq === 4242 && s.events === 3,
  "header fields as cpc-core saved them");
ok(pixelAt(s, 0, 0) === 0xff0000 && pixelAt(s, 39, 0) === 0xff0000 && pixelAt(s, 39, 35) === 0x123456 &&
  pixelAt(s, 5, 7) === 0x000000 && pixelAt(s, 10, 10) === 0xffffff, "pixels as drawn");
ok(paintedCells(s) === 42, "42 cells drawn");
const before = file.slice();
s.pixels[0] = 7;
ok(file.every((b, i) => b === before[i]), "the parsed pixels are a copy: the file bytes never change");

const bad = (mutate, code, what) => {
  const b = file.slice();
  const r = mutate(b) || b;
  let c = "";
  try { parseSnapshot(r); } catch (e) { c = e instanceof SnapshotError ? e.code : "other:" + e.message; }
  ok(c === code, `${what}: ${code} (got ${c})`);
};
const fixCrc = (b) => { new DataView(b.buffer).setUint32(b.length - 4, crc32(b.subarray(0, b.length - 4)), true); return b; };
bad((b) => { b[0] = 0x58; }, "SNAP_MAGIC", "not CPCZ");
bad((b) => { b[4] = 2; fixCrc(b); }, "SNAP_VERSION", "other version");
bad((b) => { b[200] ^= 1; }, "SNAP_CRC", "one changed pixel byte");
bad((b) => { b[b.length - 1] ^= 1; }, "SNAP_CRC", "changed checksum");
bad((b) => fixCrc(b.slice(0, b.length - 3).slice()), "SNAP_LENGTH", "truncated (checksum recomputed)");
bad((b) => b.slice(0, b.length - 3), "SNAP_CRC", "truncated");
bad((b) => { b[5] = 65; fixCrc(b); }, "SNAP_SIZE", "width 65");
bad((b) => { b[7] = 0; b[8] = 0; fixCrc(b); }, "SNAP_SIZE", "height 0");
bad((b) => { b[23] = 4; fixCrc(b); }, "SNAP_LENGTH", "recent count does not match the length");
bad(() => new Uint8Array(10), "SNAP_MAGIC", "tiny file");
bad(() => new Uint8Array(0), "SNAP_MAGIC", "empty file");
let t = "";
try { parseSnapshot("CPCZ"); } catch (e) { t = e.code; }
ok(t === "SNAP_TYPE", "not bytes");

// read-only by construction: the viewer module has no way to write anything
const src = readFileSync(join(here, "..", "js", "snapshot.js"), "utf8");
ok(!/writeFlash|serial|fetch\(|XMLHttpRequest|localStorage|indexedDB|createWritable|showSaveFilePicker/.test(src),
  "snapshot.js: no port, network or file writing");

console.log(`drawing snapshot tests: all passed (${count()} checks)`);
