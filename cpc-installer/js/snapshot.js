// Reads a CPC drawing snapshot ("CPCZ" version 1, written by cpc-core's cpc_authority_save and copied to the SD
// card by the beacon's menu "Export saved drawing to SD card"). Pure and read-only: it only reads the bytes it
// is given. Layout (little-endian):
//   0 "CPCZ" | 4 version=1 | 5 w(2) | 7 h(2) | 9 zone(4) | 13 venue_token(4) | 17 config_version(2) |
//   19 head_seq(4) | 23 recent_count(2) | 25 recent_next(2) | 27 recent_count x (event_id 8, seq 4) |
//   w*h*3 RGB, row-major | CRC32 of everything before it (4)

export const SNAP_HDR = 27;
export const SNAP_MAX_W = 64, SNAP_MAX_H = 64, SNAP_RECENT_IDS = 512;  // cpc-core limits

export class SnapshotError extends Error {
  constructor(message, code) { super(message); this.name = "SnapshotError"; this.code = code; }
}

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function parseSnapshot(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new SnapshotError("Not a file.", "SNAP_TYPE");
  const td = new TextDecoder();
  if (bytes.length < SNAP_HDR + 4 || td.decode(bytes.subarray(0, 4)) !== "CPCZ")
    throw new SnapshotError("This is not a CPP/CPC drawing file (no CPCZ header).", "SNAP_MAGIC");
  if (bytes[4] !== 1) throw new SnapshotError(`Unknown CPP/CPC drawing format version ${bytes[4]}.`, "SNAP_VERSION");
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const stored = dv.getUint32(bytes.length - 4, true);
  if (crc32(bytes.subarray(0, bytes.length - 4)) !== stored)
    throw new SnapshotError("The drawing file is damaged (checksum does not match).", "SNAP_CRC");
  const w = dv.getUint16(5, true), h = dv.getUint16(7, true);
  const recentCount = dv.getUint16(23, true), recentNext = dv.getUint16(25, true);
  if (!w || !h || w > SNAP_MAX_W || h > SNAP_MAX_H || recentCount > SNAP_RECENT_IDS || recentNext >= SNAP_RECENT_IDS)
    throw new SnapshotError("The drawing file has impossible sizes.", "SNAP_SIZE");
  const pxOff = SNAP_HDR + recentCount * 12;
  if (bytes.length !== pxOff + w * h * 3 + 4)
    throw new SnapshotError("The drawing file has the wrong length.", "SNAP_LENGTH");
  const zoneRaw = bytes.subarray(9, 13);
  const end = zoneRaw.indexOf(0);
  return {
    w, h,
    zone: td.decode(end < 0 ? zoneRaw : zoneRaw.subarray(0, end)),
    venueToken: dv.getUint32(13, true),
    configVersion: dv.getUint16(17, true),
    headSeq: dv.getUint32(19, true),
    events: recentCount,
    pixels: bytes.slice(pxOff, pxOff + w * h * 3),  // a copy: the caller cannot change the file's bytes
  };
}

export const pixelAt = (s, x, y) => {
  const i = (y * s.w + x) * 3;
  return (s.pixels[i] << 16) | (s.pixels[i + 1] << 8) | s.pixels[i + 2];
};

// Cells that are not the background (white): "how much is drawn".
export function paintedCells(s) {
  let n = 0;
  for (let i = 0; i < s.pixels.length; i += 3) if (s.pixels[i] !== 255 || s.pixels[i + 1] !== 255 || s.pixels[i + 2] !== 255) n++;
  return n;
}
