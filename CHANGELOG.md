# Changelog

## CPP 0.4.0 (revision 1): 48 x 48 pixels; prepared 2026-12-26

**Built and tested on a computer only, not yet run on a badge.** Includes the repair of 0.3.1.

New:
- **A second canvas size, 48 x 48 pixels**, next to 40 x 36. Setup has *Beacon canvas*. A new badge starts with
  48 x 48; a badge that had 0.3.x keeps 40 x 36 until somebody changes it. Painters follow the beacon.
- Each size keeps its own drawing for every zone: `<venue>_<zone>.bin` as before for 40 x 36,
  `<venue>_<zone>.f2.bin` for 48 x 48. Drawings are never converted.
- **BLE protocol 2.0** for 48 x 48. The 40 x 36 canvas still uses 1.1 and works with 0.3.x badges. Badges before 0.4.0
  do not see a 48 x 48 beacon.
- The list of nearby beacons and the beacon status show the canvas size.

Changed:
- A drawing file that is damaged, or belongs to another venue, zone or canvas size than its name says, is kept as
  `.bad`, `.bad2` and so on, together with its log. An earlier `.bad` file is no longer overwritten.

Going back to 0.3.0 is possible: it finds its settings and 40 x 36 drawings as they were and leaves the others alone.

## CPP 0.3.1 (revision 1): joining a busy zone; prepared 2026-12-26

**Built and tested on a computer only, not yet run on a badge.** Same canvas (40 x 36), Bluetooth protocol (1.1),
settings and files as 0.3.0.

Fixed:
- A painter badge could not get into a zone where others kept drawing: it accepted the canvas only when nobody drew
  while it loaded, and disconnected after three attempts. Now it keeps the pixels that arrive during loading and
  repeats them on the loaded canvas (`main/catchup.c`).
- A painter whose confirmation got lost could keep showing the old colour of its own pixel until the next change.

## CPP 0.3.0 (revision 1) — beacons on the grid, simpler menu, help; prepared 2026-12-19

**Source ready and desktop-tested; not yet built with ESP-IDF and not yet run on a badge.** Notes:
`docs/RELEASE_NOTES_0.3.0.md`. Design: `docs/BEACON_POSITIONING.md`.

New:
- **Beacon positions on the grid**: place a beacon on a cell (`A1`, `D3`, `D2`, `AA12`), move it, remove it; on the
  beacon itself or from a connected painter (Esc → Beacon → Position). Grid labels are checked.
- **"Not placed"** as a state of its own: a new beacon no longer says `D2`. Not placed = no drawing kept, no pixels
  accepted, skipped by automatic selection, shown as such everywhere.
- **Shared positions**: the existing advertisement carries the position; new POSITION characteristic `5c1d0008` and
  POS notification (BLE protocol 1.1; 1.0 badges still work together with it). Position and version saved in NVS.
- **Conflicts**: position version with compare-and-set on the beacon; stale requests refused with the current
  position, repeats change nothing, requests signed with the session key and bound to the beacon.
- **Esc menu with four entries** (Resume, Beacon, Settings, Help & About), opens on Resume; Esc one step back, F1 to
  the canvas; only entries that can do something. **Help** (`H` / `?`): all keys and the version.

Changed:
- Settings blob version 2 (adds the position version). 0.2.x settings are upgraded: zone `D2` becomes not placed (its
  drawing stays on the badge), other zones stay. Setup's *Beacon zone ID* is now *Beacon position* and may be empty.
- Moving a beacon saves the old cell's drawing, loads the new cell's drawing and reconnects its painters.
- Beacon status screen: *Grid position* with its version instead of "Location … (configured in Setup)".
- Painter hints point to the new menu paths (*Esc > Beacon > …*).

Fixed:
- A beacon nobody configured claimed cell D2 (`settings_defaults()`).
- **The picture was tilted**: the WHY2025 panel is mounted a quarter turn (BSP default rotation 90) and CPP sent its
  picture unturned. CPP now turns it with the PPA by `bsp_display_get_rotation()` and switches on the BSP's
  **automatic rotation** (BMI270 accelerometer), like the Tanmatsu launcher: the picture stays upright however the
  badge is held. Fn + R (any app) or the launcher's Settings switch automatic rotation off for all apps; then the
  picture is upright for the badge held normally. Keys are not remapped (as in the launcher).

Tests: core 695 checks (positions, a two-painter BLE simulation through the real wire formats), editor 108, Bluetooth
state 402, menu 746 (all also under ASan/UBSan); everything else unchanged and green; `make syntax` 14/14 against
ESP-IDF 6.0.2. Hardware: not yet (`docs/TEST_PLAN.md` section 10).

## CPP 0.2.2 (revision 1) — Bluetooth fix, prepared 2026-12-19

**Built by the owner with `make release` (ESP-IDF 6.0.2, 2026-12-19), installed with the web flasher; Bluetooth
fix confirmed on a physical WHY2025 badge (owner, 2026-12-19).** `cpc-why2025.bin`: 962,512 bytes, SHA-256
`ba46107fea331bf2dcdb6d9ff854511ce87524f38997fa8d9e557ba349bbdfba`, MD5 `4da4b46966780a0a23315cd22aff5cb5`; kept
in `dist/cpp-0.2.2-rev1/`. Notes: `docs/RELEASE_NOTES_0.2.2.md`.

