# Releasing CPC

> **Full procedure:** `docs/BUILD_RELEASE_AND_WEBFLASHER.md` (versions and revisions, build per platform, web
> flasher, installation, GitHub). This document keeps the release rules and their history.

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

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

**From CPP 0.2.2 on (owner's decision, 2026-12-19): the revision restarts at 1 for every new version.** Within one
version, every further build that is published or installed on a badge gets revision + 1; a revision is never
reused within its version and never goes down within it. Versions are ordered by version first, then revision.

| version | revision |
| --- | --- |
| 0.2.1 | 4 (last) |
| 0.2.2 | 1 |
| 0.2.2 rebuild | 2 |
| 0.2.3 | 1 |

Consequences: the installer shows 0.2.1 rev 4 → 0.2.2 rev 1 as a downgrade of the revision (expected). The
launcher compares revisions when it updates apps from an app repository: check its handling before CPP is offered
through one (`docs/TANMATSU_UPSTREAM_PLAN.md`).

*Up to 0.2.1 the rule was:* every published or installed build got revision + 1 across versions (CPC 0.1.0 rev 1,
CPC 0.1.1 rev 2, CPP 0.2.0 rev 3, CPP 0.2.1 rev 4).

## Making a release

0. Keep the current build: copy `cpc-installer/firmware/` to `dist/cpp-<version>-rev<revision>/` if it is not
   there yet. Existing `dist/` folders are never changed or deleted.
1. Set `version` and `revision` in `release.json`; run `python3 tools/release.py sync`; update the pinned versions
   in `tools/test_release.py` and `cpc-installer/test/release.test.mjs`.
2. `make test` (all green).
3. `make release` (needs ESP-IDF v6.0.2, see README): builds, checks the image (size below 50 × 64 KB, structure,
   checksum, built-in SHA-256, version) and writes `cpc-installer/firmware/`.
4. Note the SHA-256 and size from `cpc-installer/firmware/manifest.json` in `CHANGELOG.md`.
5. Install with the web flasher only (never `idf.py flash`); hardware test (`docs/TEST_PLAN.md`) before
   announcing it.
6. Keep the tested build in `dist/cpp-<version>-rev<revision>/`.

`package_release.py` writes into a temporary folder and moves the files in only when every check passed, the
manifest last; without a Git repository the commit field is empty and no Git error is shown.

## CPP releases on GitHub (from 0.2.0)

| Item | Rule |
| --- | --- |
| Tags | CPP: `v<version>` (first: `v0.2.0`). Historical CPC: `cpc-v0.1.1` on the imported baseline (CPC 0.1.0 had no Git history in this repository). Tags are annotated and never moved or deleted. |
| Release assets | `cpp-<version>-why2025.bin` (copy of `cpc-installer/firmware/cpc-why2025.bin`), `manifest.json`, `metadata.json`, `cpp-<version>-sdcard.zip` (from the flasher's *Download ZIP*), `SHA256SUMS` |
| Checksums | `sha256sum` over every asset into `SHA256SUMS`; the binary's SHA-256 must equal `manifest.json` |
| Release notes | the `CHANGELOG.md` entry, the test status from `HARDWARE_TEST_REPORT.md`, `KNOWN_LIMITATIONS.md`, links to `INSTALLATION.md` and `UPDATE_GUIDE.md` (incl. rollback) |
| Pre-release | mark a release as *pre-release* on GitHub until the hardware checklist in `HARDWARE_TEST_REPORT.md` has passed |
| Never | overwrite or re-upload assets of a published release; fix with a new revision |

A rebuild of 0.2.0 after a fix is a new release (`0.2.1`, revision 4), not a replaced 0.2.0. Likewise 0.2.2
revision 1 is a new release after 0.2.1 revision 4.
