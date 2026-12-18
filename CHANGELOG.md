# Changelog

## 0.1.1 (revision 2) — in preparation, 2026-12-15

Bluetooth and beacon diagnostics, after the first two-badge test with 0.1.0 (a blue screen on the beacon badge,
"scanning / not authorized" on the painter badge). **Not yet built with ESP-IDF here and not yet run on hardware.**

- Radio start in its own task with named steps (radio power, ESP-Hosted, link, C6 BLE controller init/enable,
  NimBLE init, services, host start, sync); every step's result is checked (also `esp_hosted_connect_to_slave`,
  which 0.1.0 ignored), the controller init is retried while ESP-Hosted reports the link not yet up, the host must
  sync within 10 s. The UI never waits on the radio (0.1.0 started it in the UI task: a hanging step froze the
  screen). A trace in `/int/cpc/bt_trace.txt` shows after a crash or hang where the previous start stopped.
- Bluetooth screen with a real ON / OFF: off stops the NimBLE host and disables/deinitialises the C6's BLE
  controller; OFF is only shown when every step confirmed. Retry after a failure.
- Beacon Status screen: STARTING / ACTIVE / FAILED; ACTIVE only after NimBLE reports advertising (checked every
  0.5 s, never because a key was pressed); advertising restarted if it stops; beacon ID, host badge and BLE
  address, zone as location, no invented position, connected painters with RSSI measured on the link, last check.
- Painter diagnosis with separate states (Bluetooth unavailable / off / starting, scanner unavailable, not
  authorized by a beacon, no beacon, beacon of another venue, beacon detected with the reason it is not connected,
  connecting, authorizing, ready). 0.1.0 showed "not authorized" whenever no beacon was connected, and "go near a
  beacon" for every case.
- Beacon menu: export the last saved drawing to the SD card (`/sd/cpc/*.cpcz`, CRC-checked, card never formatted).
- Installer: *Hardware Test (read-only)* link at the top (new tab); *Current Drawing Status*, a read-only viewer
  for exported drawings; serial-port diagnosis that tells permission problems from a port in use, no port chosen,
  no Web Serial, a blocked page, a lost connection and a badge that does not answer, with the Debian commands shown
  as text (0.1.0 called a refused `open()` "connection lost").
- Tests: Bluetooth state machine (193, every step failing, teardown failures, sync timeout, beacon and painter
  states), serial diagnosis (60), drawing snapshots against cpc-core's own writer (18), pages in Chromium (56),
  storage paths of the badge app.

## 0.1.0 (revision 1) — first official release, 2026-12-15 (prepared)

First release for the WHY2025 badge with the Tanmatsu launcher, installed with the local USB web installer into
AppFS only.

- Badge app: Painter and Beacon roles in one binary, BLE discovery with RSSI smoothing, dwell and hysteresis,
  challenge-response authentication, signed drawing events, beacon-side validation and sequence numbers,
  duplicate suppression, snapshot resync, log + snapshot persistence; canvas-first UI with a 30-slot palette,
  custom `#RRGGBB` colours, recent colours, pen mode, menu, per-field input limits with feedback.
- Installer: install, update, check, remove, SD-card ZIP; writes only the CPC app and its app-list entry in AppFS.
  Partition table MD5 and structure check, exact WHY2025 AppFS layout, verified flash reads, refusal of damaged
  app lists, update without touching the installed copy, atomic app-list commit, plan validation, confirmation
  screen, read-back verification, closing-tab warning, plain-language errors with recovery steps.
- Flash checksums (`flashMd5sum`): esptool's flasher stub required (ROM mode refused), answers must be 32 hex
  characters, own timeout, every failure a coded error before writing; tests inject 14 failure modes at every
  call site. Read-only hardware test page `hwtest.html` with a guard that blocks every flash write and erase,
  linked from the installer page. Checksum requests wait at least 8 s (esptool-js: 3 s), and a 250 ms pause
  follows each flash read, after a 3011 ms checksum timeout seen on a badge.
- Releases: `release.json` as the only version source; image validation (header, chip, size, structure,
  checksum, built-in SHA-256, version) in build, packaging and installer; manifest size/SHA-256/MD5 check.
- Not yet tested on hardware: see `HARDWARE_COMPATIBILITY.md`. Build output (SHA-256, size): to be filled in by
  `make release`.

## Development history (internal stages, not releases)

These labels were used while developing and were never published or installed on a badge.

- **0.1.2 (internal)**: badge text editor: per-field limits derived from the settings sizes, no truncating copies,
  feedback at the limit; desktop editor tests; the source check compiles for real (it had missed
  format-truncation errors).
- **0.1.1 (internal)**: tests and development commands work from any folder, also with spaces in its name.
- **First version (internal)**: core, badge app, installer, documentation.
