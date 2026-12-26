# Hardware and test report

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

This report separates five kinds of evidence. Only "tested on real hardware" says anything about a badge, and only
for what is listed there. The detailed evidence log from the CPC phase stays in `HARDWARE_COMPATIBILITY.md`.

Status for **CPP 0.3.0, revision 1** (prepared 2026-12-19): desktop tests green (incl. a simulated two-painter BLE
exchange of beacon positions), `make syntax` 14/14, not yet built with ESP-IDF, **not yet tested on hardware**
(checklist: `docs/TEST_PLAN.md` section 10). The sections below are
kept as they were written, with later builds and hardware observations added.

## CPP 0.2.2, revision 1 — summary

| Kind | Status |
| --- | --- |
| Host tests (`make test`) | release copies in step (`tools/release.py check`: 0.2.2 / 1); the suite was run on this tree before `make release` (its outputs predate the build); counts not recorded here |
| ESP-IDF build | **done** by the owner, Debian, ESP-IDF 6.0.2 (patched), 2026-12-19 |
| Installer | installed with the web flasher (AppFS only) |
| Hardware test | **Bluetooth fix confirmed on a physical WHY2025 badge** (owner, 2026-12-19); `docs/TEST_PLAN.md` section 9 on two badges: to be recorded |

| Build | SHA-256 | MD5 | Size | Built by / where |
| --- | --- | --- | --- | --- |
| CPP 0.2.2 rev 1 | `ba46107fea331bf2dcdb6d9ff854511ce87524f38997fa8d9e557ba349bbdfba` | `4da4b46966780a0a23315cd22aff5cb5` | 962,512 bytes | owner, Debian, ESP-IDF 6.0.2 (patched), 2026-12-19; kept in `dist/cpp-0.2.2-rev1/` |
| CPP 0.2.1 rev 4 | `34768a1fec8052ac413f51b9dcf070aed62b1f06340619cfab1cc56f986334d4` | `299493e855758211372344c9334b347c` | 962,496 bytes | owner, 2026-12-19; kept in `dist/cpp-0.2.1-rev4/` |

## CPP 0.2.1, revision 4 — summary

