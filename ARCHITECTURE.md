# CPC Architecture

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
