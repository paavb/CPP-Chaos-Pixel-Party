# Installing Chaos Pixel Party (CPP)

> Experimental software, developed with the assistance of AI tools; not comprehensively tested or independently
> audited. Functionality, compatibility and reliability are not guaranteed.

This guide covers a first install. To update from Chaos Paint Canvas (CPC) 0.1.x or an earlier CPP, read
`UPDATE_GUIDE.md`; the steps are the same, plus what to check.

## What you need

- A **WHY2025 badge** running the **Tanmatsu launcher** (see step 1).
- A **USB-C data cable** (some cables only charge).
- **Chrome or Edge** on a desktop or laptop (Web Serial; Firefox and Safari cannot).
- To build the firmware yourself: **Debian 12** or newer (other Linux distributions work similarly).

## 1. Check that the badge runs the Tanmatsu launcher

A badge as it came from WHY2025 runs **BadgeVMS**. CPP is an app for the **Tanmatsu launcher**, ported to the badge by
[sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu). If your badge does not show the Tanmatsu
launcher, install it with that project's web flasher (*First install*). That is a system firmware change made by
that project, not by CPP. CPP's flasher checks for the launcher's exact app-storage layout and refuses to write
without it.

## 2. Get the firmware

Choose one.

**a. Published build (easiest).** When the project is on GitHub with Pages enabled, every push to `main` builds the
firmware in Espressif's ESP-IDF v6.0.2 container and publishes the web flasher together with that build. Open the
project's GitHub Pages address and continue with step 3. The page says which release it is for and whether a
published build is present.

**b. Build it yourself on Debian.** ESP-IDF **v6.0.2** with the WHY2025 PSRAM patch is required (the same as every
WHY2025 launcher app).

Ninja is required (`make release` refuses to build without it): CMake's make generator breaks on folder paths
with spaces, such as `.../Dev AI/...`.

```sh
# ESP-IDF's prerequisites (ninja-build included), plus a C compiler and Node.js for the tests
sudo apt-get install git wget flex bison gperf python3 python3-pip python3-venv cmake ninja-build ccache \
                     libffi-dev libssl-dev dfu-util libusb-1.0-0 build-essential nodejs

cd <project folder>
git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf   # no spaces in this path
./esp-idf/install.sh esp32p4
tools/get_deps.sh                                             # WHY2025 badge-bsp etc., pinned commits
third_party/why2025-tanmatsu/tools/patch_esp_idf.sh "$PWD/esp-idf"
. ./esp-idf/export.sh
make test               # desktop tests first: all must pass
make release            # build + checks + package into the web flasher
```

`make release` builds (`tools/build_badge.sh`: size limit, image check, version check against `release.json`) and
packages (`tools/package_release.py`). Results:

| File | What |
| --- | --- |
| `cpc-badge-app/build/why2025/application.bin` | the built app |
| `cpc-installer/firmware/cpc-why2025.bin` | the same app, as published by the flasher |
| `cpc-installer/firmware/manifest.json` | version, revision, size, SHA-256, MD5, date, commit |
| `cpc-installer/firmware/metadata.json` | the launcher's app metadata (also used for the SD-card ZIP) |

Write down the SHA-256 and size that `make release` prints: they belong in the release notes and
`HARDWARE_TEST_REPORT.md`.

Then start the flasher locally:

```sh
python3 -m http.server -d cpc-installer 8000
```

and open <http://localhost:8000> in Chrome or Edge. (Web Serial only works on `localhost` or HTTPS, not from a file.)

## 3. Connect the badge

Use the USB-C port on the badge's **side** (a CH340 serial port; the bottom port is for charging). Switch the badge
on, click *Choose serial port* and pick *USB Serial* / *CH340*.

If the port cannot be used, the page says which case it is: no Web Serial, page not on localhost/HTTPS, no port
chosen (badge not visible: cable, side port, brltty), port already open in this browser, port could not be opened,
or port opened but no badge answered. On Linux a port that cannot be opened is usually a permission problem; the
page then shows these commands (it never runs anything itself):

```sh
sudo usermod -aG dialout "$USER"            # permanent: log out completely, log in, check with `groups`
sudo setfacl -m u:"$USER":rw /dev/ttyUSB0   # immediate, until the badge is unplugged (or /dev/ttyACM0)
```

## 4. Recommended first time: the read-only hardware test

Click *Hardware Test (read-only)* at the top (or open `hwtest.html`). It checks that the badge's own flash
checksums work, which the flasher relies on. It only reads; every write and erase command is blocked in the page.
Install only after a **PASS**. Download the JSON report; it helps with any problem report.

## 5. Install

1. *Use the published build*, or choose your own `cpc-badge-app/build/why2025/application.bin`. The page checks the
   app (ESP32-P4 header, size, structure, checksum, built-in SHA-256, version; for a published build also the
   manifest's size, SHA-256 and MD5).
2. *Check badge* (optional) lists the installed apps and free space. Nothing is written.
3. *Install or update CPP*. Before writing, the flasher:
   - reads the partition table, checks its MD5 and structure, and requires AppFS at exactly 0x420000, 8 MB;
   - reads the app list and accepts it only when valid; a damaged or unreadable list is refused;
   - has every read confirmed by the badge's own MD5 (`flashMd5sum`);
   - checks there is room without touching an installed copy, and that no other copy of CPP/CPC exists under
     another name;
   - shows a **confirmation**: installed and new version and revision, space needed, the apps that stay and the
     exact flash regions. Confirm or cancel.
4. After writing, every region's MD5 is compared and the app list is read back. The badge restarts into the
   launcher: *Apps → Chaos Pixel Party*.

## What the flasher writes, and what stays

Only the CPP app and its entry in the launcher's app list, inside the AppFS partition **0x420000–0xC1FFFF**:

1. the app into **free** pages of app storage (never into pages of another app, and on an update never into the
   pages of the installed copy);
2. last, the app list, into the **copy that is not in use** (AppFS keeps two copies with a serial number and
   CRC32; the newest valid one counts, so this step is atomic).

**Never written:** bootloader, partition table, Tanmatsu launcher, NVS (WiFi networks), `/int` user files, the
ESP32-C6 radio firmware, other apps. There is no erase-all. Enforced in `cpc-installer/js/plan.js` (`validatePlan`:
every write inside AppFS, no overlaps, only free pages, the app list last and into the inactive copy) and covered by
the tests, including interrupting installs and updates at every write.

## Without USB: SD card

*Download ZIP for the SD card*, unpack it in the card's top folder (it creates `apps/io.github.chaospaintcanvas.cpc/`),
insert the card, start the app from the launcher. If CPP or CPC is already in app storage, the launcher keeps
starting that copy: remove it first (launcher or *Remove CPP*) or update over USB.

## Uninstall

*Remove CPP* changes only the app list. Saved settings (NVS namespace `cpc`) and artwork (`/int/cpc`) stay on the badge, so a
later install finds them again.

## If something goes wrong

- **Connection lost while writing** (cable, tab closed, power): reconnect, choose the port, click *Install* again.
  Until the app list switches over, the badge keeps its previous state.
- **"Not enough room"**: an update needs room for both copies for a moment. Remove an app you do not need, or remove
  CPP first (the update then becomes a new install; settings and drawings stay).
- **"Already installed under another name"**: a copy under another slug exists. Remove it in the launcher first.
- **Checksum timeouts**: run the read-only hardware test and keep its JSON.
- Anything else: `USER_MANUAL.md` → Troubleshooting, and open an issue with the flasher log.
