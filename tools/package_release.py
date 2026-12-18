#!/usr/bin/env python3
"""Puts a built CPC app into the installer site: cpc-installer/firmware/{cpc-why2025.bin, manifest.json,
metadata.json, icons, LICENSE}.

Version and revision come only from release.json (tools/release.py). The binary must be a complete, undamaged
ESP32-P4 app image (tools/esp_image.py) built from that same version (its esp_app_desc_t.version, which ESP-IDF
takes from release.json as PROJECT_VER). Nothing is written when any check fails.

Usage: python3 tools/package_release.py [path/to/application.bin] [--notes "text"] [--out DIR]
"""
import argparse, datetime, hashlib, json, os, shutil, subprocess, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import esp_image  # noqa: E402
import release  # noqa: E402

ROOT = release.ROOT
META_DIR = os.path.join(ROOT, "cpc-badge-app", "metadata")


def git_commit():
    """Short commit hash, or "" when this is not a Git checkout or Git is not installed (no error output)."""
    try:
        out = subprocess.run(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                             timeout=10)
        return out.stdout.strip() if out.returncode == 0 else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("bin", nargs="?", default=os.path.join(ROOT, "cpc-badge-app", "build", "why2025", "application.bin"))
    ap.add_argument("--notes", default="")
    ap.add_argument("--out", default=os.path.join(ROOT, "cpc-installer", "firmware"))
    a = ap.parse_args(argv)

    try:
        r = release.load()
    except release.ReleaseError as e:
        sys.exit(f"release.json: {e}")
    try:
        with open(a.bin, "rb") as f:
            data = f.read()
    except OSError as e:
        sys.exit(f"cannot read the app: {e}\nBuild it first: tools/build_badge.sh")
    try:
        info = esp_image.validate(data)
    except esp_image.ImageError as e:
        sys.exit(f"{a.bin}: {e}")
    if info["version"] != r["version"]:
        sys.exit(f"{a.bin} was built as version {info['version']!r}, release.json says {r['version']!r}: rebuild it")
    with open(os.path.join(META_DIR, "metadata.json"), encoding="utf-8") as f:
        meta = release.with_release(json.load(f), r)
    exe = meta["application"][0]["executable"]
    manifest = {
        "version": r["version"], "revision": r["revision"], "date": datetime.date.today().isoformat(),
        "commit": git_commit(), "file": exe, "size": len(data),
        "md5": hashlib.md5(data).hexdigest(), "sha256": hashlib.sha256(data).hexdigest(), "notes": a.notes,
    }

    # write everything into a temporary folder first, then move it in: never a half-updated release
    os.makedirs(a.out, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=a.out) as tmp:
        with open(os.path.join(tmp, exe), "wb") as f:
            f.write(data)
        for name in ("icon16.png", "icon32.png", "icon64.png"):
            shutil.copy(os.path.join(META_DIR, name), tmp)
        shutil.copy(os.path.join(ROOT, "LICENSE"), tmp)
        with open(os.path.join(tmp, "metadata.json"), "w", encoding="utf-8") as f:
            f.write(release._dump(meta))  # byte for byte what tools/release.py sync writes
        with open(os.path.join(tmp, "manifest.json"), "w", encoding="utf-8") as f:  # last: it points at the rest
            json.dump(manifest, f, indent=2)
            f.write("\n")
        for name in (exe, "icon16.png", "icon32.png", "icon64.png", "LICENSE", "metadata.json", "manifest.json"):
            os.replace(os.path.join(tmp, name), os.path.join(a.out, name))
    print(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
