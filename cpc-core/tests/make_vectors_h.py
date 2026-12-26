#!/usr/bin/env python3
"""Turns the shared test files in tests/formats into a C header for test_formats.c.

Usage: make_vectors_h.py <formats directory> <output header>
"""
import json
import pathlib
import sys


def c_bytes(hexa):
    return "{" + ",".join("0x" + hexa[i:i + 2] for i in range(0, len(hexa), 2)) + "}"


def main():
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    table = json.loads((src / "canvas_formats.json").read_text())["formats"]
    vec = json.loads((src / "vectors.json").read_text())
    bt = vec["bluetooth"]
    o = ["// Made by make_vectors_h.py from tests/formats. Do not edit.", "#pragma once", "#include <stdint.h>", ""]
    o.append("static const struct { int format, w, h, bytes, major, config; } json_formats[] = {")
    o += ["    {%d, %d, %d, %d, %d, %d}," % (f["format"], f["width"], f["height"], f["bytes"], f["protocol_major"],
                                            f["config_version"]) for f in table]
    o.append("};")
    o.append("static const struct { const char* file; int format, w, h; const char* sha256;")
    o.append("                      struct { int x, y; uint32_t rgb; } px[5]; } json_drawings[] = {")
    for d in vec["drawings"]:
        assert len(d["pixels"]) == 5
        px = ", ".join("{%d, %d, 0x%s}" % tuple(p) for p in d["pixels"])
        o.append('    {"%s", %d, %d, %d, "%s", {%s}},' % (d["file"], d["format"], d["width"], d["height"], d["sha256"], px))
    o.append("};")
    for k in ("venue", "passphrase", "zone"):
        o.append('#define V_%s "%s"' % (k.upper(), bt[k]))
    o.append("#define V_BEACON 0x%su\n#define V_DEVICE 0x%su\n#define V_HEAD %du" % (bt["beacon_id"], bt["device_id"], bt["head_seq"]))
    for k in ("beacon_nonce", "painter_nonce", "session_key"):
        o.append("static const uint8_t v_%s[] = %s;" % (k, c_bytes(bt[k])))
    o.append("static const struct { int format; uint8_t adv[19], info[25], event[44]; } json_bt[] = {")
    o += ["    {%d, %s,\n     %s,\n     %s}," % (f["format"], c_bytes(f["advertisement"]), c_bytes(f["info"]),
                                                 c_bytes(f["paint_last_pixel_FFCC99"])) for f in bt["formats"]]
    o.append("};")
    out.write_text("\n".join(o) + "\n")


main()
