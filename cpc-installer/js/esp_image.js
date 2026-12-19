// ESP-IDF application image checks, shared by the installer and its tests (tools/esp_image.py does the same in
// Python for the packaging step; cpc-installer/test/image.test.mjs keeps them in step).
//
// Layout (esp_image_format.h): 24-byte header (magic 0xE9, segment count, …, chip id at 12, hash_appended at 23),
// segments of (load address, length, data), zero padding so that the checksum byte ends a 16-byte block (XOR of
// all segment data, seeded with 0xEF), then, when hash_appended = 1, the SHA-256 of everything before it.
// The application description (esp_app_desc_t, magic 0xABCD5432) starts the first segment: image offset 32.
import { MAX_APP_SIZE, ESP32P4_CHIP_ID } from "./limits.js";

export class ImageError extends Error {}

const APP_DESC_MAGIC = 0xabcd5432;
const cstr = (b) => new TextDecoder().decode(b.subarray(0, b.indexOf(0) < 0 ? b.length : b.indexOf(0)));

// Structure and limits, without hashing. Returns { end, hashOffset, version, project }.
export function parseImage(data) {
  if (!(data instanceof Uint8Array) || data.length === 0) throw new ImageError("The app file is empty.");
  if (data.length < 64) throw new ImageError("This file is too small to be an app.");
  if (data[0] !== 0xe9)
    throw new ImageError("This is not an ESP32 application image (no 0xE9 magic). Use build/why2025/application.bin, " +
      "not the bootloader or a merged image.");
  const chip = data[12] | (data[13] << 8);
  if (chip !== ESP32P4_CHIP_ID)
    throw new ImageError(`This image is for another chip (chip id ${chip}); the WHY2025 badge's main processor is an ESP32-P4.`);
  if (data.length > MAX_APP_SIZE)
    throw new ImageError(`The app is ${data.length} bytes; the launcher can start at most ${MAX_APP_SIZE} bytes.`);
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const segments = data[1];
  if (segments < 1 || segments > 16) throw new ImageError(`The image header is damaged (${segments} segments).`);
  let off = 24;
  for (let i = 0; i < segments; i++) {
    if (off + 8 > data.length) throw new ImageError("The app file is cut short (segment header missing).");
    const len = dv.getUint32(off + 4, true);
    off += 8;
    if (len > data.length - off) throw new ImageError("The app file is cut short or damaged (segment longer than the file).");
    off += len;
  }
  off += 15 - (off % 16);  // padding up to the checksum byte
  const checksumOffset = off;
  off += 1;
  if (data[23] !== 1)
    throw new ImageError("The image has no built-in SHA-256 (hash_appended = 0); ESP-IDF app builds always add it.");
  const hashOffset = off;
  const end = off + 32;
  if (end > data.length) throw new ImageError("The app file is cut short (its SHA-256 is missing).");
  if (end !== data.length) throw new ImageError(`The app file has ${data.length - end} unexpected bytes at the end.`);
  if (dv.getUint32(32, true) !== APP_DESC_MAGIC)
    throw new ImageError("This image has no application description: it is not an app (a bootloader?).");
  return { checksumOffset, hashOffset, end, version: cstr(data.subarray(48, 80)), project: cstr(data.subarray(80, 112)) };
}

// Full check: structure, the checksum byte, and the built-in SHA-256 (async: WebCrypto / node:crypto webcrypto).
export async function validateImage(data, subtle = globalThis.crypto.subtle) {
  const info = parseImage(data);
  let cks = 0xef, off = 24;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < data[1]; i++) {
    const len = dv.getUint32(off + 4, true);
    off += 8;
    for (let j = off; j < off + len; j++) cks ^= data[j];
    off += len;
  }
  if (data[info.checksumOffset] !== cks) throw new ImageError("The app file is damaged (checksum mismatch).");
  const digest = new Uint8Array(await subtle.digest("SHA-256", data.subarray(0, info.hashOffset)));
  const stored = data.subarray(info.hashOffset, info.end);
  if (!digest.every((b, i) => b === stored[i])) throw new ImageError("The app file is damaged (built-in SHA-256 mismatch).");
  return info;
}

export async function sha256hex(data, subtle = globalThis.crypto.subtle) {
  const h = new Uint8Array(await subtle.digest("SHA-256", data));
  return [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
}
