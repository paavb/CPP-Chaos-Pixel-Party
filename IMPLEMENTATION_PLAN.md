# CPC Implementation Plan

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Guiding principle

Prove compatibility and build a safe two-badge prototype first. Develop the badge app, public website and installer as separate deliverables with shared documented data formats.

## Phase 0 — Repository and compatibility audit

Tasks:
- Inspect the full Tanmatsu repository and its submodules.
- Record ESP-IDF, toolchain and component versions.
- Identify the official standalone app structure, entry point, build process and packaging process.
- Inspect `badge-bsp` headers, implementation and example usage.
- Inspect ESP32-C6/ESP-Hosted configuration and P4 host interfaces.
- Search for BLE scanning, advertising, GATT, NimBLE/Bluedroid/HCI support and examples.
- Determine whether central and peripheral roles are exposed.
- Inspect USB descriptors and existing app transfer/install routes.
- Determine if the launcher supports SD app bundles or another non-firmware install path.
- Record display resolution and actual keyboard capabilities from source/hardware.

Deliverable: `HARDWARE_COMPATIBILITY.md` with source evidence.

Acceptance:
- A baseline example builds.
- App package/install procedure is documented.
- BLE status is explicitly classified: verified / partly verified / unavailable / unknown.
- USB/app installation capabilities are explicitly classified.
- No firmware or partitions changed.

## Phase 1 — BLE feasibility proof

Tasks:
- Build the smallest test app using verified repository conventions.
- Test scan and parse CPC advertisements.
- Test advertising from a badge.
- Test central-to-peripheral connection and GATT service discovery.
- Exchange a short test payload.
- Disconnect/reconnect.
- Test role switching in separate sessions.
- Test several nearby BLE advertisers and measure practical stability.
- Measure range in open space and with people/body obstruction.

Acceptance:
- Two unmodified WHY2025 badges exchange messages over BLE.
- No soldering, radio firmware replacement or system firmware modification.
- Both badges can take each role in separate tests, if the firmware supports it.
- If blocked, stop and document; do not replace firmware.

## Phase 2 — CPC core and data model

Tasks:
- Implement hardware-independent canvas model.
- Configurable dimensions and pixel resolution.
- 24-bit RGB colour values and palette operations.
- Physical square/zone model separate from pixel canvas.
- Drawing events with unique IDs, sequence numbers and validation.
- Serialization, snapshots and persistence.
- Idempotent event replay and duplicate rejection.
- Unit tests and desktop simulator.

Acceptance:
- Desktop tests cover drawing, palette, persistence and invalid input.
- Custom RGB colours survive save/load and event exchange.
- Duplicate event replay does not apply twice.
- Canvas and zone dimensions are configurable.

## Phase 3 — Single-badge drawing app

Tasks:
- Build a standalone Tanmatsu app using verified packaging conventions.
- Use `badge-bsp` for display, keyboard and storage where supported.
- Render a canvas-first interface.
- Target 85–90% canvas area.
- Add compact full-width rainbow strip with 26–32 square swatches.
- Add selected-colour indicator and custom HEX input.
- Add recent custom colours if storage/UI allow.
- Add cursor, draw, erase and minimal secondary menu.
- Show zone, beacon and authorization status.
- Save artwork locally.

Acceptance:
- Launches through existing launcher.
- Canvas dominates screen.
- User can draw and choose standard/custom colours.
- App can exit without affecting base system.

## Phase 4 — Automatic BLE discovery and two-badge drawing

Tasks:
- Define advertisement format with CPC service marker, venue ID, beacon ID, zone ID and protocol version.
- Do not advertise secrets.
- Implement automatic scanning while CPC is active.
- Implement auto-connect, manual selection and preferred beacon modes.
- Add background challenge-response authentication.
- Implement beacon/peripheral and painter/central roles.
- Add square metadata and snapshot exchange.
- Add drawing events and acknowledgements.
- Add reconnect, duplicate suppression and short interruption handling.
- Add RSSI smoothing, hysteresis, dwell time and stable handover.
- Add optional nickname; empty nickname means anonymous.

Acceptance:
- No system Bluetooth settings or manual OS pairing required during normal CPC use.
- Badge recognizes and displays zones such as D2, B3 and C1.
- Trusted eligible beacon can be connected/authenticated automatically.
- User can manually choose a beacon.
- Unauthorized badge cannot write.
- Temporary disconnect does not lose accepted art.
- No rapid switching between nearby beacons in test scenarios.

## Phase 5 — Multi-zone venue model

