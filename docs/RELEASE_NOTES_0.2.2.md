# Chaos Pixel Party 0.2.2 (revision 1) — release notes

> **Status: built by the owner (ESP-IDF 6.0.2, 2026-12-19), installed with the web flasher, Bluetooth fix
> confirmed on a physical WHY2025 badge.** Ready to tag `v0.2.2` and publish as a GitHub pre-release; mark it as a
> full release once `docs/TEST_PLAN.md` section 9 has passed on two badges.
>
> This project has been developed with the assistance of AI tools. The software has not been comprehensively
> tested or independently audited. It is experimental software, and functionality, compatibility and reliability
> are not guaranteed.

## What is new

- **Bluetooth starts on the WHY2025 badge.** In 0.2.1 every start failed with *radio power (ESP32-C6) failed
  (262)*. The badge has no software radio power switch; the app now accepts that (the radio is always powered and
  ESP-Hosted resets it itself), as the other WHY2025 apps do. Details: `docs/DEVELOPMENT_HISTORY.md`.

Everything else is as in 0.2.1 (beacon crash fix, Bluetooth switch B everywhere, clearer status); see
`docs/RELEASE_NOTES_0.2.1.md`. Settings, drawings, protocol and the app's identity in the launcher are unchanged.

## Build

Full procedure for Linux, macOS and Windows (WSL2): `docs/BUILD_RELEASE_AND_WEBFLASHER.md`. On the owner's machine
(Debian):

```sh
cd "<project folder>"
. ~/esp/esp-idf-v6.0.2/export.sh     # your patched ESP-IDF 6.0.2
make test
make release                         # -> cpc-installer/firmware/cpc-why2025.bin + manifest.json (0.2.2, revision 1)
```

Never use `idf.py flash` for CPP.

| File | Size | SHA-256 | MD5 |
| --- | --- | --- | --- |
| `cpc-why2025.bin` (0.2.2 rev 1) | 962,512 bytes | `ba46107fea331bf2dcdb6d9ff854511ce87524f38997fa8d9e557ba349bbdfba` | `4da4b46966780a0a23315cd22aff5cb5` |

Kept in `dist/cpp-0.2.2-rev1/` (with `manifest.json`, `metadata.json`, icons, `LICENSE`). The manifest's commit
`f13ca0f` is the commit the build started from; the Bluetooth fix was in the working tree and is committed with
this release.

## Install

Web flasher only (from the project root: `python3 -m http.server -d cpc-installer 8000`, on Windows
`py -m http.server -d cpc-installer 8000`; open <http://localhost:8000> in Chrome/Edge; side USB-C port): *Use the published
build* → *Install or update CPP*. Over 0.2.1 rev 4 the confirmation shows version 0.2.2, revision 1, with the note
that it is older than revision 4 (a downgrade): expected, because the revision restarts at 1 for 0.2.2. Only
regions inside AppFS are written.

## Hardware check

Serial monitor running, press **B**: the trace must go past `STARTING 1 radio power (ESP32-C6)` to
`ESP-Hosted start`, link, controller init/enable, host init, services, host start, sync, then
`cpc-ble: BLE ready, address …` and **Bluetooth: ON** on screen. Then `docs/TEST_PLAN.md` section 9.

## Hardware result

Owner, 2026-12-19, physical WHY2025 badge: the Bluetooth fix works (0.2.1 rev 4 stopped at *radio power (ESP32-C6)
failed (262)*). The two-badge checklist (`docs/TEST_PLAN.md` section 9) is still to be recorded in
`HARDWARE_TEST_REPORT.md`.

## Rollback

Settings and drawings stay in every case. The 0.2.1 rev 4 files are in `dist/cpp-0.2.1-rev4/`. Serve them from a
separate copy of the flasher, so that `cpc-installer/firmware/`, `release.json` and `dist/` stay as they are
(`docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 6, *Rollback*); the flasher shows it as an update from revision 1
to 4.