- **Bluetooth starts again on the WHY2025 badge.** Every start failed at once with *radio power (ESP32-C6) failed
  (262)*. 262 is `ESP_ERR_NOT_SUPPORTED`: the WHY2025 BSP has no radio power switch, so
  `bsp_power_set_radio_state()` is the BSP's weak stub, and since 0.1.1 the Bluetooth sequence treated that as
  fatal. The C6 is always powered on this badge and ESP-Hosted resets it itself (GPIO12), so `p_radio_on()`
  (`cpc-badge-app/main/ble_common.c`) now accepts `ESP_ERR_NOT_SUPPORTED`; every other error still stops the
  start. Same behaviour as the WHY2025 reference app `why-fetch`. ESP-Hosted, the C6 and NimBLE were never reached
  before this fix.
- Nothing else changed in the firmware: the 0.2.1 beacon/persistence fix and all features are unchanged. The SDIO
  clock stays at 20000 kHz for this build (owner's test setting in `sdkconfig_why2025`).
- Revision restarts at 1 for 0.2.2 (owner's decision): the web flasher shows the install over 0.2.1 rev 4 as a
  downgrade (4 → 1); that note is expected. The 0.2.1 rev 4 release files are kept in `dist/cpp-0.2.1-rev4/`.
- Version pins in the release tests set to 0.2.2 / 1.
- Documentation: new central guide `docs/BUILD_RELEASE_AND_WEBFLASHER.md` (versions and revisions, tools per
  platform, build and release, web flasher, installation, safety rules, GitHub publication); revision rule in
  `docs/RELEASING.md` updated (restarts per version); README, status, release notes, update guide, test report.

## CPP 0.2.1 (revision 4) — test build, prepared 2026-12-18

**Not released: not yet built with ESP-IDF in the preparation workspace and not yet run on a badge.**
Details, causes and evidence: `docs/DEVELOPMENT_HISTORY.md`; notes: `docs/RELEASE_NOTES_0.2.1.md`.

- **Beacon crash fixed (blue screen).** `cpc_authority_load()` kept a 20 KB copy of the canvas administration on
  the 16 KB main-task stack; every beacon start with a saved zone overflowed it. It now fills the target in
  place after validating everything; a rejected file leaves the target untouched.
- **Stack guard.** Functions above 2048 bytes of stack are a build error (core, badge app, compiler check). New
  test: persistence and beacon restart in a thread with the badge's 16 KB stack (5,048 checks); the 0.2.0 code
  fails it.
- **Bluetooth switch everywhere.** The BLE task exists from app start: **B** switches Bluetooth on the start
  screen (before the role), in Painter and in Beacon (canvas and status screen); the F1 menu item switches too;
  F2 shows details. ON/OFF only after confirmation; busy while a request runs; ERROR names the step.
- **No double ESP-Hosted start.** Switching on again no longer re-initialises ESP-Hosted (also WiFi); OFF only
  stops the NimBLE host and the C6's BLE controller.
- **Clearer status.** Beacon: Bluetooth and advertising shown separately (starting / active / paused / error).
  Painter: searching: no beacon found, beacon found, beacon selected: connecting, connected: authorizing,
  connected: draw!, refused by beacon, Bluetooth not available.
- **Build in folders with spaces.** `make release` always uses Ninja and says so when it is missing.
- Tests: Bluetooth state 387 checks (was 193), persistence 5,048 (new); all other suites unchanged and green.
- Documentation: `docs/DEVELOPMENT_HISTORY.md`, `docs/BLUETOOTH_ARCHITECTURE.md`, `docs/RELEASE_NOTES_0.2.1.md`,
  test plan section 9, updated user manual, installation, update guide, test report.

## CPP 0.2.0 (revision 3) — Chaos Pixel Party, prepared 2026-12-18

The app is renamed from **Chaos Paint Canvas (CPC)** to **Chaos Pixel Party (CPP)**. Functionally identical to
CPC 0.1.1: the firmware changes only text on screen and in the log. **Not yet built with ESP-IDF and not yet run
on hardware.**

- Visible name Chaos Pixel Party / CPP: start screen, version line, Bluetooth and painter messages, boot log,
  launcher metadata (name, author, description), web flasher pages, buttons and messages, rendered screenshots.
- Kept for compatibility: app slug `io.github.chaospaintcanvas.cpc` (so installing CPP over CPC is an update),
  Bluetooth UUIDs, beacon name `CPC-<zone>`, authentication labels, NVS namespace `cpc`, `/int/cpc`, `/sd/cpc`,
  `.cpcz`/`CPCZ`, executable `cpc-why2025.bin`, folder names. See `docs/REBRANDING_AUDIT.md`.
- Web flasher: AppFS title Chaos Pixel Party; the duplicate-install guard also recognises a copy with the old title
  "Chaos Paint Canvas" under another slug; an installed copy is named by its own title.
- Launcher metadata description rewritten to pass the Tanmatsu app-repository schema (no `:` or `,`).
- Tests: CPC 0.1.x → CPP update path (update, not new app; other apps kept; new title), legacy-title guard,
  upstream metadata rules, version pins moved to 0.2.0 / 3.
- Documentation: new README, `INSTALLATION.md`, `UPDATE_GUIDE.md`, `USER_MANUAL.md`, `PROJECT_STATUS.md`,
  `HARDWARE_TEST_REPORT.md`, `KNOWN_LIMITATIONS.md`, `docs/REBRANDING_AUDIT.md`, `docs/TANMATSU_UPSTREAM_PLAN.md`,
  `docs/GITHUB_RELEASE_PLAN.md`. Statement on AI-assisted development and test status added.
- Licence holder: "Chaos Pixel Party contributors (formerly Chaos Paint Canvas)". Licence unchanged (MIT).
- Repository: local AI development notes no longer tracked by Git (kept in the folder); `.gitignore` extended.

Version choice: minor bump (0.1.1 → 0.2.0) for a new product identity without protocol or data changes; revision
3 so that the launcher sees it as newer than CPC 0.1.1 (revision 2).

## History as Chaos Paint Canvas (CPC)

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
