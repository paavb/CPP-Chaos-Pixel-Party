# Development history

What changed in every version and revision, why, which files, which tests ran and which hardware tests really
took place. Newest first. Only facts that are known are recorded; where something was not written down at the
time (a date, a version), this file says so instead of guessing.

> This project has been developed with the assistance of AI tools. The software has not been comprehensively
> tested or independently audited. It is experimental software, and functionality, compatibility and reliability
> are not guaranteed.

Kinds of evidence used below: **host tests** (desktop test suite), **compiler checks** (badge sources compiled
against the real ESP-IDF headers, `make syntax`), **ESP-IDF build** (the real WHY2025 badge build), **installer
tests** (flasher against a simulated badge), **hardware tests** (on a physical WHY2025 badge, by the owner).

---

## CPP 0.3.0, revision 1 — beacons on the grid, simpler menu and help (prepared 2026-12-19)

**Status: source ready and desktop-tested; not yet built with ESP-IDF, not yet on a badge.**

### Beacon positions (owner's brief "CPC Badge 0.3.0")

Found in the code before changing anything:

- The grid position of a beacon *is* its zone ID, already advertised (manufacturer data) and in INFO; the beacon is
  the authority for that zone's canvas (`/int/cpc/<venue>_<zone>.bin`).
- `D2` came from `settings_defaults()` (`store.c`): every unconfigured beacon claimed D2.
- No "not placed" state, no way to place a beacon from another badge, no check of the label, no conflict rule.

Design (`docs/BEACON_POSITIONING.md`): reuse the zone as the position and the advertisement as the way to share it;
all-zero zone = not placed (advertised with the open flag off); new POSITION characteristic `5c1d0008` (read: zone and
position version; write: signed request from an authorized painter) and POS notification, BLE protocol 1.1; position
version with compare-and-set on the beacon (`cpc_position_apply`); on a change the beacon saves its old canvas, loads
the new zone's canvas and reconnects its painters (`switch_zone`). Settings blob version 2 (adds `pos_version`);
0.2.x settings upgraded with `D2` → not placed (`settings_upgrade_v1`).

Bug found in review before any test on hardware: the first version of `persist()` decided by the *new* position
whether to save the canvas, so removing a beacon from the grid would have skipped saving its old drawing. It now
decides by the canvas in use (`auth->zone`).

### Menu and help

