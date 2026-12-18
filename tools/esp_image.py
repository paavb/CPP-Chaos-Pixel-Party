#!/usr/bin/env python3
"""ESP-IDF application image checks for packaging: the same rules as cpc-installer/js/esp_image.js
(cpc-installer/test/release.test.mjs runs both on the same images).

Layout: 24-byte header (0xE9, segment count, ..., chip id at 12, hash_appended at 23), segments (address, length,
data), padding up to a checksum byte that ends a 16-byte block (XOR of segment data seeded with 0xEF), then the
SHA-256 of everything before. esp_app_desc_t (magic 0xABCD5432, version at 48, project name at 80) starts the
first segment at image offset 32."""
import hashlib, struct, sys

# Same limit as cpc-installer/js/limits.js and tools/build_badge.sh: below 50 x 64 KB.
MAX_APP_SIZE = 50 * 65536 - 1
ESP32P4_CHIP_ID = 18
APP_DESC_MAGIC = 0xABCD5432


class ImageError(Exception):
    pass


def _cstr(b):
    return b.split(b"\0", 1)[0].decode("utf-8", "replace")


def validate(data):
    """Raises ImageError for anything that is not a complete, undamaged ESP32-P4 app image.
    Returns {"version", "project", "size"}."""
    if not data:
        raise ImageError("the app file is empty")
    if len(data) < 64:
        raise ImageError("too small to be an app")
    if data[0] != 0xE9:
        raise ImageError("not an ESP32 application image (no 0xE9 magic)")
    chip = data[12] | data[13] << 8
    if chip != ESP32P4_CHIP_ID:
        raise ImageError(f"image for another chip (chip id {chip}), not the ESP32-P4")
    if len(data) > MAX_APP_SIZE:
        raise ImageError(f"{len(data)} bytes: the launcher can start at most {MAX_APP_SIZE}")
    segments = data[1]
    if not 1 <= segments <= 16:
        raise ImageError(f"damaged header ({segments} segments)")
    off, cks = 24, 0xEF
    for _ in range(segments):
        if off + 8 > len(data):
            raise ImageError("cut short (segment header missing)")
        _, length = struct.unpack_from("<II", data, off)
        off += 8
        if length > len(data) - off:
            raise ImageError("cut short or damaged (segment longer than the file)")
        for b in data[off:off + length]:
            cks ^= b
        off += length
    off += 15 - (off % 16)
    if data[23] != 1:
        raise ImageError("no built-in SHA-256 (hash_appended = 0)")
    end = off + 1 + 32
    if end > len(data):
        raise ImageError("cut short (SHA-256 missing)")
    if end != len(data):
        raise ImageError(f"{len(data) - end} unexpected bytes at the end")
    if struct.unpack_from("<I", data, 32)[0] != APP_DESC_MAGIC:
        raise ImageError("no application description: not an app (a bootloader?)")
    if data[off] != cks:
        raise ImageError("damaged (checksum mismatch)")
    if hashlib.sha256(data[:off + 1]).digest() != data[off + 1:end]:
        raise ImageError("damaged (built-in SHA-256 mismatch)")
    return {"version": _cstr(data[48:80]), "project": _cstr(data[80:112]), "size": len(data)}


if __name__ == "__main__":
    rc = 0
    for path in sys.argv[1:]:
        try:
            with open(path, "rb") as f:
                info = validate(f.read())
            print(f"ok    {path}  version {info['version']}  {info['size']} bytes")
        except (OSError, ImageError) as e:
            print(f"FAIL  {path}: {e}")
            rc = 1
    sys.exit(rc)
