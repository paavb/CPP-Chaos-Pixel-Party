# Releasing CPC

## One version source

`release.json` in the project root:

```json
{ "version": "0.1.0", "revision": 1 }
```

- **version**: semantic version `MAJOR.MINOR.PATCH`, what people see.
- **revision**: the integer the launcher and AppFS store with the app (1–65535). Separate from the version.

Read by:

| Consumer | How |
| --- | --- |
| ESP-IDF build (`PROJECT_VER`, ends up in the image's `esp_app_desc_t`) | `cpc-badge-app/CMakeLists.txt` reads `release.json` |
| Badge app (start screen, `CPC_REVISION`) | build-wide definition from the same CMake file |
| Build check | `tools/build_badge.sh` compares the image's version with `release.json` |
| Packaging (`manifest.json`, `metadata.json`) | `tools/package_release.py` via `tools/release.py` |
| Installer (`js/version.js`), `cpc-installer/package.json`, both `metadata.json` | generated: `python3 tools/release.py sync` |

`python3 tools/release.py check` (part of `make test`) fails when any copy differs; generated files are never
edited by hand. The installer refuses a published build whose manifest, or whose built-in version, does not match
its own release, and an own build of another version.

## Revision rule

**Every build that is published or installed on a badge gets revision + 1**, whatever changed in the version (also
a rebuild of the same version). The revision never goes down and is never reused. Reason: the launcher compares
revisions when it updates apps from a repository, and the installer warns about reinstalls (same revision) and
downgrades (lower revision). 0.1.0 is revision 1; the next published build is revision 2.

## Making a release

1. Set `version` and `revision` in `release.json`; run `python3 tools/release.py sync`.
2. `make test` (all green).
3. `make release` (needs ESP-IDF v6.0.2, see README): builds, checks the image (size below 50 × 64 KB, structure,
   checksum, built-in SHA-256, version) and writes `cpc-installer/firmware/`.
4. Note the SHA-256 and size from `cpc-installer/firmware/manifest.json` in `CHANGELOG.md`.
5. Hardware test (`docs/TEST_PLAN.md`) before announcing it.

`package_release.py` writes into a temporary folder and moves the files in only when every check passed, the
manifest last; without a Git repository the commit field is empty and no Git error is shown.
