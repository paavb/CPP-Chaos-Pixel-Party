# WHY2025 Hardware Compatibility Report

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

Evidence log for CPC. Status labels: **VERIFIED** (demonstrated from source or physical test), **PARTLY VERIFIED**,
**UNVERIFIED**, **UNAVAILABLE**. "Source" means read in the code below; "tested" means a test ran. On hardware so
far (by the owner, 2026-12-15): the read-only checksum test, and CPC 0.1.0 built, installed and started on two
badges (results below). **0.1.1 has not run on hardware.** Everything else is at most VERIFIED from source.

Sources read (2026-12-15):

| Source | Commit |
| --- | --- |
| [sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu) (launcher port, badge-bsp, C6 firmware, web flasher) | `aa9f1bd` (2026-12-14) |
| sebastius/tanmatsu-launcher, branch `why2025` (launcher, AppFS component) | shallow clone of 2026-12-15 |
| ESP-IDF | `v6.0.2` (headers) |
| esp-nimble (ESP-IDF v6.0.2 submodule) | `5d8b702` |
| Nicolai-Electronics/esp32-component-tanmatsu-wifi | `82ea6bf` |

## Target identity

- Hardware: WHY2025 badge. ESP32-P4 application processor, ESP32-C6 radio, 720×720 display, keyboard.
- Software environment: Tanmatsu launcher, ported to the badge by sebastius/why2025-tanmatsu.
- **Important finding:** a badge as it came from the camp runs **BadgeVMS**, not Tanmatsu. CPC is a Tanmatsu
  launcher app, so each badge first needs the Tanmatsu launcher (a system firmware install done by the
  why2025-tanmatsu web flasher, *First install*). CPC's installer detects this and refuses to write.

## Build and app packaging

| Item | Finding | Status |
| --- | --- | --- |
| ESP-IDF version | v6.0.2 plus `patches/esp-idf/0001-esp32p4-psram-150-and-160-mhz.patch` (WHY2025 PSRAM fails above 160 MHz; the BSP refuses faster builds). `README.md`, `tools/patch_esp_idf.sh`. | VERIFIED (source) |
| Toolchain | ESP-IDF's RISC-V toolchain via `install.sh esp32p4`. | VERIFIED (source) |
| App example | `apps/why-fetch/` (CMake project `application`, `sdkconfigs/{general,why2025}`, `main/idf_component.yml` with `badge-bsp` via `override_path`). CPC copies this layout. | VERIFIED (source) |
| Build command | `idf.py -B build/why2025 -DSDKCONFIG=sdkconfig_why2025 -DSDKCONFIG_DEFAULTS="sdkconfigs/general;sdkconfigs/why2025" -DIDF_TARGET=esp32p4 build` (`apps/why-fetch/build.sh`). CPC: `tools/build_badge.sh` (`make release`). | VERIFIED (source); CPC 0.1.0 built by the owner; the 0.1.1 ESP-IDF build **UNVERIFIED** (not run where it was prepared: no network for ESP-IDF). All 13 badge sources compile with host gcc `-Werror` against the real headers. |
| App metadata vs launcher | `targets: ["why2025"]` matches `bsp_device_get_name()` = "WHY2025" (case-insensitive, `main/app_metadata_parser.c:74-89`, `badge_bsp_device.c:22`); `type: "appfs"`, `executable`, `revision` are the fields the launcher reads (`app_metadata_parser.c:102-110`, `app_management.c:277-307`). `bsp_version` is not read (kept for the format of the other WHY2025 apps). | VERIFIED (source) |
| App image format | 37 real WHY2025 P4 images checked with CPC's validator: all 35 apps pass (header, chip id 18, segments, checksum, appended SHA-256, exact length, `esp_app_desc_t`), both bootloaders are refused as "not an app". | VERIFIED (tested on real images) |
| App package format | A plain ESP-IDF app image (`application.bin`, magic 0xE9, chip id 18) stored in the **AppFS** partition under a slug. Max 50 × 64 KB (AppFS bootloader mapping limit, `build.sh`). | VERIFIED (source; header checked on `docs/firmware/p4/launcher.bin`) |
| Partition table | `coredump@0x9000, nvs@0x19000, otadata@0x1d000, phy_init@0x1f000, ota_0@0x20000 (launcher), ota_1@0x220000, appfs@0x420000 (8 MB, type 0x43 subtype 3), locfd@0xc20000 (/int)`. Parsed from `docs/firmware/p4/partition-table.bin`. | VERIFIED (tested, parser) |
| Launcher discovery | Apps in AppFS appear under *Apps*; apps in `/sd/apps/<slug>/` (metadata.json, icons, binary) are listed and copied into AppFS on start. If the slug is already in AppFS, the launcher starts that copy (`app_mgmt_ensure_in_appfs`, `main/app_management.c`). | VERIFIED (source) |
| SD-card requirements | `apps/<slug>/metadata.json` with `application[].targets: ["why2025"]`, `type: "appfs"`, `executable`, `revision`. | VERIFIED (source) |
| Update / removal | Over USB: rewrite the AppFS entry (new pages, then metadata commit). Removal: drop it from the AppFS metadata. Also possible in the launcher. | VERIFIED (source + simulated, see Installer) |

