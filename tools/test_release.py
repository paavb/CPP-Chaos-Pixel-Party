#!/usr/bin/env python3
"""Tests for release.json handling and release packaging. Run: python3 tools/test_release.py"""
import hashlib, json, os, re, shutil, struct, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import esp_image  # noqa: E402
import release  # noqa: E402

ROOT = release.ROOT
CURRENT = release.load()  # the release being prepared (CPP 0.2.1 revision 4 at the time of writing)


def make_image(size=300_000, seed=1, version=None):
    """A valid ESP32-P4 app image (same construction as cpc-installer/test/helpers.mjs)."""
    version = version or CURRENT["version"]
    seg = max(256, size - 24 - 8 - 1 - 32)
    while (24 + 8 + seg) % 16 != 15:
        seg -= 1
    d = bytearray(24 + 8 + seg + 1 + 32)
    d[0], d[1], d[2], d[3] = 0xE9, 1, 2, 0x4F
    struct.pack_into("<I", d, 4, 0x4FF00000)
    d[12], d[13], d[23] = 18, 0, 1
    struct.pack_into("<II", d, 24, 0x4FF00000, seg)
    x = seed
    for i in range(32, 32 + seg):
        x = (x * 1103515245 + 12345) & 0xFFFFFFFF
        d[i] = x >> 24
    struct.pack_into("<I", d, 32, 0xABCD5432)
    d[48:112] = bytes(64)
    d[48:48 + len(version)] = version.encode()
    d[80:91] = b"application"
    c = 0xEF
    for b in d[32:32 + seg]:
        c ^= b
    d[32 + seg] = c
    d[33 + seg:] = hashlib.sha256(bytes(d[:33 + seg])).digest()
    return bytes(d)


def run_package(*args, cwd=ROOT, env=None):
    return subprocess.run([sys.executable, os.path.join(cwd, "tools", "package_release.py"), *args],
                          capture_output=True, text=True, cwd=cwd, env=env)


class Packaging(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="cpc release ")  # a space on purpose
        self.out = os.path.join(self.tmp, "out")
        self.r = release.load()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def write(self, name, data):
        p = os.path.join(self.tmp, name)
        with open(p, "wb") as f:
            f.write(data)
        return p

    def test_versions_agree_everywhere(self):
        img = make_image(version=self.r["version"])
        res = run_package(self.write("app.bin", img), "--out", self.out, "--notes", "test")
        self.assertEqual(res.returncode, 0, res.stderr)
        with open(os.path.join(self.out, "manifest.json")) as f:
            man = json.load(f)
        with open(os.path.join(self.out, "metadata.json")) as f:
            meta = json.load(f)
        self.assertEqual((man["version"], man["revision"]), (CURRENT["version"], CURRENT["revision"]))
        self.assertEqual(meta["version"], man["version"])
        self.assertTrue(all(a["revision"] == man["revision"] for a in meta["application"]))
        self.assertEqual(man["file"], meta["application"][0]["executable"])
        with open(os.path.join(self.out, man["file"]), "rb") as f:
            packaged = f.read()
        self.assertEqual(packaged, img)
        self.assertEqual(man["size"], len(img))
        self.assertEqual(man["sha256"], hashlib.sha256(img).hexdigest())
        self.assertEqual(man["md5"], hashlib.md5(img).hexdigest())
        for n in ("icon16.png", "icon32.png", "icon64.png", "LICENSE"):
            self.assertTrue(os.path.isfile(os.path.join(self.out, n)), n)
        self.assertEqual(sorted(os.listdir(self.out)),
                         sorted(["cpc-why2025.bin", "manifest.json", "metadata.json", "icon16.png", "icon32.png",
                                 "icon64.png", "LICENSE"]))  # no temporary folder left behind

    def refused(self, data, expect):
        res = run_package(self.write("app.bin", data), "--out", self.out)
        self.assertNotEqual(res.returncode, 0)
        self.assertIn(expect, res.stderr)
        self.assertFalse(os.path.exists(self.out) and os.listdir(self.out), "nothing may be written")

    def test_refuses_other_version(self):
        self.refused(make_image(version="0.0.9"), f"release.json says '{CURRENT['version']}'")

    def test_refuses_damaged(self):
        img = bytearray(make_image(version=self.r["version"]))
        img[-1] ^= 1
        self.refused(bytes(img), "SHA-256 mismatch")

    def test_refuses_truncated(self):
        self.refused(make_image(version=self.r["version"])[:-40], "cut short")

    def test_refuses_too_big(self):
        self.refused(make_image(size=esp_image.MAX_APP_SIZE + 100, version=self.r["version"]), "at most")

    def test_refuses_wrong_chip(self):
        img = bytearray(make_image(version=self.r["version"]))
        img[12] = 13
        self.refused(bytes(img), "another chip")

    def test_missing_binary(self):
        res = run_package(os.path.join(self.tmp, "nope.bin"), "--out", self.out)
        self.assertNotEqual(res.returncode, 0)
        self.assertIn("Build it first", res.stderr)
        self.assertNotIn("Traceback", res.stderr)

    def test_without_git_repository(self):
        # a copy of the project without .git (as from a ZIP): no Git error output, empty commit
        proj = os.path.join(self.tmp, "proj copy")
        for rel_path in ("release.json", "LICENSE", "tools/package_release.py", "tools/release.py", "tools/esp_image.py",
                         "cpc-badge-app/metadata/metadata.json", "cpc-badge-app/metadata/icon16.png",
                         "cpc-badge-app/metadata/icon32.png", "cpc-badge-app/metadata/icon64.png",
                         "cpc-installer/package.json", "cpc-installer/js/version.js"):
            os.makedirs(os.path.dirname(os.path.join(proj, rel_path)), exist_ok=True)
            shutil.copy(os.path.join(ROOT, rel_path), os.path.join(proj, rel_path))
        env = dict(os.environ, GIT_CEILING_DIRECTORIES=self.tmp)  # do not find a repository further up
        res = run_package(self.write("app.bin", make_image(version=self.r["version"])), "--out", self.out, cwd=proj, env=env)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual(res.stderr, "")
        with open(os.path.join(self.out, "manifest.json")) as f:
            self.assertEqual(json.load(f)["commit"], "")

    def test_without_git_installed(self):
        env = dict(os.environ, PATH=os.path.join(self.tmp, "empty"))
        res = run_package(self.write("app.bin", make_image(version=self.r["version"])), "--out", self.out, env=env)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertEqual(res.stderr, "")