| Kind | Status |
| --- | --- |
| Host tests (`make test`) | green: release 13; core 608 (+ ASan/UBSan); persistence under a 16 KB stack 5,048 (new); editor 69; Bluetooth state 387 (was 193); installer 7,850; AppFS reference reader; flasher pages 56; previews |
| Regression proof | the 0.2.0 `cpc_authority_load()` fails the new compiler guard (20,528-byte frame) and crashes the 16 KB stack test |
| Compiler check (`make syntax`) | 13/13 badge and core sources compile against the real ESP-IDF 6.0.2, NimBLE, ESP-Hosted and BSP headers, with the 2048-byte stack limit |
| ESP-IDF build | **not done yet** (to be run on the owner's machine: `docs/RELEASE_NOTES_0.2.1.md`) |
| Installer tests | green (unchanged write limits: AppFS 0x420000–0xC1FFFF, free pages, app list last) |
| Hardware tests | **none yet**: checklist in `docs/TEST_PLAN.md` section 9 |

| Build | SHA-256 | Size | Built by / where |
| --- | --- | --- | --- |
| CPP 0.2.1 rev 4 | *to be filled in by `make release`* | | |

## CPP 0.2.0, revision 3 (as prepared, with later additions)

## 1. Automatically tested (desktop, `make test`)

Run on 2026-12-18 on the prepared CPP 0.2.0 tree; the same suite also ran on the unchanged CPC 0.1.1 baseline
before any change. Both green.

| Suite | Result (CPP 0.2.0) |
| --- | --- |
| Release version source and packaging (`tools/test_release.py`, incl. upstream metadata rules) | 13 tests OK |
| Core (`cpc-core`), also under AddressSanitizer/UBSan | 608 checks, 0 failed (both builds) |
| Badge text editor, also under ASan/UBSan | 69 checks, 0 failed |
| Bluetooth state machine, also under ASan/UBSan | 193 checks, 0 failed |
| Flasher plan (incl. 6 new checks for the CPC→CPP update path) | 67 checks passed |
| Interruptions and reads | 486 passed |
| Module imports | 10 passed |
| Session flow against a simulated badge | 5,541 passed |
| `flashMd5sum` failure modes | 1,329 passed |
| Serial diagnosis | 60 passed |
| Drawing snapshots | 18 passed |
| Checksum timeouts | 48 passed |
| Read-only hardware test guard | 112 passed |
| Release and binary checks | 179 passed |
| AppFS images read back with the launcher project's own reader | valid, data identical (also fragmented) |
| Flasher pages in headless Chromium | 56 passed |
| Screen previews (`make preview`) | rendered; start screen checked by eye: title and version fit |

These tests run the real installer code against a simulated 16 MB badge flash built from the real WHY2025
partition table and an empty AppFS image. They prove the logic, not the behaviour of a real serial link or radio.

The CPP metadata was also validated against the JSON schema of the Tanmatsu app repository
(`Nicolai-Electronics/app-repository`, commit `2e6fff1`): valid. The CPC 0.1.1 description would have failed it.

## 2. Successfully compiled

| What | Status |
| --- | --- |
| Core and badge parts that run on a PC | compiled with gcc `-Werror` (part of `make test`) |
| Badge sources against the real ESP-IDF v6.0.2 / NimBLE / ESP-Hosted / BSP headers (`make syntax`) | **not run for 0.2.0**: the ESP-IDF download broke off twice where this release was prepared. 0.2.0 changes only string literals in the firmware, so the result of CPC 0.1.1 (all 13 sources compile) is expected to hold; **run it locally** |
| Full ESP-IDF build of CPP 0.2.0 (`make release`) | **not done yet**. Run locally or let GitHub Actions do it after the push; record SHA-256 and size below |

| Build | SHA-256 | Size | Built by / where |
| --- | --- | --- | --- |
| CPP 0.2.0 rev 3 | `9a51cc8812faf93b13a056593f297100d483be09fcdb1de7542f0c46a866463e` (MD5 `bf89f6c490acfa871cc9dc881572f2a1`) | 959,760 bytes | owner, Debian, ESP-IDF 6.0.2 (patched), 2026-12-18 |

## 3. Tested on real hardware

All by the owner, with two WHY2025 badges.

| Date | Version | What | Result |
| --- | --- | --- | --- |
| 2026-12-15 | — | read-only flash checksum test (`hwtest.html`) | partition table, AppFS metadata, ota_0, ota_1 and 1 MB AppFS checksums matched; one bootloader-start checksum timed out at esptool's 3 s minimum (since raised to 8 s; re-test pending) |
| 2026-12-15 | CPC 0.1.0 | ESP-IDF build, install with the web flasher into AppFS, start | built, installed, started on two badges |
| 2026-12-15 | CPC 0.1.0 | Bluetooth | painter badge reached *scanning* (the BLE stack came up); beacon badge showed a blue screen; no link between the badges. This led to the 0.1.1 diagnostics |
| not recorded | not recorded | two badges working together | **owner's report:** Painter and Beacon found each other, connected and exchanged drawings almost immediately. Version, date and circumstances were not written down |
| 2026-12-19 | CPP 0.2.1 rev 4 | press B (Bluetooth on) | **Bluetooth error**: `radio power (ESP32-C6) failed (262)` (owner's serial log). Fixed in 0.2.2 |
| 2026-12-19 | CPP 0.2.2 rev 1 | install with the web flasher, Bluetooth on | **Bluetooth fix works** (owner's report) |
| 2026-12-18 | CPP 0.2.0 | choose Beacon | **blue screen almost at once** (owner's report). Cause found in the source and fixed in 0.2.1: stack overflow in `cpc_authority_load()` when a saved zone exists (`docs/DEVELOPMENT_HISTORY.md`). No serial log of this crash yet |

**What this does and does not show.** A successful session between two badges shows that the core path (beacon
advertising, painter discovery, authentication, drawing synchronisation) can work on real hardware for that
build. It does **not** validate: Bluetooth OFF/ON, reconnection after range loss or restart, more than two badges,
several beacons, interference, long sessions, the SD export, or CPP 0.2.0 itself.

## 4. Not yet tested

On hardware, for CPP 0.2.0:

- [ ] CPP starts; start screen shows `CPP 0.2.0 (revision 3)`
- [ ] update over an installed CPC 0.1.x: one app entry, title Chaos Pixel Party, settings kept
- [ ] other apps still start; WiFi settings still there; user files in `/int` still there
- [ ] beacon reaches ACTIVE
- [ ] painter reaches *ready*
- [ ] BLE scanning shows the beacon (F2)
- [ ] connect and disconnect (walk away, come back)
- [ ] shared drawing visible on both badges
- [ ] Bluetooth OFF, then ON
- [ ] reconnection after a restart of the beacon
- [ ] error diagnosis: wrong passphrase gives *not authorized*; other venue ID gives *beacon of another venue*
- [ ] SD export and opening the file in *Current Drawing Status*
- [ ] mixed group: one CPC 0.1.1 and one CPP 0.2.0 badge

Use `docs/TEST_PLAN.md` as the step-by-step checklist. **Flashing a badge needs the owner's go-ahead.**

## 5. Experimental

Everything Bluetooth between badges, Bluetooth OFF/ON through ESP-Hosted, the credential scheme (home tests,
`docs/SECURITY.md`), the SD export, the SD-card install path.