## `badge-bsp` (2.0.2 with a `why2025` target)

| Item | Finding | Status |
| --- | --- | --- |
| Init | `bsp_device_initialize(&cfg)` with `requested_color_format = BSP_DISPLAY_COLOR_FORMAT_16_565RGB`. | VERIFIED (source) |
| Display | 720×720, RGB565 (`bsp_display_get_parameters`, `targets/why2025/badge_bsp_display.c`). `bsp_display_blit(0,0,720,720,buf)` with an app buffer is copied by the PPA (DMA) into a back framebuffer and swapped: CPC flushes the cache first (`esp_cache_msync`). | VERIFIED (source) |
| Rotation | Opt-in (`bsp_display_set_auto_rotation`); CPC does not opt in. | VERIFIED (source) |
| Keyboard | `bsp_input_get_queue()` gives `bsp_input_event_t`: navigation keys (arrows, Return, Esc, Backspace, Tab, F1–F6…) with modifiers, and characters (ASCII/UTF-8). Space arrives as both; apps ignore the navigation copy. Symbol keys: cross = F1, triangle = F2, square = F3. | VERIFIED (source); CPC key map on hardware **UNVERIFIED** |
| Storage | `bsp_storage_mount(BSP_STORAGE_TYPE_INTERNAL, "/int")` (FAT partition `locfd`), `BSP_STORAGE_TYPE_SDCARD` for `/sd`. | VERIFIED (source) |
| Exit to launcher | `bsp_device_restart_to_launcher()`. | VERIFIED (source) |
| NVS | Shared with the launcher (WiFi networks): apps call `nvs_flash_init()` and must never erase it. CPC uses its own namespace `cpc`. | VERIFIED (source) |

## BLE / ESP-Hosted

