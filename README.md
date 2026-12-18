# Chaos Paint Canvas (CPC) 0.1.1

Collaborative, location-based pixel art for the **WHY2025 badge** running the **Tanmatsu launcher**. One app for
every badge: at start you pick **Painter** or **Beacon**. A beacon advertises its zone (e.g. `D2`) over Bluetooth
LE and is the authority for that zone's canvas; painters nearby authenticate silently, download the canvas and
draw. Every pixel is validated, numbered and acknowledged by the beacon and appears on every connected badge.

![start screen](docs/screens/role.png) ![painter](docs/screens/painter.png)

(Rendered on a PC by `make preview` from the badge's own drawing code.)

**Release:** version **0.1.1**, revision **2** (in preparation; 0.1.0 revision 1 is the current stable release).
Version and revision live in one file, `release.json`; everything else is derived from it (`docs/RELEASING.md`).
The revision is 2 and not 1 because every build installed on a badge gets the next revision (0.1.0 was 1).

**Read first:** `HARDWARE_COMPATIBILITY.md` says what is verified in source and what still has to be tested on a
badge. **The 0.1.1 changes have not run on real hardware yet.**

### New in 0.1.1

- **Bluetooth screen** (F2, or `B` on the start screen): Bluetooth ON / OFF that switches the real subsystem (NimBLE
  host and the C6's BLE controller), subsystem state (Enabled / Disabled / Unavailable / Starting / Stopping), the
  step that is running or failed with its error code, BLE address, C6 radio firmware version, retry.
- **Beacon Status screen** (the beacon starts on it; F3 from the canvas): service STARTING / ACTIVE / FAILED,
  ACTIVE only after the BLE stack confirms advertising; beacon ID, host badge, zone as location, connected
  painters with their measured signal, last status check, retry.
- **Painter diagnosis** in the header and on the Bluetooth screen: Bluetooth unavailable / off / starting, scanner
  unavailable, not authorized by the beacon, no beacon, only beacons of another venue, beacon detected (and why it
  is not connected yet), connecting, authorizing, ready. "Not authorized" now only means that a beacon refused.
- The radio starts in its own task: the screen never freezes on a hanging step, and the next start shows where a
  crashed or hung start stopped.
- **Export saved drawing to SD card** (beacon menu) and the installer's read-only **Current Drawing Status**.
- Installer: **Hardware Test (read-only)** link (new tab), serial-port diagnosis (permission, port in use, wrong
  port, no Web Serial) with the Debian commands shown, never run.

![beacon status](docs/screens/beacon_status_active.png) ![bluetooth](docs/screens/bluetooth_painter.png)

## What 0.1.1 contains

| Part | Folder | State |
| --- | --- | --- |
| CPC core: canvas, 24-bit colour, events, beacon authority, authentication, discovery | `cpc-core/` | 608 desktop checks, ASan/UBSan clean |
| Badge app (both roles, one binary) | `cpc-badge-app/` | compiles against the real ESP-IDF/NimBLE/ESP-Hosted/BSP headers with `-Werror`; Bluetooth state machine 193 desktop checks; **ESP-IDF build and hardware run of 0.1.1 still to do** |
| Local USB web installer (install, update, check, remove, SD-card ZIP) | `cpc-installer/` | tested against simulated badge flash, the AppFS reference reader and in Chrome; **not yet against a real badge** |
| Spectator website, relay, venue tooling | — | later phases (`IMPLEMENTATION_PLAN.md` 5–7) |

## Before you start: the badge needs the Tanmatsu launcher

A WHY2025 badge from the camp runs **BadgeVMS**. CPC is an app for the **Tanmatsu launcher** (ported to the badge
by [sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu)). If your badge does not show the
Tanmatsu launcher, install it with that project's web flasher (*First install*). That is a system firmware change
made by that project, not by CPC. CPC's installer checks for the launcher's exact app-storage layout and refuses
to write without it.

## Build the badge app on Debian

ESP-IDF **v6.0.2** with the WHY2025 PSRAM patch is required (the same as every WHY2025 launcher app).

```sh
# Debian 12 (bookworm) or newer: ESP-IDF's prerequisites, plus a C compiler and Node.js for the tests
sudo apt-get install git wget flex bison gperf python3 python3-pip python3-venv cmake ninja-build ccache \
                     libffi-dev libssl-dev dfu-util libusb-1.0-0 build-essential nodejs

cd <project folder>
git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf   # no spaces in this path
./esp-idf/install.sh esp32p4
tools/get_deps.sh                                             # WHY2025 badge-bsp etc., pinned commits
third_party/why2025-tanmatsu/tools/patch_esp_idf.sh "$PWD/esp-idf"
make release            # build + checks + package into the installer
```

`make release` runs `tools/build_badge.sh` (build, size limit, image check, version check against `release.json`)
and then `tools/package_release.py` (writes the installer's release files). Results:

| File | What |
| --- | --- |
| `cpc-badge-app/build/why2025/application.bin` | the built app |
| `cpc-installer/firmware/cpc-why2025.bin` | the same app, as published by the installer |
| `cpc-installer/firmware/manifest.json` | version, revision, size, SHA-256, MD5, date, commit |
| `cpc-installer/firmware/metadata.json` | the launcher's app metadata (also used for the SD-card ZIP) |

Espressif's documentation asks for an ESP-IDF install path without spaces; the project itself may live anywhere.
Alternatively, push the repository to GitHub: `.github/workflows/build.yml` runs all tests, builds in Espressif's
`v6.0.2` container and publishes the installer with the build on GitHub Pages.

## Start the local web installer

```sh
python3 -m http.server -d cpc-installer 8000
```

Open <http://localhost:8000> in **Chrome or Edge** (Web Serial; Firefox and Safari cannot). The page shows which
release it is for and whether a published build is present.

## Connect the badge over USB

Use a USB-C **data** cable in the USB-C port on the badge's **side** (a CH340 serial port; the bottom port is for
charging). Switch the badge on, click *Choose serial port* and pick *USB Serial* / *CH340*.

When the port cannot be used, the page says which case it is, as far as the browser can tell: no Web Serial,
page not on localhost, no port chosen (badge not visible: cable, side port, brltty), port already open in this
browser, port could not be opened, or port opened but no badge answered. On Linux a port that cannot be opened is
usually a permission problem (or another program holding it); the page then shows these commands, and never runs
anything itself:

```sh
sudo usermod -aG dialout "$USER"     # permanent: log out completely, log in, run `groups`, check for dialout
sudo setfacl -m u:"$USER":rw /dev/ttyUSB0   # immediate, until the badge is unplugged (or /dev/ttyACM0)
```

## What the installer writes, and what stays

Only the CPC app and its entry in the launcher's app list, inside the AppFS partition **0x420000–0xC1FFFF**:

1. the app into **free** pages of app storage (never into a page of another app, and on an update never into the
   pages of the installed CPC);
2. last, the app list, into the **copy that is not in use** (AppFS keeps two copies with a serial number and CRC32;
   the newest valid one counts, so this step is atomic).

**Never written:** bootloader, partition table, Tanmatsu launcher, NVS (WiFi networks), `/int` user files, the
ESP32-C6 radio firmware, other apps. There is no erase-all and no firmware flashing. Enforced in code
(`cpc-installer/js/plan.js`) and covered by the tests.

Before anything is written, the installer:

- reads the partition table and checks its MD5 and structure, and requires AppFS at exactly 0x420000, 8 MB;
- reads the app list and accepts it only when valid (or when the whole area is erased); damaged or unreadable →
  refused, because treating it as empty would make the badge forget its other apps;
- has every read confirmed by the badge's own MD5 of the same flash (`flashMd5sum`);
- checks the app: ESP32-P4 header, size, structure, checksum, built-in SHA-256, version; for a published build
  also size, SHA-256 and MD5 from `manifest.json`;
- checks there is room without touching the installed CPC, and that no other copy of CPC exists under another name;
- shows a **confirmation** with installed and new version and revision, space needed, the apps that stay and the
  exact flash regions; you confirm or cancel;
- checks that the badge did not change since it was read.

After writing, esptool compares each region's MD5, and the installer independently checks every region and reads
the app list back. The badge then restarts into the launcher: *Apps → Chaos Paint Canvas*.

## Updates, interruptions and recovery

- **Update**: the same button. The new version goes into free pages; the installed one stays intact and is used
  until the app list switches over at the very end. Without enough free room for both, the installer refuses and
  says what to do (remove an app you do not need, or remove CPC first).
- **Interrupted** (cable pulled, tab closed, power): the page warns before closing during a write and, when the
  connection is lost, says so with the steps. Reconnect, choose the port, click *Install* again: that is safe.
  Until the app list switches, the badge keeps its previous state (old CPC, all other apps); the tests interrupt
  installs and updates at 39 points each and check exactly that, and that the re-run completes.
- **Remove**: *Remove CPC* changes only the app list. Saved artwork in `/int/cpc` stays.
- **SD card** (no USB): *Download ZIP for the SD card*, unpack in the card's top folder. If CPC is already in app
  storage, the launcher keeps using that copy; remove it first or update over USB.

## Try it with two badges

1. Badge A → CPC → `2` **Beacon**. The Beacon Status screen follows the start step by step; wait for
   **Service: ACTIVE** and **Advertising: ACTIVE**. `C` opens the canvas (header `D2  BEACON ACTIVE  painters 0`).
2. Badge B → CPC → `1` **Painter**: `Bluetooth starting` → `scanning: no beacon` → `beacon detected` →
   `connecting` → `authorizing` → `ready`. F2 shows the details (scanner, authorization, beacons heard).
3. Draw on either badge; both screens update. Small hollow squares mark pixels not yet confirmed by the beacon.
4. If it stops somewhere, the screens name the step and the error. For a crash or a frozen screen, the serial log
   tells the cause: `idf.py -p /dev/ttyUSB0 monitor` in `cpc-badge-app` (same ESP-IDF environment as the build).

| Key | Canvas |
| --- | --- |
| Arrows (Shift: 4 cells, hold to repeat) | Move the cursor |
| Space / Enter | Paint |
| Backspace | Erase |
| Tab, `.` `]` / Shift+Tab, `,` `[` | Next / previous colour |
| `#` | Type a colour `#RRGGBB` (preview, Enter) |
| `C` | Cycle recent custom colours |
| `P` | Pen down: moving paints |
| `E` | Eraser on/off |
| F1 (yellow cross), Esc, `M` | Menu: eraser, choose beacon, selection mode, preferred beacon, resync, Bluetooth, status, export, exit |
| F2 (triangle) | Bluetooth screen: ON / OFF, status, errors, retry |
| F3 (square), beacon | Beacon Status screen |

On the start screen `S` opens Setup (venue ID, passphrase, beacon zone, nickname, selection mode); both badges
must share venue ID and passphrase (defaults `home` / `cpc-home-test`). The start screen shows the CPC version.
`docs/TEST_PLAN.md` is the checklist for the first hardware test.

## Tests

From the project root (any folder name, spaces included):

```sh
make test               # everything below except syntax
make test-release       # release.json is the only version source; packaging and its refusals (Python)
make test-core          # core: 608 checks, also under ASan/UBSan
make test-badge         # badge text-editor limits (69) and Bluetooth state machine (193), also under ASan/UBSan
make test-installer     # plan, 78 interruption points, session flow with a simulated badge, flashMd5sum
                        # failure modes at every call site, read-only hardware test guard, serial-port
                        # diagnosis, drawing snapshots against cpc-core, binaries
make test-appfs         # written AppFS images read back by the AppFS project's own reader
make test-pages         # installer pages in headless Chromium (Python playwright + Chrome/Chromium; skipped
                        # with a note if missing): no module errors, buttons reach their handlers, hardware
                        # test link in a new tab, serial diagnosis, read-only drawing view
make preview            # renders the badge screens to tools/out/
make syntax             # badge sources compiled against the real headers (downloads ~100 MB once)
```

## Read-only hardware check before the first install

`cpc-installer/hwtest.html` (open it from the same local server, e.g. `http://localhost:8000/hwtest.html`) checks
whether the badge's own flash checksums (`flashMd5sum`), which the installer depends on, work on your badge. It
only reads flash; every write and erase command is blocked in the page. Run it first; install only after a PASS.

## Current Drawing Status (read-only)

The installer page shows a beacon's **last saved drawing**. On the beacon: *F1 menu → Export saved drawing to SD
card* copies the saved snapshot (`/int/cpc/<venue>_<zone>.bin`, saved every 10 s while something changes; not the
live canvas) to `/sd/cpc/<venue>_<zone>.cpcz` after checking its CRC32; the card is only mounted, never formatted.
Open that file under *Current Drawing Status*: the page checks the format and CRC32 and draws the whole canvas,
with zone, sequence number and number of drawn cells. It never connects to the badge and never writes anything.

Reading the saved file straight from the badge over USB is not available: `/int` is a FAT file system behind
ESP-IDF's wear levelling in the `locfd` partition (4 MB); a safe reader would need the wear-levelling map and at
115200 baud a full read takes minutes. Follow-up, not in 0.1.1.

## What has been tested on hardware

By the owner on a WHY2025 badge with 0.1.0: the build, the install, and the read-only checksum test. 0.1.1 has not
run on hardware. Reported with 0.1.0: the beacon showed a blue screen on one badge; the other badge showed
`scanning` + `not authorized`. See `HARDWARE_COMPATIBILITY.md` for what that means and what to test.

## Known limitations

- The 0.1.1 ESP-IDF build has not been run where it was prepared (ESP-IDF's downloads were unreachable); run
  `make release` locally.
- Bluetooth LE between two badges, Bluetooth OFF/ON (stopping and restarting the C6's controller over ESP-Hosted)
  and the SD export: untested on hardware.
- No physical location source (no GPS): the beacon's location is its configured zone; signal strength (RSSI) is
  shown as measured, never as a distance. Painters that only listen cannot be seen by a beacon (BLE scanning is
  passive); connected painters are listed.
- There is no operating-system "scan permission" on the badge: "not authorized" means a CPC beacon refused the
  badge's venue credentials.
- The credential scheme is for home tests (`docs/SECURITY.md`); change the default passphrase for anything else.
- One zone per beacon; no spectator website or relay yet.
- Web Serial only in Chrome/Edge on desktop.

## Repository

```
release.json       the release version and revision (the only place)
cpc-core/          hardware-independent C core + tests
cpc-badge-app/     ESP-IDF app: main/, sdkconfigs/, metadata/, test/ (desktop tests of portable parts)
cpc-installer/     static website: index.html, js/ (installer, plan, session, checks), test/
tools/             build_badge.sh, package_release.py, release.py, esp_image.py, get_deps.sh, syntax_check.sh, preview
docs/              APP_IDENTITY.md, BLE_GATT.md, RELEASING.md, SECURITY.md, TEST_PLAN.md
*.md (root)        the project brief (CLAUDE.md, IMPLEMENTATION_PLAN.md, …), HARDWARE_COMPATIBILITY.md, CHANGELOG.md
```
