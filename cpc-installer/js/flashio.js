// Every flash read the installer bases a decision on is confirmed by the badge itself: esptool's flashMd5sum
// (command 0x13, SPI_FLASH_MD5) makes the badge compute the MD5 of the same flash region, which must equal the
// MD5 of what arrived over USB. Any problem with that check stops the installer before anything is written.
//
// Strict on purpose, with no fallback:
//  - esptool's flasher stub must be running (esptool-js loads it in loader.main(); for the ESP32-P4 it has
//    stubs for chip revisions below and from 3.0). Without the stub esptool-js silently stays in ROM mode,
//    where reads and checksums work differently: refused, not worked around;
//  - the answer must be exactly 32 lowercase hex characters (the stub's 16 MD5 bytes, esptool-js toHex);
//  - timeouts: esptool-js gives a checksum request max(3 s, 8 s per MB) (timeoutPerMb, hard-coded 3 s minimum).
//    On the WHY2025 badge a small request (4 KB bootloader start) once failed after 3011 ms with "Serial data
//    stream stopped", while the next request matched. useMd5Timeout() raises that minimum to 8 s for checksum
//    requests only (also those esptool makes itself inside writeFlash); on top of that this module gives up
//    after twice that plus 5 s, in case a USB transfer never returns. A longer wait accepts nothing more: the
//    answer is still checked in full;
//  - after a flash read, a 250 ms pause before the checksum request: esptool-js's readFlash returns as soon as
//    the data is in and does not read the MD5 packet the stub sends after it (Python esptool does). The pause lets
//    that packet arrive, so the next command's input flush drops it instead of it arriving mid-request;
//  - errors become PlanErrors with a code (MD5_*, READ_*) that messages.js explains.
import { md5 } from "./md5.js";
import { PlanError } from "./plan.js";
import { FLASH_SIZE } from "./limits.js";

export const MD5_HEX = /^[0-9a-f]{32}$/;

// Identifies this set of checksum modules; hwtest.js and hwtest_page.js carry the same value (checked by
// test/hwtest.test.mjs). A page that loads a stale copy of one of them sees a different value.
export const CHECKSUM_CODE_ID = "md5-timeout-8000-settle-250-diag-1";

export const MD5_MIN_TIMEOUT_MS = 8000;   // esptool-js itself: 3000
export const MD5_TIMEOUT_PER_MB = 8000;   // as esptool-js
export const READ_SETTLE_MS = 250;

// Only the tests change these (to run the "never answers" cases in milliseconds).
export const timing = { scale: 1, settleMs: READ_SETTLE_MS };

// What esptool waits for a checksum answer once useMd5Timeout() is in place.
export function esptoolMd5TimeoutMs(size) {
  return Math.max(MD5_MIN_TIMEOUT_MS, MD5_TIMEOUT_PER_MB * (size / 1e6));
}

// This module's own outer limit: always well above esptool's.
export function md5TimeoutMs(size) {
  return (2 * esptoolMd5TimeoutMs(size) + 5000) * timing.scale;
}

export const settle = () => new Promise((r) => setTimeout(r, timing.settleMs));

// Gives esptool-js checksum requests at least MD5_MIN_TIMEOUT_MS (instead of its built-in 3 s). Only the
// checksum timeout changes: esptool-js computes it with timeoutPerMb(MD5_TIMEOUT_PER_MB, size) inside
// flashMd5sum; this wraps flashMd5sum on this loader so that, for the duration of the call, timeoutPerMb with
// the MD5 rate returns the larger value. Idempotent.
export function useMd5Timeout(loader) {
  if (!loader || typeof loader.flashMd5sum !== "function" || loader.flashMd5sum.cpcMd5Timeout) return loader;
  const original = loader.flashMd5sum;
  const wrapped = async function (address, size) {
    const had = Object.prototype.hasOwnProperty.call(this, "timeoutPerMb");
    const own = this.timeoutPerMb;
    const base = typeof own === "function" ? own : (rate, n) => Math.max(3000, rate * (n / 1e6));
    this.timeoutPerMb = (rate, n) => (rate === this.MD5_TIMEOUT_PER_MB
      ? Math.max(MD5_MIN_TIMEOUT_MS, base.call(this, rate, n)) : base.call(this, rate, n));
    try {
      return await original.call(this, address, size);
    } finally {
      if (had) this.timeoutPerMb = own; else delete this.timeoutPerMb;
    }
  };
  wrapped.cpcMd5Timeout = true;
  loader.flashMd5sum = wrapped;
  return loader;
}

function withTimeout(promise, ms, onTimeout) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(onTimeout()), ms); }),
  ]);
}

// The flasher stub must be running before any check: called once after loader.main().
export function requireStub(loader) {
  if (!loader || typeof loader.flashMd5sum !== "function" || typeof loader.readFlash !== "function")
    throw new PlanError("This installer's esptool cannot ask the badge for checksums. Nothing was written.", "MD5_UNSUPPORTED");
  if (loader.IS_STUB !== true)
    throw new PlanError("esptool's flasher stub is not running on the badge (it stayed in ROM mode), so its flash " +
      "checksums cannot be used. Nothing was written. Unplug and replug the badge and try again.", "MD5_NO_STUB");
  useMd5Timeout(loader);
}

// The badge's own MD5 of flash [address, address + size), as 32 lowercase hex characters.
export async function badgeMd5(loader, address, size) {
  requireStub(loader);
  if (!Number.isInteger(address) || !Number.isInteger(size) || address < 0 || size <= 0 || address + size > FLASH_SIZE)
    throw new PlanError(`Refusing a checksum request outside the flash (${address}, ${size}).`, "MD5_BAD_RANGE");
  let answer;
  try {
    answer = await withTimeout(Promise.resolve().then(() => loader.flashMd5sum(address, size)), md5TimeoutMs(size),
      () => new PlanError("The badge did not answer a checksum request in time. Nothing was written.", "MD5_TIMEOUT"));
  } catch (e) {
    if (e instanceof PlanError) throw e;
    const err = new PlanError(`The badge's checksum request failed (${(e && e.message) || e}). Nothing was written.`, "MD5_FAILED");
    err.cause = e;
    throw err;
  }
  if (typeof answer !== "string" || !MD5_HEX.test(answer))
    throw new PlanError(`The badge gave an invalid checksum answer (${String(answer).slice(0, 80)}). Nothing was written.`, "MD5_BAD_ANSWER");
  return answer;
}

// A read the installer may rely on: the data, confirmed by the badge's MD5. A mismatch or a short read is
// read again (a USB glitch); every other problem stops at once.
export async function verifiedRead(loader, address, size, retries = 2) {
  requireStub(loader);
  let last = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    let data;
    try {
      data = await loader.readFlash(address, size);
    } catch (e) {
      const err = new PlanError(`Reading the badge failed (${(e && e.message) || e}). Nothing was written.`, "READ_FAILED");
      err.cause = e;
      throw err;
    }
    if (!(data instanceof Uint8Array) || data.length !== size) {
      last = `got ${data && data.length} of ${size} bytes`;
      await settle();
      continue;
    }
    await settle();  // let the stub's trailing read packet arrive before the next command (see top)
    const remote = await badgeMd5(loader, address, size);
    if (md5(data) === remote) return data;
    last = "checksum mismatch";
  }
  throw new PlanError("Reading the badge over USB gave damaged data (" + last + "). Nothing was written. Use another " +
    "USB cable or port, reconnect and try again.", "READ_MISMATCH");
}
