# Chaos Pixel Party (CPP)

A decentralized collaborative location-based pixelflut application for ESP32-P4/C6 WHY2025 badges.

## About

The application facilitates the establishment of a decentralized network between devices using Bluetooth Low Energy (BLE).

Users can assign a stationary beacon to each cell in a virtual grid that divides a physical space into square cells. Participants move to a cell and connect their client device to the corresponding beacon. A device operating in the painter role can then draw in the designated area of a shared pixelflut canvas.

> ⚠️ **Warning:** Install only via the webflasher. Never use `idf.py flash`.

## Build

Requirements: ESP-IDF v6.0.2 with the WHY2025 patch, Ninja, Python 3, Node.js 18 or newer, make. The build scripts need Bash. On Windows, use WSL2.

Run from the project root:

```sh
. ~/esp/esp-idf-v6.0.2/export.sh
make test
make release
```

The firmware is written to `cpc-installer/firmware/`.

## Webflasher

Start a local web server from the project root:

```sh
python3 -m http.server -d cpc-installer 8000
```

Open http://localhost:8000 in Chrome or Edge. Connect the badge with a USB-C data cable to the port on the side of the badge.

1. Click *Use the published build*.
2. Click *Choose serial port* and select the badge.
3. Click *Install or update CPP* and confirm.

The badge must already have the [Tanmatsu launcher](https://docs.tanmatsu.cloud/) installed. The webflasher only writes to the AppFS partition and does not change the bootloader, partition table, launcher or radio firmware.

More details: `docs/BUILD_RELEASE_AND_WEBFLASHER.md`.