Tasks:
- Venue IDs and configuration versions.
- Floors/levels, boundaries, map asset references and grid transforms.
- Stable square IDs.
- Beacon-to-square assignments.
- Separate physical grid geometry from digital pixel resolution.
- Define explicit migration/version behaviour.
- Prepare map import support for PDF, SVG, raster images and GeoJSON.

Acceptance:
- Venue can be configured without code changes.
- Grid overlay aligns with original map.
- Changing map/grid cannot silently move or delete artwork.
- Beacon reassignment preserves artwork history.

## Phase 6 — Public web interface

Build an independent web application with mock data first.

Page layout, in order:

1. Real venue map:
   - Original source map shown unedited.
   - Transparent grid overlay with row/column or stable zone IDs.
   - Beacon markers and status.
   - Zoom/pan and selectable zones.
   - Map image/vector and overlay are separate layers.

2. Whole-area current artwork:
   - Combined artwork across all zones for selected floor/venue.
   - Clear pixel-art rendering without smoothing.
   - Zoom and fit-to-area controls.

3. Read-only drawing viewer:
   - Interactive spectator canvas.
   - Pan, zoom, inspect zone and view metadata.
   - No drawing, editing, upload or mutation controls.

Additional:
- Venue/floor selector.
- Recent activity and last-update time.
- Beacon status where known.
- Responsive layout.
- Playful, colourful adventure-map-inspired surrounding UI; do not alter/cartoonize the real map.

Acceptance:
- Mock mode works without badge or backend.
- Data contract is documented and versioned.
- Grid alignment remains correct while zooming.
- Combined artwork matches zone data.
- Browser is strictly read-only.

## Phase 7 — Sync/relay for live web updates

Tasks:
- Define event/snapshot relay API.
- Relay receives replicated accepted events from trusted badge/beacon network.
- Relay publishes read-only updates to browsers (e.g. WebSocket/SSE, chosen after architecture review).
- Preserve event IDs, venue/config version and zone IDs.
- Relay is not the authority for physical proximity or authorization.
- Add reconnect and snapshot resync.

Acceptance:
- Public page updates from relay events.
- Missed events can be recovered from snapshot/event history.
- Browser cannot submit drawing writes.
- Local badge-to-badge prototype still works without internet.

## Phase 8 — Independent CPC web installer and app updater

This is a required product workstream, separate from the spectator website.

Tasks:
- Inspect exact Tanmatsu app packaging and launcher install mechanisms.
- Choose safest app-level installation route: SD bundle, supported USB transfer, launcher API or verified alternative.
- Create independent installer website and release hosting.
- Publish versioned CPC app packages with checksums and compatibility metadata.
- Add download/install/update instructions.
- If technically possible, build browser-guided app transfer over a verified USB interface.
- Add progress, validation, clear errors and recovery guidance.
- Test on an unmodified WHY2025 badge.

Acceptance:
- User can install/update CPC without replacing base system firmware.
- Original launcher and ESP-Hosted/C6 radio firmware remain intact.
- Installation instructions are tested and reproducible.
- Browser install is only enabled for verified browsers/OS combinations.

## Phase 9 — Optional advanced firmware flasher

This is not the normal CPC app installer.

Tasks, only after explicit approval:
- Determine exact chip(s) and USB transport exposed by the badge.
- Verify build output, binary composition, flash offsets, partition table and target hardware revision.
- Define exactly which partitions may be written.
- Design non-destructive update and rollback/recovery path.
- Require explicit user confirmation before any system firmware write.
- No full erase by default.
- Add compatibility checks and image checksums.
- Test recovery on a spare/test badge before release.

Acceptance:
- No unrelated partitions are touched.
- Recovery process is demonstrated.
- User can clearly distinguish app install from system firmware update.
- If safe selective flashing cannot be proven, do not ship the firmware flasher.

## Phase 10 — Event stress and field testing

Tasks:
- Test crowded 2.4GHz environment with many phones/BLE advertisers and Wi-Fi.
- Test human-body obstruction and varied badge placement.
- Test scan/connection latency and reconnect behaviour.
- Test one active painter per beacon initially.
- Test queued/retried events and long-running drawing.
- Test multiple nearby beacons and handover stability.
- Record packet loss, disconnects, accepted/rejected writes and user-visible failures.

Acceptance:
- No accepted artwork is lost after temporary disconnect.
- Duplicate writes are idempotent.
- Beacon selection does not oscillate rapidly.
- Performance limits and tested conditions are documented.
- Do not claim a maximum number of users without measurement.

## Later extensions

- Venue map editor and import workflow.
- Multi-floor support.
- More concurrent painters / scheduling.
- Peer-to-peer replication and store-and-forward.
- Optional LoRa or other long-range transport after a separate decision.
- Optional link/integration from Sebastius's site.
