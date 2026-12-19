# CPC Architecture

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Logical components

- `cpc-core`: canvas, RGB palette, zones, events, validation, persistence.
- `cpc-badge-app`: Tanmatsu app, UI and hardware integration through verified `badge-bsp` APIs.
- `cpc-ble`: BLE discovery, connection, GATT protocol and authentication; independent of UI.
- `cpc-venue`: venue configuration, floors, map assets, transforms and grid IDs.
- `cpc-web`: public map/artwork/viewer frontend.
- `cpc-relay` (later): optional event/snapshot distribution for public live view.
- `cpc-installer`: independent web app for CPC app download/install/update.
- `cpc-firmware-flasher` (optional advanced): isolated tool for system firmware operations only if proven safe.

## Data flow

Painter badge -> BLE -> beacon badge (authoritative for its zone) -> accepted event log.
Later, an optional relay receives replicated accepted events -> read-only website.

The web browser never writes to the beacon and never authorizes painting.

## Authority

Initial prototype: beacon is authoritative for writes to its assigned square. This is distributed per-zone authority, not a fully peer-to-peer consensus system.

Do not claim fully decentralized global consistency until replication and conflict semantics are designed and tested.

## Event model

Each accepted drawing event should contain:
- protocol version
- venue ID and venue config version
- square/zone ID
- event ID (unique)
- device identity reference
- per-authority sequence number
- pixel coordinate(s)
- RGB colour
- operation type
- authentication/integrity metadata as designed

Do not use wall-clock time as the sole ordering mechanism.

## Map and art separation

The venue map is an immutable source asset reference. The grid overlay is a separate transform/layer. The digital pixel artwork is another independent layer/model. The site composes them visually but does not merge them into the source map.

## As implemented in CPP 0.2.0

| Component | Folder | Notes |
| --- | --- | --- |
| Core: canvas, palette, events, authority, authentication, discovery | `cpc-core/` | plain C99, no hardware dependencies, desktop tests |
| Badge app (Painter and Beacon in one binary) | `cpc-badge-app/` | ESP-IDF v6.0.2, `badge-bsp` (WHY2025), NimBLE host on the ESP32-P4, BLE controller on the ESP32-C6 through ESP-Hosted (SDIO, VHCI) |
| BLE | `cpc-badge-app/main/ble_*.c`, `btstate.c` | radio start in its own task with checked steps; state machine tested on the desktop |
| Storage | `cpc-badge-app/main/store.c` | settings in NVS namespace `cpc`; snapshots and log in `/int/cpc/`; export to `/sd/cpc/` |
| UI | `view.c`, `gfx*.c`, `edit.c` | 720×720 RGB565; screens can be rendered on a PC (`make preview`) |
| Web flasher | `cpc-installer/` | static site, Web Serial + esptool-js; writes only AppFS (0x420000–0xC1FFFF) |
| Release tooling | `tools/`, `release.json` | one version source; image and manifest checks |

Not implemented yet: `cpc-venue`, `cpc-web`, `cpc-relay`, a separate firmware flasher. CPC Map and CPP Android are
separate projects.