Four main entries (Resume, Beacon, Settings, Help & About), opening on Resume; pages show only what can do something;
Esc one step back, F1 to the canvas (the proposal's defaults; the owner did not choose). Exit sits under Settings.
Help (`H`, `?`): every canvas key and the version. Position joined the Beacon page (at most five entries there).

### Screen orientation (owner: "the application is tilted")

Cause: the WHY2025 panel is mounted a quarter turn; `bsp_display_get_default_rotation()` returns 90 and CPP blitted its
upright picture unturned. The pinned BSP (why2025-tanmatsu `aa9f1bd`) has automatic rotation
(`badge_bsp_rotation.c`: BMI270, half a second stable, 30-degree margin, ignored when flat; Fn + R and an NVS setting
for all apps) and the launcher uses it by turning its frame with the PPA (`main/common/display.c`). CPP does the same
in `gfx_badge.c`: `bsp_display_set_auto_rotation(true)` at start, and every frame the picture is turned by
`bsp_display_get_rotation()` (counter-clockwise quarters onto the panel) with a PPA SRM client into a second 720 x 720
buffer (1 MB PSRAM). Without memory or PPA it falls back to the old, unturned output. `esp_driver_ppa` added to the
component's requirements. Keys are not remapped. Not tested on the badge.

### Files

`cpc-core`: `cpc.h`, `cpc_canvas.c` (labels, positions, codecs), `tests/test_core.c`. Badge app: `menu.c`, `menu.h`
(new), `main.c`, `view.c`, `edit.c`/`edit.h` (position input, settings upgrade, duplicate cell), `store.c` (settings v2),
`ble_beacon.c`, `ble_painter.c`, `ble.h`, `btstate.c`/`btstate.h` (*connected: beacon not placed*), `app.h`,
`CMakeLists.txt`; tests `test_menu.c` (new), `test_edit.c`, `test_btstate.c`; `tools/preview.c`; installer release test
(`MI_EXPORT`); `release.json` 0.3.0 / 1 and its copies; docs and screenshots.

### Tests

Desktop (`make test`): all green; core 695 (+ ASan/UBSan), including `test_position_sync` (two painters, one beacon,
real wire formats: place, learn, move, stale retry, duplicate, replay on another link, other beacon, concurrent
requests, restart, removal); editor 108; Bluetooth state 402; menu 746. `make syntax`: 14/14. Not tested: the ESP-IDF
build, NimBLE behaviour on the badge, anything with two physical badges.

Version: 0.3.0 (new compatible features, MINOR), revision 1 (restarts per version). Git tags at the time: `v0.2.2` (last
release), so 0.3.0 is the next MINOR version.

---

## CPP 0.2.2, revision 1 — Bluetooth start fix (prepared 2026-12-19)

**Status: built by the owner (ESP-IDF 6.0.2, 962,512 bytes, SHA-256 `ba46107f…bdfba`, MD5 `4da4b469…5cb5`),
installed with the web flasher; Bluetooth fix confirmed on a physical badge (owner, 2026-12-19). Files kept in
`dist/cpp-0.2.2-rev1/`.**

Why: the owner built and installed 0.2.1 rev 4. Every Bluetooth start ended in `Starting` → `Error`, serial log
`cpc-ble: radio power (ESP32-C6) failed (262)`.

Cause (traced in the source, not guessed):

- 262 = 0x106 = `ESP_ERR_NOT_SUPPORTED`, returned by step 1 of `bt_bringup()` (`btstate.c`), `p_radio_on()` →
  `bsp_power_set_radio_state(BSP_POWER_RADIO_STATE_APPLICATION)`.
- The WHY2025 BSP target (`targets/why2025/badge_bsp_power.c`) does not implement that function, so the weak stub
  in `stub/badge_bsp_power.c` is linked (`nm application.elf`: `W bsp_power_set_radio_state`); it always returns
  `ESP_ERR_NOT_SUPPORTED`. The Tanmatsu powers its C6 through the coprocessor; the WHY2025 has no such switch, the
  C6 is always powered and ESP-Hosted resets it through GPIO12 (`tanmatsu-wifi`'s P4 path calls no radio state).
- The WHY2025 reference app `why-fetch` (`net.c`, sebastius/why2025-tanmatsu `aa9f1bd`) calls the same function
  and ignores its result. CPC 0.1.0 also went on after it and reached *scanning* on the painter badge; 0.1.1 made
  every step's result decide, which broke Bluetooth on this badge from 0.1.1 on (first seen with 0.2.1 rev 4).
- ESP-Hosted, the SDIO link, the C6 and NimBLE were never reached; the SDIO clock (20000 kHz) is not involved.

Change: `p_radio_on()` returns `ESP_OK` for `ESP_ERR_NOT_SUPPORTED`, every other result unchanged. One function in
`cpc-badge-app/main/ble_common.c`. Version 0.2.2, revision 1 (owner's decision: the revision restarts, the flasher
shows the install over 0.2.1 rev 4 as a downgrade). `release.json` and its generated copies, version pins in
`tools/test_release.py` and `cpc-installer/test/release.test.mjs`, changelog, release notes, README, status.

Kept: the 0.2.1 rev 4 release files in `dist/cpp-0.2.1-rev4/` (bin SHA-256 `34768a1f…34d4`, MD5
`299493e8…347c`, 962,496 bytes) before `make release` replaces `cpc-installer/firmware/`.

Hardware test: Bluetooth fix confirmed on a physical WHY2025 badge (owner, 2026-12-19). `docs/TEST_PLAN.md`
section 9 on two badges: to be recorded.

Documentation (same release): `docs/BUILD_RELEASE_AND_WEBFLASHER.md`, revision rule in `docs/RELEASING.md`
(restarts per version).

---

## CPP 0.2.1, revision 4 — test build (prepared 2026-12-18)

**Status: test build source. Not built with ESP-IDF here, not run on a badge, not released.**

### Why

1. **Beacon crash with a blue screen.** After CPP 0.2.0 was built and installed (SHA-256 `9a51cc88…463e`,
   959,760 bytes), choosing Beacon showed a blue screen almost at once (owner's report, 2026-12-18).
2. **Bluetooth switch did not work before the role.** On the start screen B opened the Bluetooth screen, but its
   ON/OFF did nothing until a role was chosen; afterwards Bluetooth was only reachable through F2 or the F1 menu.
3. **The build failed in the owner's project folder** (`.../Dev AI/...`): `make` stopped with
   `No rule to make target '/home/paol/Documents/Dev'` (owner's build log, 2026-12-18).

### Cause of the blue screen (analysis, then fix)

The blue screen is a crash with the chip halted, shown from the ESP-IDF v6.0.2 sources:

- the WHY2025 configuration sets `CONFIG_ESP_SYSTEM_PANIC_PRINT_HALT=y`: after a panic the chip stops instead of
  restarting;
- on halt, `esp_system_reset_modules_on_exit()` (`esp_system/port/soc/esp32p4/system_internal.c`) aborts all DMA
  channels, including the DW-GDMA channel through which the display is fed (`esp_lcd/dsi/esp_lcd_panel_dpi.c`);
- without data the MIPI-DSI bridge underruns, and the ESP-IDF driver itself notes that the display then turns
  blue. A hang without a panic would freeze the last picture instead.

The crash: **`cpc_authority_load()` (`cpc-core/src/cpc_canvas.c`) kept a complete `cpc_authority_t` on the
stack** (`cpc_authority_t t;`, 20,504 bytes; gcc reports a 20,576-byte frame) and copied it into the target at the
end. On the badge this runs in the main task, whose stack is 16,384 bytes (`CONFIG_ESP_MAIN_TASK_STACK_SIZE`):
`app_main` → `start_role` → `beacon_start` → `store_load_zone` → `cpc_authority_load`. It is only called when a
saved canvas of that venue and zone exists (`/int/cpc/<venue>_<zone>.bin`). So the first beacon session works,
the beacon saves its canvas every 10 seconds after drawing, and every later beacon start with the same venue and
zone overflowed the stack before Bluetooth even started. Desktop tests run with an 8 MB stack and never saw it.
The function was the same in 0.1.0, 0.1.1 and 0.2.0; no earlier fix of this cause was found in the history.

Hypotheses checked and rejected: the build environment (the generated `sdkconfig_why2025` of 0.1.0 and 0.2.0 are
the same except one USB line; PSRAM at 150 MHz in both), a NULL pointer on the Beacon status screen (it does not
use the authority), the GATT service table (correctly terminated), the separate plain `build/` folder (only
configured, never built or flashed).

Not yet confirmed on hardware: a serial log of the crash. 0.2.1 is the test for it (see `docs/TEST_PLAN.md`).

### What changed

| Change | Files |
| --- | --- |
| `cpc_authority_load()` validates the whole blob first (same checks as before), then fills the target in place (PSRAM on the badge). A rejected blob leaves the target untouched. No global buffer: nothing is shared between calls. | `cpc-core/src/cpc_canvas.c` |
| Stack guard: `-Werror=frame-larger-than=2048` for the core (desktop and ESP-IDF builds), the badge app (ESP-IDF build) and the compiler check. Largest frames today: core 448 B, badge about 350 B. | `cpc-core/Makefile`, `cpc-core/CMakeLists.txt`, `cpc-badge-app/main/CMakeLists.txt`, `tools/syntax_check.sh` |
| Test with the badge's 16 KB stack: save/load, beacon restart with snapshot + log for several venues and zones, empty, truncated, damaged and structurally invalid data. | `cpc-core/tests/test_stack.c` |
| BLE task created at app start (`ble_init`); role attached later (`ble_set_role`), its sync handler runs at once when Bluetooth is already on. Beacon GATT service registered at every Bluetooth start, whatever the role. | `ble_common.c`, `ble.h`, `ble_beacon.c`, `ble_painter.c`, `main.c` |
| Transport (C6 power, ESP-Hosted, SDIO link) brought up once per run, step by step; OFF never takes it down, so ON again does not initialise ESP-Hosted (and WiFi) a second time. | `btstate.c`, `btstate.h` |
| One Bluetooth switch rule on every screen: **B** on the start screen, the canvas (Painter and Beacon), the Beacon status and Bluetooth screens; the F1 menu item switches too; F2 opens the details. Busy while a request is pending. | `btstate.c`, `main.c`, `view.c` |
| Beacon: Bluetooth state and advertising state shown separately (`beacon_phase`). Painter: labels in plain words. | `btstate.c`, `view.c` |
| Build always with Ninja; missing Ninja stops with an install hint; a build folder configured with make is replaced. | `tools/build_badge.sh` |
| Version 0.2.1, revision 4. | `release.json` and its generated copies, version pins in tests |

Full design: `docs/BLUETOOTH_ARCHITECTURE.md`.

### Tests run (2026-12-18, in the preparation workspace)

| Kind | Result |
| --- | --- |
| Host tests (`make test`) | all green: release 13 tests; core 608 (also ASan/UBSan); **persistence under a 16 KB stack 5,048 (new)**; editor 69; **Bluetooth state 387 (was 193)**; installer 7,850 checks; AppFS reference reader; flasher pages in Chromium 56; previews |
| Proof that the new guards catch the bug | the 0.2.0 `cpc_canvas.c` fails the compiler guard (frame 20,528 bytes) and crashes the 16 KB stack test (SIGSEGV) |
| Compiler check (`make syntax`, real ESP-IDF 6.0.2 / NimBLE / ESP-Hosted / BSP headers, with the stack limit) | 13/13 sources ok |
| Build script with a path containing spaces | stubbed ESP-IDF: Ninja enforced; without Ninja a clear stop |
| ESP-IDF build | **not done here** (no ESP-IDF toolchain in the preparation workspace) |
| Hardware tests | **none yet** |

### Open

- Build with ESP-IDF on the owner's machine; record SHA-256 and size.
- Hardware checklist in `docs/TEST_PLAN.md` section 9, above all: beacon restart with a used venue and zone.
- If the blue screen still appears: capture the serial log (`idf.py -p /dev/ttyUSB0 monitor`) and keep
  `build/why2025/application.elf` of that build to decode it.

---

## CPP 0.2.0, revision 3 — Chaos Pixel Party (2026-12-18)

**What / why:** the visible product name changed from Chaos Paint Canvas (CPC) to Chaos Pixel Party (CPP);
technical identifiers stayed CPC for compatibility (`docs/REBRANDING_AUDIT.md`). Launcher metadata made to pass
the Tanmatsu app-repository schema. Documentation for first-time users; GitHub and upstream plans.
**Files:** badge texts (`view.c`, `btstate.c`, `main.c`, `ble_painter.c`), metadata, the web flasher pages and
messages, tests, documentation.
**Tests:** host tests all green (also from a fresh clone); metadata validated against the upstream schema.
**ESP-IDF build:** by the owner, 2026-12-18: `cpc-installer/firmware/cpc-why2025.bin`, 959,760 bytes,
SHA-256 `9a51cc8812faf93b13a056593f297100d483be09fcdb1de7542f0c46a866463e`, MD5 `bf89f6c490acfa871cc9dc881572f2a1`
(the first attempts stopped on the space in the folder path; a later run succeeded).
**Hardware:** installed by the owner; choosing Beacon gave a blue screen almost at once (owner's report). Cause
and fix: 0.2.1 above.
**Open after 0.2.0:** the beacon crash; Bluetooth switch before the role; build with spaces in the path.

---

## CPC 0.1.1, revision 2 — Bluetooth and beacon diagnostics (2026-12-15)

**Why:** the first two-badge test with 0.1.0 ended with a blue screen on the beacon badge and "SCANNING NOT
AUTHORIZED" on the painter.
**What:** radio start in its own task with named, checked steps; controller init retried while the ESP-Hosted
link comes up; Bluetooth screen with a real ON/OFF after a role; Beacon status screen; separate painter
diagnoses; a start trace in `/int/cpc/bt_trace.txt`; Bluetooth state-machine tests (193). Details: `CHANGELOG.md`.
**Hardware:** not recorded in this repository for 0.1.1 specifically. See "Two-badge session" below.
**Note in hindsight:** 0.1.1's diagnostics could not catch the beacon crash: it happened before the radio start,
while loading the saved canvas.

---

## CPC 0.1.0, revision 1 — first release (2026-12-15)

**What:** Painter and Beacon in one binary, BLE discovery and authentication, signed drawing events, persistence,
canvas UI; the USB web installer writing only into AppFS. Details: `CHANGELOG.md`.
**Hardware (owner, 2026-12-15):** built, installed with the web installer and started on two badges; read-only
flash checksum test: every checksum matched except one timeout at the bootloader start (the wait was raised to 8 s afterwards); the painter badge reached scanning (the BLE stack came up); the beacon badge showed a
blue screen; no link between the badges in that test (`HARDWARE_COMPATIBILITY.md`).

---

## Two-badge session (owner's report; version and date not recorded)

The owner reports an earlier successful test with two WHY2025 badges in which **Painter and Beacon found each
other, connected, and exchanged drawings almost immediately.** Which build was used, the date, distances and
other circumstances were not written down and are therefore not given here. This session shows that the core
path (beacon advertising, painter discovery, authentication, drawing synchronisation) can work on real
hardware. It does not validate Bluetooth OFF/ON, reconnection, more badges, or the restart of a beacon with a
saved zone (the case that crashed until 0.2.1).

---

## Internal development stages before 0.1.0 (never released or installed)

- **0.1.2 (internal):** badge text editor limits and tests; the source check compiles for real.
- **0.1.1 (internal):** tests and commands work from any folder, also with spaces in its name.
- **First version (internal):** core, badge app, installer, documentation.

These labels were reused later for the released 0.1.x versions (`CHANGELOG.md`, "Development history").
