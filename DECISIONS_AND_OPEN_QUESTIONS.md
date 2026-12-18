# CPC Decisions and Open Questions

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Settled product decisions

- Target is the WHY2025 badge hardware, not a standalone Tanmatsu device.
- Tanmatsu is the software/firmware environment.
- Use integrated BLE; no soldering or extra hardware.
- No LoRa in the initial version.
- Preserve launcher and existing radio firmware.
- CPC badge UI is canvas-first, approximately 85–90% canvas.
- Bottom palette is a full-width rainbow strip of small equal square swatches.
- Support custom HEX `#RRGGBB` colours and 24-bit RGB.
- Beacon discovery should happen automatically while CPC is active.
- Users should not need to use system Bluetooth settings or manual OS pairing during normal operation.
- Support automatic, manual and preferred beacon selection.
- Public website is read-only.
- Website order: real unedited venue map + indexed transparent grid; whole-area current artwork; read-only drawing viewer.
- Map, grid and artwork are separate layers/data.
- Independent CPC web installer is required.
- App installation and full system firmware flashing are distinct operations.
- A full firmware flasher is optional and must be proven safe; app installer is the priority.
- Sebastius may link to the CPC installer later, but CPC must be independent.

## Technical questions to investigate

1. Does the exact current WHY2025 ESP-Hosted/C6 firmware expose BLE to P4 apps?
2. Which BLE host/controller stack and APIs are available?
3. Can the P4 app scan, advertise and use GATT central/peripheral roles?
4. What is the actual Tanmatsu app packaging/install process?
5. Can app bundles be installed through SD card, launcher import or USB without flashing system firmware?
6. What USB interfaces does the badge expose, and can a browser access them?
7. Can a browser installer perform safe app-level transfer, or should it download a package and guide manual installation?
8. What display and keyboard APIs are supported by the current `badge-bsp`?
9. What event replication model is appropriate beyond one beacon-owned zone?
10. What public relay is needed for live website updates, and how can the badge prototype remain offline-capable?

## Explicitly not decided yet

- Exact BLE service/characteristic UUIDs.
- Exact RSSI thresholds.
- Maximum simultaneous painters per beacon.
- Exact canvas dimensions and pixel density.
- Final web framework and hosting provider.
- Exact app bundle format and browser installer transport.
- Whether any full firmware flasher can be made safe.
