# Chaos Pixel Party 0.2.1 (revision 4) — release notes

> **Status: TEST BUILD, not a release.** The source is ready and all automatic tests pass, but this version has
> not yet been built with ESP-IDF in the preparation workspace and has not run on a badge. It becomes a release
> only after the build and the hardware test in `docs/TEST_PLAN.md` section 9 have passed. Until then, do not
> publish it or tag it `v0.2.1`.
>
> This project has been developed with the assistance of AI tools. The software has not been comprehensively
> tested or independently audited. It is experimental software, and functionality, compatibility and reliability
> are not guaranteed.

## What is new

- **Beacon no longer crashes with a blue screen** when it starts with a zone that already has a saved drawing.
  Cause: a 20 KB copy on the 16 KB main-task stack while loading the saved drawing (`docs/DEVELOPMENT_HISTORY.md`).
- **Bluetooth on/off with B, everywhere**: on the start screen before choosing a role, in Painter and in Beacon.
  The F1 menu item switches too; F2 shows the details.
- **Clearer status**: the beacon shows Bluetooth and advertising separately; the painter says in plain words
  whether it is searching, found a beacon, is connecting, authorizing, connected or refused.
- Switching Bluetooth on again no longer restarts ESP-Hosted (which WiFi also uses).
- `make release` works in folders whose path contains spaces (it needs Ninja).

Unchanged: the Bluetooth protocol, saved settings and drawings, the app's identity in the launcher, the flasher's
write limits. Badges with 0.2.0 and 0.2.1 use the same protocol; mixed groups are expected to work, but only the
beacon restart and the switch were changed.

## Build (owner's machine, Debian)

```sh
cd "<project folder>"                # spaces in the path are fine
sudo apt-get install ninja-build     # once, if missing
. ~/esp/esp-idf-v6.0.2/export.sh     # your patched ESP-IDF 6.0.2 (the WHY2025 PSRAM patch)
make test                            # everything green
make syntax                          # badge sources against the real headers, stack limit included
make release                         # -> cpc-installer/firmware/cpc-why2025.bin + manifest.json
```

Record from `cpc-installer/firmware/manifest.json`: size, SHA-256, MD5 — in `HARDWARE_TEST_REPORT.md` and below.

| File | Size | SHA-256 | MD5 |
| --- | --- | --- | --- |
| `cpc-why2025.bin` (0.2.1 rev 4) | *to fill in* | *to fill in* | *to fill in* |

Never use `idf.py flash` for CPP: it writes a bootloader and partition table over the launcher's. The plain
`cpc-badge-app/build/` folder (from a bare `idf.py build`) is not a WHY2025 build; only `build/why2025/` is.

## Install (test build)

With the web flasher only (`python3 -m http.server -d cpc-installer 8000`, Chrome/Edge, side USB-C port):
*Use the published build* → *Install or update CPP*. The confirmation must show an **update** from revision 3 to
**4** and only regions inside AppFS (0x420000–0xC1FFFF). Then run `docs/TEST_PLAN.md` section 9 on both badges.

## Rollback

Settings and drawings stay in every case (NVS namespace `cpc`, `/int/cpc`, same format).

- **To CPP 0.2.0 (revision 3):** serve the flasher of the 0.2.0 folder
  (`Actual Working Application/Chaos Pixel Party 0.2.0`, its `cpc-installer/` holds your 0.2.0 build,
  SHA-256 `9a51cc88…463e`) and install: it is shown as a downgrade from 4 to 3. Note: 0.2.0 has the beacon
  crash.
- **To CPC 0.1.1:** as in `UPDATE_GUIDE.md` (the 0.1.1 archive and its flasher).
- Or *Remove CPP* and install the wanted version as a new install.

## Known limitations

See `KNOWN_LIMITATIONS.md`. Specific to 0.2.1: not yet on hardware; heap use over many Bluetooth on/off cycles
not yet measured; choosing a role switches Bluetooth on even if it was switched off on the start screen.