| Item | Finding | Status |
| --- | --- | --- |
| ESP-Hosted version | 2.12.3 (Nicolai-Electronics fork, `c6-hosted/fork`, `idf_component.yml`), SDIO transport. | VERIFIED (source) |
| C6 firmware config | `CONFIG_ESP_HOSTED_CP_BT=y`, `CONFIG_BT_ENABLED=y`, `CONFIG_BT_CONTROLLER_ONLY=y`, `CONFIG_BT_LE_HCI_INTERFACE_USE_RAM=y` (`c6-hosted/fork/slave/sdkconfig`): the C6 shares its BLE controller with the host. BLE 5 features on (2M, coded PHY). | VERIFIED (source) |
| P4 host component | `nicolaielectronics/esp-hosted-tanmatsu =2.12.3~1`, started through `nicolaielectronics/tanmatsu-wifi` (`wifi_remote_initialize()` → `esp_hosted_init()`), after `bsp_power_set_radio_state(BSP_POWER_RADIO_STATE_APPLICATION)`. | VERIFIED (source) |
| BLE controller/HCI | `esp_hosted_bt_controller_init()` / `_enable()` (`host/esp_hosted_misc.h`), HCI over ESP-Hosted VHCI: `CONFIG_ESP_HOSTED_ENABLE_BT_NIMBLE=y`, `CONFIG_ESP_HOSTED_NIMBLE_HCI_VHCI=y`, local controller disabled. Reference: `examples/host_nimble_bleprph_host_only_vhci`, documented as running on an ESP32-P4 with an ESP32-C6. Every other WHY2025 app builds with `CONFIG_BT_ENABLED=n`: **nobody has run BLE on the WHY2025 badge yet that I found**. | PARTLY VERIFIED (source) |
| Host stack | NimBLE (ESP-IDF v6.0.2). All NimBLE calls CPC uses exist with matching signatures in esp-nimble `5d8b702`; all CPC badge sources compile (host gcc, `-c -O2`/`-Os -Wall -Wextra -Werror`, no warning suppressed) against the real headers (`make syntax`). A syntax-only check missed the format-truncation errors fixed on 2026-12-15, which gcc reports only when optimising. | VERIFIED (source) |
| Scan test | — | UNVERIFIED |
| Advertising test | — | UNVERIFIED |
| GATT central test | — | UNVERIFIED |
| GATT peripheral test | — | UNVERIFIED |
| Role-switch test | Same binary; role chosen at start; switching = exit and restart the app. | UNVERIFIED |
| Known connection limits | CPC configures `CONFIG_BT_NIMBLE_MAX_CONNECTIONS=4`; the C6 controller's own limit is not checked. | UNVERIFIED |
| Coexistence with WiFi | CPC does not start WiFi. | — |
| BLE up on a WHY2025 badge | With 0.1.0 the painter badge reached `scanning`, which 0.1.0 only shows after the NimBLE host synced with the C6 controller and scanning started: the bring-up worked on that badge. | PARTLY VERIFIED (owner's report, 0.1.0) |

### Findings for 0.1.1 (two-badge test with 0.1.0, reported by the owner)

| Item | Finding | Status |
| --- | --- | --- |
| "SCANNING NOT AUTHORIZED" (painter) | Two separate header labels of 0.1.0: link `scanning` (Bluetooth up, scanning, no beacon of this venue chosen) and `not authorized` (the default whenever no beacon is connected). Not a scan permission: the badge has none. "go near a beacon" was printed for every not-connected case. Most likely the beacon badge was not advertising. Fixed: separate diagnoses (btstate.c `painter_diagnose`), beacons of another venue reported, "not authorized" only after a beacon refused. | VERIFIED (source) |
| Blue screen when starting Beacon | Not a CPC screen (the beacon canvas is white with a dark header). 0.1.0 started the radio in the UI task, so a hanging step froze the last frame; `esp_hosted_connect_to_slave()`'s result was ignored; `esp_hosted_bt_controller_init()` fails at once while ESP-Hosted has not reported the link up (`check_transport_up`, `esp_hosted_api.c`); `nimble_port_init()` aborts the program (`ESP_ERROR_CHECK` in `ble_transport_ll_init`, `vhci_drv.c`) if the transport fails, which restarts the badge. The exact cause on that badge is **not known** without its serial log. 0.1.1 runs every step in a task with its result on screen, retries the controller init while the link comes up, and leaves a trace for a crash. | PARTLY VERIFIED (source); cause UNVERIFIED |
| Bluetooth OFF / ON at run time | `nimble_port_stop()` (ends connections, advertising, scanning; waits for the host task), `nimble_port_deinit()`, `esp_hosted_bt_controller_disable()`, `esp_hosted_bt_controller_deinit(false)` (RPCs to the C6, `rpc_wrap.c`); ON again re-initialises; `ble_gatts_init()` runs in `ble_hs_init()`, so GATT services are registered afresh. The ESP-Hosted link (also WiFi) stays up. | VERIFIED (source); UNVERIFIED on hardware |
| Advertising confirmation | `ble_gap_adv_active()` (atomic read of NimBLE's state, `ble_gap.c`), read every 0.5 s by the beacon. | VERIFIED (source) |
| Proximity | `ble_gap_conn_rssi()` per connected painter (HCI Read RSSI). Listening (passive) scanners send nothing and cannot be detected. No GPS or other position source on the badge. | VERIFIED (source) |

## USB / installer

| Item | Finding | Status |
| --- | --- | --- |
| USB ports | Side USB-C: CH340 USB-UART on the P4's UART0 with DTR/RTS auto-reset (ROM download mode). Bottom USB-C: charger, and through a switch either the P4's USB or the C6's USB-Serial/JTAG. The C6 is not reachable from the side port. | VERIFIED (source: README, `docs/js/flasher.js`) |
| Web Serial suitability | The why2025-tanmatsu web flasher installs apps with esptool-js over Web Serial at 115200 baud through the stub. | VERIFIED (source) |
| WebUSB | Not needed. | — |
| Mass storage | None found. SD card via a card reader works instead. | VERIFIED (source) |
| Existing app-transfer protocols | (1) esptool-js AppFS write (web flasher), (2) BadgeLink over the serial port (launcher mode), (3) SD card `/apps`. | VERIFIED (source) |
| Safe non-firmware app install route | Only inside the AppFS partition (required at exactly 0x420000, 8 MB): app data into pages free before the install (never the installed CPC's pages), then one metadata copy, the one not in use (A/B, serial + CRC32: atomic). Partition table MD5 and structure checked; damaged or unreadable app list refused unless the area is fully erased; every read confirmed with the badge's own `flashMd5sum`; full write plan validated before writing; badge re-checked unchanged right before writing; each written region verified afterwards. | VERIFIED (tested in simulation: real partition table and empty AppFS image; install, update, remove; 78 interruption points; USB loss; corrupt metadata, bad reads, damaged/foreign partition tables; images read back with the AppFS project's own `appfs.py`, also a fragmented page chain; nothing outside AppFS ever changed) |
| AppFS format vs launcher | Magic `AppFsDsc`, 2 metadata copies, 128-byte descriptors, 48-byte name (`components/appfs/src/appfs.c:100-119`), same as `cpc-installer/js/appfs.js`; launcher re-initialises an app list it cannot read (`appfs.c:592-593`), so a refused read is never a badge-side problem. | VERIFIED (source + reference reader) |
| Browser/OS combinations tested | Page in headless Chrome (Linux): published build checked against its manifest, tampered manifest refused, own builds of the right/wrong version and damaged builds, confirmation panel, SD ZIP; no JavaScript errors. **No real serial port tested.** | PARTLY VERIFIED |

## Safety

- No system firmware was modified. Badges were connected for the read-only checksum test (`hwtest.html`, every
  flash write and erase command blocked) and, by the owner, for installing CPC 0.1.0 into AppFS.
- The installer never writes the bootloader, partition table, launcher, NVS, `/int`, the C6 or other apps; no
  erase-all (`cpc-installer/js/plan.js`, tests in `cpc-installer/test/`).
- The badge app never calls flash, OTA, AppFS, erase or WiFi-configuration functions; at run time it writes only
  its own NVS namespace `cpc`, files under `/int/cpc` and, on the explicit beacon menu action, `/sd/cpc/*.cpcz`
  (card mounted, never formatted); checked by `cpc-installer/test/release.test.mjs`. It only reads the C6
  firmware version and enables / disables the BLE controller the C6 already offers (its RPCs); nothing on the C6
  is written.
- Recovery: an interrupted install or update leaves the previous state (the app list switches last; the
  installed CPC is never written during an update). Run the install again. If the launcher itself is broken (not
  caused by CPC), the why2025-tanmatsu web flasher's *First install* rewrites it; the official BadgeVMS flasher
  restores the original firmware.

## Proven so far vs. tested on hardware

| Area | Proven in source / simulation | Tested on a WHY2025 badge |
| --- | --- | --- |
| Installer writes only AppFS, keeps other apps, survives interruptions | yes (simulation, reference reader) | no |
| Web Serial connection, esptool stub, `flashMd5sum` on the badge | esptool-js 0.7.1 source checked (command 0x13, stub answer 16 bytes → 32 hex, ESP32-P4 stubs for revision < 3.0 and ≥ 3.0); every failure mode simulated at every call site (`test/md5check.test.mjs`); read-only test page (`hwtest.html`) | partly: `hwtest.html` run by the owner on a WHY2025 badge (P4 revision 100, stub running): partition table, AppFS metadata, ota_0, ota_1 and 1 MB AppFS checksums matched; the bootloader-start checksum once timed out at esptool's 3 s minimum (now 8 s, re-test pending) |
| App metadata and image accepted by the launcher | yes (source, 35 real images) | no |
| Badge app builds with ESP-IDF v6.0.2 | headers compile with `-Werror` | 0.1.0: yes (owner); 0.1.1: not yet |
| Display, keyboard, storage via badge-bsp | yes (source) | no |
| BLE through the ESP32-C6 (ESP-Hosted VHCI + NimBLE) | partly (source, example) | partly: 0.1.0 painter scanned; beacon showed a blue screen; no two-badge link yet |

## `flashMd5sum` (the badge's own flash checksum)

The installer trusts no flash read and no write without the badge confirming it with esptool's `flashMd5sum`
(`SPI_FLASH_MD5`, command 0x13). Where it is used (`cpc-installer/js/flashio.js`, `session.js`):

| Call | When | On failure |
| --- | --- | --- |
| `verifiedRead` → `badgeMd5` | partition table, AppFS metadata, header of an installed CPC (before writing); app list read back (after) | a wrong checksum or short read is read again (2×); everything else stops at once |
| `unchanged` → `badgeMd5` | AppFS metadata, right before writing | `BADGE_CHANGED`, nothing written |
| `verifyWritten` → `badgeMd5` | every written region, after writing | `VERIFY_FAILED` |
| esptool-js `writeFlash` (`calculateMD5Hash`) | after each region inside the write | write stops; app list is the last region, so an earlier failure leaves the old list in force |

Strict rules (no fallback that continues):

- esptool's flasher stub must be running (`IS_STUB`). esptool-js falls back to ROM mode silently when it has no
  stub for a chip; then `readFlash` (0xD2, stub-only) cannot work and the MD5 answer has another format. The
  installer stops with `MD5_NO_STUB` before the first read. Missing `flashMd5sum`/`readFlash`: `MD5_UNSUPPORTED`.
- The answer must be exactly 32 lowercase hex characters (what esptool-js returns in stub mode); anything else
  (ROM format, upper case, short, empty, not a string): `MD5_BAD_ANSWER`.
- esptool errors (USB lost, `Timeout`, invalid response, ESPError): `MD5_FAILED`, with the original error kept.
- Timeouts: esptool-js 0.7.1 gives a checksum request `timeoutPerMb(MD5_TIMEOUT_PER_MB = 8000, size)`, with a
  hard-coded minimum of 3000 ms. On a WHY2025 badge (P4 revision 100, stub) the 4 KB bootloader checksum once failed
  after 3011 ms ("Serial data stream stopped": no byte within 3 s) while the next request matched. The installer and
  the hardware test now raise that minimum to 8000 ms for checksum requests only (`useMd5Timeout`, also for the
  checks esptool makes inside `writeFlash`); other esptool timeouts are unchanged. On top of that the installer gives
  up after 2 × esptool's limit + 5 s (`MD5_TIMEOUT`). Waiting longer accepts nothing extra: answers are still
  checked in full, a late answer after 8 s is `MD5_FAILED`.
  A second badge run (same day) failed on ota_0 request 1 after 3009 ms with the bootloader passing. In the current
  code every request goes through the wrapper on one loader (tested per request, ota_0 and bootloader alike). The
  `hwtest.js` of the earlier download never applies the wrapper and still links against the new `flashio.js`; run
  next to it, it reproduces that report exactly (3000 ms for every 4–64 KB request, 8389 ms only for 1 MB, which is
  why the 1 MB check always passed). Likely cause: a stale `hwtest.js` in the browser. Temporary per-request
  diagnostics (`[md5 #n]` log lines and `diagnostics` in the JSON: region, address, request 1/2, esptool timeout
  configured and actually sent, own timeout, start/end) and a code-id check across `hwtest_page.js`, `hwtest.js` and
  `flashio.js` (mixed versions: the test refuses to start) confirm this on the next run.
- 250 ms pause after each flash read, before the checksum request: esptool-js's `readFlash` returns when the data
  is in and does not read the 16-byte MD5 packet the stub sends after it (Python esptool reads it). The pause lets
  that packet arrive so the next command's input flush drops it; without it the packet can arrive during the
  checksum request (tested: a packet split around the flush breaks the request; it then stops, never passes).
- Requests outside the 16 MB flash are refused before reaching esptool (`MD5_BAD_RANGE`).
- Before writing, every such failure means nothing was written; `test/md5check.test.mjs` injects 14 failure
  modes at every checksum call of a fresh install, an update and a removal and checks that `writeFlash` and erase
  were never called and the flash is byte-identical. After writing, the message no longer says "nothing was
  written" and gives the recovery steps.
- ESP32-P4 stub choice in esptool-js 0.7.1: chip revision < 300 (v3.0) → `esp32p4-rev1` stub, otherwise
  `esp32p4`. The owner's WHY2025 badge reports revision 100 (v1.0), so `esp32p4-rev1`; it loaded and ran.

**Read-only hardware test** (`cpc-installer/hwtest.html`, logic in `js/hwtest.js`, guard in `js/readonly.js`):
connects, loads esptool's stub into RAM, then only reads. It compares the MD5 of data read over USB with the
badge's MD5 (twice each) for the partition table, bootloader start, AppFS metadata (64 KB) and the first 4 KB of
each app partition; checks that different contents give different answers; and times the badge's MD5 of 1 MB of
AppFS twice. A guard wraps esptool-js's single command function: during connecting only sync, register access,
security info, RAM download (stub) and the flash ID read (SPI 0x9F) pass; after connecting only READ_FLASH (0xD2),
SPI_FLASH_MD5 (0x13) and register reads. Flash write, deflate-write, erase, SPI attach/parameter and run-user-code
commands, and esptool's write/erase methods, are blocked in every phase before anything reaches the port (tested
with the real esptool-js loader and a fake port: nothing is sent). Result PASS/FAIL plus a downloadable JSON.

## Hardware tests still to do

In this order; details in `docs/TEST_PLAN.md`:

0. `hwtest.html` (read-only, linked from the installer's top and *Before you start*) on both badges: PASS; note chip
   revision, stub used, MD5 time for 1 MB. Run it several times: the bootloader-start checksum failure seen once
   with the 3 s limit must not return with 8 s. Only after a PASS is any writing test worthwhile.
1. `make release` with ESP-IDF v6.0.2: build succeeds, image check and version check pass; note SHA-256 and size.
2. Installer *Check badge* on a badge with the launcher: partition table and app list read and verified.
3. Install 0.1.1 over 0.1.0 on a badge with other apps; confirm (update, revision 1 → 2); the launcher lists CPC
   and the other apps still start.
4. Pull the cable during an install once on purpose; re-run; everything intact.
5. Start CPC: start screen shows "CPC 0.1.1 (revision 2)"; keys (F2, F3 new), display, Setup.
6. Beacon role (0.1.1): Beacon Status reaches Service ACTIVE / Advertising ACTIVE; or note the failed step and
   error, with a serial log (`idf.py monitor`).
7. Two badges: discovery, authentication, drawing both ways, reconnect, power cut on the beacon; the painter's
   states in order (TEST_PLAN section 6).
8. Bluetooth OFF / ON on both roles without restarting CPC.
9. Export saved drawing to SD card and view it in *Current Drawing Status*.
10. Update to a later revision and *Remove CPC*.

## Unresolved questions (in order of risk)

1. Why did the beacon badge show a blue screen with 0.1.0, while BLE came up on the painter badge? (0.1.1's
   Beacon Status screen and a serial log answer it.) Does BLE come up on both badges with 0.1.1?
2. Can the controller do central + peripheral connections at the CPC message rates (one write per pixel)?
3. Exact key codes of the WHY2025 keyboard for `,` `.` `#` `[` `]` in the BSP's character events.
4. RSSI behaviour with the badge worn on the body (thresholds in `cpc-core` are first guesses).
5. Whether the official launcher app repository should list CPC later (`metadata.json` is ready for it).