class UpstreamMetadata(unittest.TestCase):
    """Rules of the Tanmatsu app repository (Nicolai-Electronics/app-repository .validator/schema.json, 2e6fff1),
    copied here so the check runs offline. See docs/TANMATSU_UPSTREAM_PLAN.md."""
    TEXT = re.compile(r"^[A-Za-z0-9_\- .!@#$%^&*()/\\]+$")
    REQUIRED = ("name", "description", "categories", "version", "icon", "author", "license_type", "application")
    ALLOWED = REQUIRED + ("repository_url", "license_file")
    APP_KEYS = ("targets", "type", "revision", "bsp_version", "executable", "interpreter", "assets", "external_only",
                "external_preferred", "internal_only", "internal_preferred")

    def test_metadata_follows_upstream_schema(self):
        for rel in ("cpc-badge-app/metadata/metadata.json", "cpc-installer/firmware/metadata.json"):
            m = json.load(open(os.path.join(ROOT, rel)))
            self.assertTrue(set(self.REQUIRED) <= set(m) <= set(self.ALLOWED), rel)
            self.assertTrue(3 <= len(m["name"]) <= 128 and self.TEXT.match(m["name"]), rel + " name")
            self.assertTrue(len(m["description"]) <= 256 and self.TEXT.match(m["description"]), rel + " description")
            self.assertEqual(m["name"], "Chaos Pixel Party")
            for a in m["application"]:
                self.assertTrue(set(a) <= set(self.APP_KEYS) and "targets" in a and "type" in a, rel)
                self.assertIsInstance(a["revision"], int)


class ReleaseFile(unittest.TestCase):
    def load_text(self, text):
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
            f.write(text)
        try:
            return release.load(f.name)
        finally:
            os.unlink(f.name)

    def test_current(self):
        # pinned on purpose: changing the release is a deliberate edit of release.json AND of this line
        self.assertEqual(release.load(), {"version": "0.2.1", "revision": 4})

    def test_invalid(self):
        for text in ('{"version": "0.1", "revision": 1}', '{"version": "0.1.0", "revision": 0}',
                     '{"version": "0.1.0", "revision": 65536}', '{"version": "0.1.0", "revision": "1"}',
                     '{"version": "0.1.0", "revision": true}', '{"version": "0.1.0"}',
                     '{"version": "0.1.0", "revision": 1, "extra": 2}', '{"version": "01.1.0", "revision": 1}',
                     "not json", "[]"):
            with self.assertRaises(release.ReleaseError, msg=text):
                self.load_text(text)

    def test_copies_in_step_and_drift_detected(self):
        self.assertEqual(release.check(release.load()), [])
        self.assertNotEqual(release.check({"version": "9.9.9", "revision": 1}), [])
        self.assertNotEqual(release.check({"version": CURRENT["version"], "revision": CURRENT["revision"] + 1}), [])
        self.assertNotEqual(release.check({"version": "0.1.0", "revision": CURRENT["revision"]}), [])


if __name__ == "__main__":
    unittest.main(verbosity=1)
