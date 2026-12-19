# Chaos Pixel Party (CPP)

Chaos Pixel Party – A decentralized, Bluetooth-based collaborative pixel canvas for ESP32-P4/C6 WHY2025 badges,
including firmware, documentation and a web-based flasher.

> **Experimental software.** This project has been developed with the assistance of AI tools. The software has not
> been comprehensively tested or independently audited. It is experimental software, and functionality,
> compatibility and reliability are not guaranteed.

CPP was called **Chaos Paint Canvas (CPC)** up to version 0.1.1. CPP 0.2.0 is the same app under its new name:
same Bluetooth protocol, same settings, same saved drawings. Installing CPP over CPC is an update, not a second
app (`UPDATE_GUIDE.md`).

![start screen](docs/screens/role.png) ![painter](docs/screens/painter.png)

*(Rendered on a PC by `make preview` from the badge's own drawing code.)*

## What it is

One app for every badge. At start you pick **Painter** or **Beacon**:

- A **beacon** advertises its zone (e.g. `D2`) over Bluetooth LE and is the authority for that zone's canvas.
- **Painters** nearby authenticate silently, download the canvas and draw. Every pixel is validated, numbered and
  acknowledged by the beacon and appears on every connected badge.

No server, no WiFi, no accounts: badges talk to each other directly.

## Status at a glance

**Version 0.2.2, revision 1: Bluetooth start fixed on the WHY2025 badge (error 262), on top of 0.2.1 (beacon
crash fixed, Bluetooth switch (B) everywhere). Built with ESP-IDF 6.0.2 and installed with the web flasher by the
owner; the Bluetooth fix was confirmed on a physical WHY2025 badge (2026-12-19).** Details in `PROJECT_STATUS.md`,
`docs/RELEASE_NOTES_0.2.2.md`, `docs/RELEASE_NOTES_0.2.1.md` and `HARDWARE_TEST_REPORT.md`.

| | |
| --- | --- |
| Automatically tested (desktop) | core (608 checks, also under ASan/UBSan), persistence under the badge's 16 KB stack (5,048), badge editor (69), Bluetooth state machine and switch (387), web flasher (over 7,800 checks against a simulated badge), AppFS images read back with the launcher project's own reader, flasher pages in headless Chromium (56) |
| Compiled | all badge sources against the real ESP-IDF 6.0.2 headers with a 2048-byte stack-frame limit (`make syntax`). Full ESP-IDF builds by the owner: 0.2.0 rev 3, 0.2.1 rev 4, **0.2.2 rev 1** (962,512 bytes, SHA-256 `ba46107f…bdfba`) |
| Tested on real hardware | CPC 0.1.0 installed and started on two badges; an earlier two-badge session where painter and beacon connected and exchanged drawings (owner's report); CPP 0.2.0 installed, beacon crashed with a saved zone (fixed in 0.2.1); 0.2.1 rev 4: Bluetooth failed with error 262; **0.2.2 rev 1: Bluetooth fix confirmed on the badge** (owner, 2026-12-19). See `HARDWARE_TEST_REPORT.md` |
| Not yet recorded | the full two-badge checklist for 0.2.2 (`docs/TEST_PLAN.md` section 9); reconnection; SD export |
| Experimental | everything Bluetooth between badges; the credential scheme (home tests only) |

## Supported hardware

- **WHY2025 badge** (ESP32-P4 application processor, ESP32-C6 radio, 720×720 display, keyboard)
- running the **Tanmatsu launcher** port from [sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu).
  A badge straight from the camp runs BadgeVMS and needs that launcher first; CPP's flasher detects this and
  refuses to write.

Other Tanmatsu devices are not supported by this release.

## Documentation

| Document | For |
| --- | --- |
| `docs/BUILD_RELEASE_AND_WEBFLASHER.md` | **start here for development:** versions and revisions, tools per platform, build, `make release`, web flasher, installation, safety rules, GitHub publication |
| `INSTALLATION.md` | building the firmware and installing CPP on a badge |
| `UPDATE_GUIDE.md` | updating from CPC 0.1.x or an earlier CPP, rollback |
| `USER_MANUAL.md` | using the app: roles, keys, Bluetooth screen, troubleshooting |
| `ARCHITECTURE.md`, `BLE_PROTOCOL.md`, `docs/BLE_GATT.md`, `docs/SECURITY.md` | how it works |
| `HARDWARE_TEST_REPORT.md`, `HARDWARE_COMPATIBILITY.md`, `docs/TEST_PLAN.md` | what is tested, the evidence, the checklist |
| `KNOWN_LIMITATIONS.md` | what does not work (yet) |
| `PROJECT_STATUS.md`, `CHANGELOG.md` | where the project stands |
| `docs/RELEASING.md`, `docs/APP_IDENTITY.md` | versions, releases, the app's permanent identity |
| `docs/REBRANDING_AUDIT.md` | what was renamed from CPC to CPP and what deliberately was not |
| `docs/TANMATSU_UPSTREAM_PLAN.md` | plan for adding CPP to the official Tanmatsu app repository |
| `docs/GITHUB_RELEASE_PLAN.md` | how this repository and its releases are published |
| `docs/DEVELOPMENT_HISTORY.md` | every version: what, why, files, tests, hardware tests, open points |
| `docs/BLUETOOTH_ARCHITECTURE.md` | Bluetooth layers, the switch, why switching is safe |
| `docs/RELEASE_NOTES_0.2.2.md` | 0.2.2: Bluetooth fix, build, install, rollback |
| `docs/RELEASE_NOTES_0.2.1.md` | 0.2.1: changes, build, install, rollback |

## Quick start

**Testing a published build** (once the repository is on GitHub with Pages enabled): open the project's GitHub
Pages address in Chrome or Edge, connect the badge with a USB-C data cable to its **side** port, and follow
`INSTALLATION.md` from step 3.

**Building it yourself** (Linux or macOS; on Windows inside WSL2), from the project root:

```sh
. ~/esp/esp-idf-v6.0.2/export.sh                 # ESP-IDF v6.0.2 with the WHY2025 patch (only for make release)
make test                                        # all desktop tests, no badge needed
make release                                     # build + checks -> cpc-installer/firmware/
python3 -m http.server -d cpc-installer 8000     # then open http://localhost:8000 in Chrome or Edge
```

Full procedure, per platform: `docs/BUILD_RELEASE_AND_WEBFLASHER.md`.

> **Never use `idf.py flash`** for CPP. Install only with the web flasher (AppFS). Never change the bootloader,
> partition table, launcher, NVS/WiFi settings, the ESP32-C6 firmware or `/int` user files, and never overwrite
> an earlier release.

## How the web flasher works (short)

The flasher is a static web page (`cpc-installer/`) that talks to the badge over Web Serial with esptool-js. It
writes **only** the CPP app and its entry in the launcher's app list, inside the AppFS partition
**0x420000–0xC1FFFF**, and only into free pages. The app list is written last, into the copy that is not in use,
so an interrupted install leaves the badge as it was. It never writes the bootloader, partition table, launcher,
NVS/WiFi settings, the ESP32-C6 radio firmware, user files or other apps. Every rule is enforced in
`cpc-installer/js/plan.js` and covered by the tests. Full explanation: `INSTALLATION.md`.

## Repository layout

```
release.json       the release version and revision (the only place)
cpc-core/          hardware-independent C core + tests
cpc-badge-app/     ESP-IDF app: main/, sdkconfigs/, metadata/, test/ (desktop tests of portable parts)
cpc-installer/     the web flasher: index.html, hwtest.html, js/, firmware/ (release files), test/
tools/             build, packaging, version, preview and check scripts
docs/              technical documents and audits
*.md (root)        user and project documentation; design documents from the CPC phase
```

Folder names still start with `cpc-`: they are referenced by the build, the tests and CI. Renaming them is planned
separately (`docs/REBRANDING_AUDIT.md`, category 4).

## Tests

```sh
make test               # everything below except syntax
make test-release       # release.json is the only version source; packaging; upstream metadata rules
make test-core          # core, also under ASan/UBSan
make test-badge         # badge text-editor limits and Bluetooth state machine, also under ASan/UBSan
make test-installer     # plan, interruptions, session flow with a simulated badge, checksum faults, read-only
                        # hardware test guard, serial diagnosis, drawing snapshots, binaries and versions
make test-appfs         # written AppFS images read back by the AppFS project's own reader
make test-pages         # flasher pages in headless Chromium (skipped with a note without playwright)
make preview            # renders the badge screens to tools/out/
make syntax             # badge sources compiled against the real ESP-IDF headers (downloads ~100 MB once)
```

`make test-installer` fetches the pinned WHY2025 BSP and launcher sources into `third_party/` the first time.

## Contributing and reporting problems

Open an issue with: badge (P4 chip revision if known), launcher version, CPP version (start screen), what you did,
what happened, and the serial log (`idf.py -p /dev/ttyUSB0 monitor` or any terminal at 115200 baud on the side
port). For a failed install also the flasher's log or downloaded JSON.

## Licence

MIT (`LICENSE`). Uses esptool-js (Apache-2.0, Espressif) in `cpc-installer/vendor/`, and an 8×16 bitmap font
(`cpc-badge-app/main/LICENSE.font`).
