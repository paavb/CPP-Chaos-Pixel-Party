#!/usr/bin/env python3
"""The one place the CPC release version is read: release.json in the project root.

  version   semantic version "MAJOR.MINOR.PATCH" of the release (what people see)
  revision  AppFS / launcher revision, an integer 1..65535 stored with the app on the badge

Revision rule (docs/RELEASING.md): +1 for every build that is published or installed on a badge, whatever the
version change; it never goes down and is never reused. 0.1.0 is revision 1.

`python3 tools/release.py sync` writes the version into the files that carry a copy (both metadata.json files,
cpc-installer/package.json, cpc-installer/js/version.js); `check` fails if any of them differs. ESP-IDF reads
release.json itself (cpc-badge-app/CMakeLists.txt).
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")
METADATA = os.path.join(ROOT, "cpc-badge-app", "metadata", "metadata.json")
PACKAGE = os.path.join(ROOT, "cpc-installer", "package.json")
VERSION_JS = os.path.join(ROOT, "cpc-installer", "js", "version.js")
SITE_METADATA = os.path.join(ROOT, "cpc-installer", "firmware", "metadata.json")  # used by the SD card ZIP


class ReleaseError(Exception):
    pass


def load(path=os.path.join(ROOT, "release.json")):
    try:
        with open(path, encoding="utf-8") as f:
            r = json.load(f)
    except (OSError, ValueError) as e:
        raise ReleaseError(f"cannot read {path}: {e}")
    if not isinstance(r, dict) or set(r) != {"version", "revision"}:
        raise ReleaseError("release.json must contain exactly 'version' and 'revision'")
    if not isinstance(r["version"], str) or not SEMVER.match(r["version"]):
        raise ReleaseError(f"version {r['version']!r} is not MAJOR.MINOR.PATCH")
    if type(r["revision"]) is not int or not 1 <= r["revision"] <= 65535:
        raise ReleaseError(f"revision {r['revision']!r} must be an integer from 1 to 65535")
    return r


def version_js(r):
    return ("// Generated from release.json by tools/release.py sync. Do not edit.\n"
            f"export const RELEASE = Object.freeze({{ version: \"{r['version']}\", revision: {r['revision']} }});\n")


def with_release(meta, r):
    """metadata.json content with the release's version and revision (every application entry)."""
    meta = json.loads(json.dumps(meta))
    meta["version"] = r["version"]
    for app in meta.get("application", []):
        app["revision"] = r["revision"]
    return meta


def _dump(obj):
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def expected_files(r):
    with open(METADATA, encoding="utf-8") as f:
        meta = json.load(f)
    with open(PACKAGE, encoding="utf-8") as f:
        pkg = json.load(f)
    pkg["version"] = r["version"]
    m = _dump(with_release(meta, r))
    return {METADATA: m, SITE_METADATA: m, PACKAGE: _dump(pkg), VERSION_JS: version_js(r)}


def check(r):
    bad = []
    for path, want in expected_files(r).items():
        try:
            with open(path, encoding="utf-8") as f:
                have = f.read()
        except OSError:
            have = None
        if have != want:
            bad.append(os.path.relpath(path, ROOT))
    return bad


def sync(r):
    for path, want in expected_files(r).items():
        with open(path, "w", encoding="utf-8") as f:
            f.write(want)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "show"
    try:
        r = load()
    except ReleaseError as e:
        sys.exit(f"release.json: {e}")
    if cmd == "sync":
        sync(r)
        print(f"version {r['version']}, revision {r['revision']} written to the metadata.json files, package.json, version.js")
    elif cmd == "check":
        bad = check(r)
        if bad:
            sys.exit("out of step with release.json: " + ", ".join(bad) + " (run: python3 tools/release.py sync)")
        print(f"version {r['version']} revision {r['revision']}: all copies in step")
    else:
        print(f"{r['version']} {r['revision']}")
