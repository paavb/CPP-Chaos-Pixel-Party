# Building, releasing and installing Chaos Pixel Party (CPP)

The one guide for developing, building, releasing, installing and publishing CPP, the app for the WHY2025 badge
(ESP32-P4 application processor, ESP32-C6 radio) running the Tanmatsu launcher. Worked example throughout:
**CPP 0.2.2, revision 1**.

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

Contents:

1. [Safety rules (read first)](#1-safety-rules-read-first)
2. [Versions and revisions](#2-versions-and-revisions)
3. [Development environment](#3-development-environment)
4. [Build and release procedure](#4-build-and-release-procedure)
5. [The web flasher](#5-the-web-flasher)
6. [Installing CPP on a badge](#6-installing-cpp-on-a-badge)
7. [Publishing on GitHub](#7-publishing-on-github)
8. [Checklist for a new version](#8-checklist-for-a-new-version)

New to this? `docs/BUILD_ENVIRONMENT.md` (Dutch) explains every tool and installs the build environment on Debian
step by step.

All commands are run from the **project root** (the folder that holds `release.json`, `Makefile`, `cpc-installer/`
and `tools/`) unless stated otherwise.

---

## 1. Safety rules (read first)

These rules hold for every build, every badge and every contributor.

- **Never use `idf.py flash`** for CPP, nor `idf.py app-flash`, `esptool.py write_flash` or any other generic ESP32
  flasher. They write a bootloader, a partition table and an app at fixed offsets over the Tanmatsu launcher's own.
- **Install CPP only through the existing AppFS / web flasher procedure** (`cpc-installer/`, section 6) or the SD
  card ZIP that the flasher produces.
- **Do not change the bootloader.**
- **Do not change the partition table.**
- **Do not change the Tanmatsu launcher.**
- **Do not change NVS / WiFi settings** of the launcher.
- **Do not change the ESP32-C6 radio firmware** (ESP-Hosted). CPP uses the C6 as it is.
- **Do not change `/int` user files** other than CPP's own (`/int/cpc`, written by the app itself).
- **Never overwrite or delete an existing release.** Every published or installed build keeps its files
  (`dist/cpp-<version>-rev<revision>/`, GitHub release assets). A fix is a new revision or a new version.
- On the published repository: never `git push --force`, `git reset --hard` on pushed history, moved or deleted
  tags.

The web flasher enforces the install rules in code (`cpc-installer/js/plan.js`, `validatePlan`): every write lies
inside the AppFS partition **0x420000–0xC1FFFF**, only into free pages, never into the pages of the installed copy,
and the app list last, into the copy that is not in use. The tests in `cpc-installer/test/` cover this, including
installs interrupted at every write.

---

## 2. Versions and revisions

### Two numbers, one source

CPP carries two numbers. Both live in **one file only**, `release.json` in the project root:

```json
{"version": "0.2.2", "revision": 1}
```

| | `version` | `revision` |
| --- | --- | --- |
| What | the application version, semantic `MAJOR.MINOR.PATCH` | the build number the Tanmatsu launcher and AppFS store with the installed app |
| Format | `0.2.2` | integer 1–65535 |
| Seen | start screen, flasher, release names, tags (`v0.2.2`) | start screen (`CPP 0.2.2 (revision 1)`), flasher confirmation, `metadata.json` |
| Says | *what* the app is | *which build* of that version |

`tools/release.py` is the only code that reads `release.json`; the other copies are generated:

| Consumer | How it gets the numbers |
| --- | --- |
| ESP-IDF build: `PROJECT_VER` in the image's `esp_app_desc_t`; `CPC_REVISION` for the start screen | `cpc-badge-app/CMakeLists.txt` reads `release.json` |
| `cpc-badge-app/metadata/metadata.json`, `cpc-installer/firmware/metadata.json` | `python3 tools/release.py sync` |
| `cpc-installer/package.json`, `cpc-installer/js/version.js` | `python3 tools/release.py sync` |
| `cpc-installer/firmware/manifest.json` (version, revision, size, MD5, SHA-256, date, commit) | `tools/package_release.py` during `make release` |
| Build check (image version = `release.json`) | `tools/build_badge.sh` |

`python3 tools/release.py check` (part of `make test`) fails when any copy differs. Never edit the generated files
by hand: change `release.json`, then run `python3 tools/release.py sync`.

### When the version changes

Use semantic versioning:

| Change | New version | Example |
| --- | --- | --- |
| Bug fix, no new behaviour, compatible protocol and saved data | **PATCH** +1 | 0.2.1 → **0.2.2** (Bluetooth start fix, error 262) |
| New feature, compatible | **MINOR** +1, PATCH to 0 | 0.2.2 → 0.3.0 |
| Incompatible protocol or data format | **MAJOR** +1 (from 1.0.0 on) | — |

### When only the revision changes

Raise **only the revision** when the same version is built again and that build is installed on a badge or
published, for example:

- a rebuild after a build-environment or configuration change (`sdkconfig`, ESP-IDF patch) with no source change
  to the app's behaviour;
- a test build that was installed and then needed a further fix before the version is announced.

History example: CPP 0.2.1 went through revisions up to **4** before 0.2.2 replaced it.

### Revision numbering restarts with a new version

From CPP 0.2.2 on, **the revision starts again at 1 for every new application version** (owner's decision,
2026-12-19):

| Release | version | revision |
| --- | --- | --- |
| previous | 0.2.1 | 4 |
| **this one** | **0.2.2** | **1** |
| a rebuild of 0.2.2 that is installed or published | 0.2.2 | 2 |
| next patch | 0.2.3 | 1 |

Within one version the revision only goes up and a number is never reused. Two consequences:

- **The flasher shows a downgrade.** Installing 0.2.2 rev 1 over 0.2.1 rev 4 shows *revision 4 → 1* with a
  downgrade note. That is expected; check the **version** line, which must say 0.2.2.
- **Launcher repository updates.** The launcher compares revisions when it updates apps from an app repository.
  Before CPP is offered through such a repository (`docs/TANMATSU_UPSTREAM_PLAN.md`), check how the launcher
  treats a lower revision with a higher version; until then, install through the web flasher.

The order of versions is therefore always read from the **version** first, then the revision.

### Changelog and release notes

| File | What goes in |
| --- | --- |
| `CHANGELOG.md` (root, the only changelog) | one section per version + revision, newest first: what changed for users, status (built / tested on hardware / published) |
| `docs/RELEASE_NOTES_<version>.md` | per version: what is new, build, the binary's size / SHA-256 / MD5, install, hardware check, rollback |
| `docs/DEVELOPMENT_HISTORY.md` | per version and revision: why, cause, files, tests, hardware tests, open points |
| `HARDWARE_TEST_REPORT.md` | the evidence: which build was tested on which hardware, by whom, with what result |
| `PROJECT_STATUS.md`, `README.md` | current version and status in one line |

Hashes come from `cpc-installer/firmware/manifest.json` after `make release`; never type them by hand.

### Existing releases are never overwritten

`make release` writes into `cpc-installer/firmware/`, which therefore always holds **one** build: the current
one. Before the next `make release`, copy the current build into its own folder:

```
dist/
  cpp-0.2.1-rev4/   cpc-why2025.bin  manifest.json  metadata.json  icon16/32/64.png  LICENSE
  cpp-0.2.2-rev1/   cpc-why2025.bin  manifest.json  metadata.json  icon16/32/64.png  LICENSE
```

Rules: one folder per version and revision, never edited after it was made, never deleted. `dist/` is not in Git
(`.gitignore`): published builds are attached to GitHub Releases (section 7), which are never re-uploaded either.

---

## 3. Development environment

### What is needed

| Tool | Used for | Notes |
| --- | --- | --- |
| Git | sources, `tools/get_deps.sh` | |
| Python 3 (3.8 or newer) | release scripts, tests, local web server | |
| GNU make, a C compiler (gcc or clang) | `make test`, core tests, previews | |
| Node.js 18 or newer | flasher tests (`cpc-installer/package.json`, `engines`) | |
| Bash | `tools/build_badge.sh`, `tools/get_deps.sh`, the ESP-IDF patch script | |
| **ESP-IDF v6.0.2** for target `esp32p4`, **with the WHY2025 PSRAM patch** | building the badge app | exactly this version, the same as every WHY2025 launcher app |
| **Ninja** | the ESP-IDF build | required: `tools/build_badge.sh` refuses to build without it (CMake's make generator breaks on folder paths with spaces) |
| Chrome or Edge (desktop) | the web flasher | Web Serial; Firefox and Safari cannot |
| USB-C **data** cable | connecting the badge | some cables only charge |
| optional: Python `playwright` | `make test-pages` | skipped with a note when missing |

`third_party/` (WHY2025 BSP and the Tanmatsu launcher sources at pinned commits) is fetched by `tools/get_deps.sh`
or automatically by `make test-installer` / `make release`. It is not in Git.

### Platforms

The build scripts are Bash scripts and GNU Makefiles, and ESP-IDF is activated with its `export.sh`. That gives
these real limits:

| Platform | Desktop tests and build | Web flasher |
| --- | --- | --- |
| **Linux** (Debian, Ubuntu, Fedora, Arch, …) | supported; this is how the project is developed (owner: Debian) and how CI runs (Ubuntu, `espressif/idf:v6.0.2`) | Chrome / Edge / Chromium |
| **macOS** | expected to work with the same commands (Homebrew tools; `build_badge.sh` already handles macOS `stat`); not tested by the project | Chrome / Edge |
| **Windows** | **use WSL2** (Ubuntu or Debian) for `make test` and `make release`: the scripts need Bash and ESP-IDF's `export.sh`; native PowerShell / `cmd` builds are not supported by these scripts | Chrome / Edge on Windows itself (the badge stays connected to Windows; the flasher only needs the browser) |

Debian is an example, not a requirement.

### One-time setup

**General steps** (every platform):

1. Install the tools from the table above.
2. Install ESP-IDF v6.0.2 for `esp32p4`, in a folder **without spaces** in its path.
3. Fetch the pinned WHY2025 sources: `tools/get_deps.sh`.
4. Apply the WHY2025 PSRAM patch to that ESP-IDF once.

**Linux (Debian / Ubuntu example):**

```sh
sudo apt-get install git wget flex bison gperf python3 python3-pip python3-venv cmake ninja-build ccache \
                     libffi-dev libssl-dev dfu-util libusb-1.0-0 build-essential nodejs

mkdir -p ~/esp && cd ~/esp
git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf-v6.0.2
./esp-idf-v6.0.2/install.sh esp32p4

cd "<project root>"
tools/get_deps.sh
third_party/why2025-tanmatsu/tools/patch_esp_idf.sh ~/esp/esp-idf-v6.0.2
```

Other distributions: install the same packages with their own package manager (`dnf`, `pacman`, …). Node.js from
the distribution must be 18 or newer (`node --version`).

**macOS:**

```sh
xcode-select --install
brew install git cmake ninja dfu-util ccache python node

mkdir -p ~/esp && cd ~/esp
git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf-v6.0.2
./esp-idf-v6.0.2/install.sh esp32p4

cd "<project root>"
tools/get_deps.sh
third_party/why2025-tanmatsu/tools/patch_esp_idf.sh ~/esp/esp-idf-v6.0.2
```

**Windows:** install WSL2 with Ubuntu or Debian (`wsl --install` in an administrator PowerShell), open the WSL
terminal and follow the Linux steps there. Keep the project inside the WSL file system (for example
`~/projects/CPP`), not under `/mnt/c/...`: builds there are much slower.

You can also put ESP-IDF inside the project as `./esp-idf` (that path is in `.gitignore`); `tools/build_badge.sh`
uses `$IDF_PATH` when it is set and `./esp-idf` otherwise.

### Every session: activate ESP-IDF and go to the project

Linux, macOS, WSL:

```sh
. ~/esp/esp-idf-v6.0.2/export.sh       # sets IDF_PATH and the tool paths for this terminal
cd "<project root>"                    # quotes: the path may contain spaces
python3 tools/release.py show          # prints: 0.2.2 1
```

`make test` does not need ESP-IDF; `make release` and `make syntax` do.

---

## 4. Build and release procedure

### 4.1 Set the version

Edit `release.json` (example: `{"version": "0.2.2", "revision": 1}`), then:

```sh
python3 tools/release.py sync      # writes both metadata.json files, package.json, js/version.js
python3 tools/release.py check     # "version 0.2.2 revision 1: all copies in step"
```

The release tests pin the version on purpose, so that a version change is a conscious one: update the pinned
values in `tools/test_release.py` (`test_current`) and `cpc-installer/test/release.test.mjs` (line
`release CPP 0.2.2, revision 1`).

### 4.2 Run the tests

```sh
make test
```

All suites must pass: release checks, core (also under ASan/UBSan), badge editor and Bluetooth state machine,
flasher (plan, interruptions, session flow against a simulated badge, checksum faults, read-only hardware test
guard, serial diagnosis, drawing snapshots, release and binary checks), AppFS images read back with the launcher's
own reader, flasher pages in headless Chromium, screen previews. Single suites: see `README.md` → *Tests*.

Optional, with ESP-IDF active: `make syntax` compiles every badge source against the real ESP-IDF, NimBLE,
ESP-Hosted and BSP headers with the 2048-byte stack-frame limit.

### 4.3 Keep the previous release

`make release` replaces `cpc-installer/firmware/`. If that folder holds a build that was installed or published
and has no `dist/` folder yet, copy it first (example from before 0.2.2):

```sh
python3 -c "import json; m=json.load(open('cpc-installer/firmware/manifest.json')); print(m['version'], m['revision'])"
# -> 0.2.1 4
mkdir dist/cpp-0.2.1-rev4                 # fails if it already exists: then it is already kept, do not touch it
cp cpc-installer/firmware/* dist/cpp-0.2.1-rev4/
```

### 4.4 Build the release

```sh
make release
```

This runs:

1. `tools/build_badge.sh`: fetches `third_party/` if needed, builds with
   `idf.py -G Ninja -B build/why2025 -DSDKCONFIG=sdkconfig_why2025 -DIDF_TARGET=esp32p4 build` (configuration
   from `cpc-badge-app/sdkconfigs/general`, `why2025`, `cpc`), checks size (below 50 × 64 KB, the AppFS bootloader
   limit), image structure and checksums (`tools/esp_image.py`) and that the image's version equals
   `release.json`. It only **builds**; it never flashes.
2. `tools/package_release.py`: validates the image again, then writes `cpc-installer/firmware/` through a
   temporary folder (all or nothing, `manifest.json` last).

### 4.5 Where the files are

| File | What |
| --- | --- |
| `cpc-badge-app/build/why2025/application.bin` | the built app (ESP-IDF output) |
| `cpc-installer/firmware/cpc-why2025.bin` | the same app, as the flasher publishes it |
| `cpc-installer/firmware/manifest.json` | version, revision, date, commit, file, size, MD5, SHA-256, notes |
| `cpc-installer/firmware/metadata.json` | the launcher's app metadata (name, version, revision, `appfs` type, executable) |
| `cpc-installer/firmware/icon16.png`, `icon32.png`, `icon64.png`, `LICENSE` | copied from `cpc-badge-app/metadata/` and the root |
| `cpc-badge-app/build/`, `sdkconfig_why2025`, `managed_components/`, `dependencies.lock` | build output, not in Git |

### 4.6 Check the result

```sh
cat cpc-installer/firmware/manifest.json
python3 tools/release.py check
```

Linux / WSL: `sha256sum cpc-installer/firmware/cpc-why2025.bin` and `md5sum …`.
macOS: `shasum -a 256 cpc-installer/firmware/cpc-why2025.bin` and `md5 …`.
Windows PowerShell: `Get-FileHash cpc-installer\firmware\cpc-why2025.bin -Algorithm SHA256` (and `-Algorithm MD5`).

Must hold: `version` and `revision` in `manifest.json` and `metadata.json` equal `release.json`; the binary's
size, SHA-256 and MD5 equal the manifest. The flasher checks the same again before it writes anything.

CPP 0.2.2 rev 1, as built by the owner (ESP-IDF 6.0.2, Debian, 2026-12-19):

```json
{
  "version": "0.2.2",
  "revision": 1,
  "date": "2026-12-19",
  "commit": "f13ca0f",
  "file": "cpc-why2025.bin",
  "size": 962512,
  "md5": "4da4b46966780a0a23315cd22aff5cb5",
  "sha256": "ba46107fea331bf2dcdb6d9ff854511ce87524f38997fa8d9e557ba349bbdfba",
  "notes": "Chaos Pixel Party 0.2.2"
}
```

`commit` is the Git commit checked out at build time (`git rev-parse --short HEAD`). Changes that were not yet
committed are not part of that number: for 0.2.2 rev 1 the Bluetooth fix was built from the working tree on top of
`f13ca0f` and committed afterwards. For a release, commit first and then run `make release`, so the manifest names
the exact source.

### 4.7 Keep the new release

After the hardware test (section 6), keep the build that was tested:

```sh
mkdir dist/cpp-0.2.2-rev1
cp cpc-installer/firmware/* dist/cpp-0.2.2-rev1/
```

Then fill in size, SHA-256 and MD5 in `docs/RELEASE_NOTES_<version>.md`, `CHANGELOG.md` and
`HARDWARE_TEST_REPORT.md`.

---

## 5. The web flasher

### What it is

`cpc-installer/` is a **static website** (no build step, no server-side code). It talks to the badge from the
browser over **Web Serial**, using esptool-js to read and write flash through the ESP32-P4's ROM loader on the
side USB-C port (CH340 serial chip). It installs the app into the launcher's **AppFS** partition, exactly as the
launcher itself stores apps.

### Structure

```
cpc-installer/
  index.html            the installer: firmware, port, install / check / remove, SD card ZIP, drawing viewer
  hwtest.html           read-only hardware test (flash checksum test, writes blocked)
  style.css             styles of both pages
  package.json          test scripts, Node version (no dependencies)
  js/
    installer.js        page logic: loads firmware/manifest.json, the binary, metadata and icons
    version.js          RELEASE = { version, revision }, generated from release.json
    release_check.js    checks a binary against the manifest and against version.js
    esp_image.js        ESP32-P4 image parser: header, segments, checksum, built-in SHA-256, version
    plan.js             builds and validates the write plan (AppFS only, free pages, app list last)
    appfs.js            reads and writes the AppFS app list (two copies, serial number, CRC32)
    session.js          the connect → read → plan → confirm → write → verify sequence
    flashio.js          flash reads/writes with MD5 confirmation (flashMd5sum)
    serial.js           Web Serial port handling and diagnosis
    readonly.js, hwtest.js, hwtest_page.js   the read-only hardware test
    limits.js           size limits (50 × 64 KB)
    md5.js, zip.js, snapshot.js, messages.js
  vendor/esptool-js/    esptool.js (Apache-2.0, Espressif)
  firmware/             the release this site installs (written by make release)
    cpc-why2025.bin  manifest.json  metadata.json  icon16.png  icon32.png  icon64.png  LICENSE
  test/                 Node and Python tests with a simulated badge (not needed to run the site)
```

### How it recognises the right firmware

1. `js/version.js` says which release this copy of the site is for (`0.2.2`, revision `1`); the page shows it
   (*This installer is for CPP 0.2.2 …*).
2. `installer.js` loads `firmware/manifest.json`. `checkManifestShape` refuses it unless version **and** revision
   equal `version.js` (*the site is half updated*).
3. It loads `firmware/<file from the manifest>` and `checkPublished` requires the exact size, SHA-256 and MD5 from
   the manifest, and that the version inside the image (`esp_app_desc_t`) equals the manifest.
4. `firmware/metadata.json` must be for the same version.
5. An app you choose yourself (*choose your own build*) is accepted only when it is an intact ESP32-P4 image built
   from the same version (`checkOwnBuild`).

So the site and its firmware folder must always come from the same `make release`.

### Start the local web server

Web Serial works only on `http://localhost` or HTTPS, not from a file opened directly. From the **project root**:

| Platform | Command |
| --- | --- |
| Linux, macOS, WSL | `python3 -m http.server -d cpc-installer 8000` |
| Windows (PowerShell / cmd, Python from python.org) | `py -m http.server -d cpc-installer 8000` |

Equivalent from inside the folder: `cd cpc-installer && python3 -m http.server 8000`.

Then open **<http://localhost:8000>** in Chrome or Edge. Stop the server with `Ctrl+C`.

WSL: a server started in WSL2 is normally reachable from the Windows browser at `http://localhost:8000`.

The read-only hardware test is at <http://localhost:8000/hwtest.html> (also linked at the top of the page).

### Published flasher (GitHub Pages)

After publication (section 7), `.github/workflows/build.yml` builds the app in `espressif/idf:v6.0.2` on every
push, packages it into `cpc-installer/firmware/` and, on `main`, deploys `cpc-installer/` to GitHub Pages. Testers
then only need that address, Chrome or Edge and a cable.

---

## 6. Installing CPP on a badge

### Before you start

- The badge runs the **Tanmatsu launcher** (port from
  [sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu)). A badge as delivered at WHY2025
  runs BadgeVMS; CPP's flasher detects that and refuses to write. Installing the launcher is that project's step,
  not CPP's.
- Connect a USB-C **data** cable to the badge's **side** port (the bottom port only charges). Switch the badge on.

### Connecting, per platform

| Platform | Serial port the browser offers | If it does not appear or cannot be opened |
| --- | --- | --- |
| Linux | *USB Serial* / *CH340*, `/dev/ttyUSB0` (sometimes `/dev/ttyACM0`) | permission: `sudo usermod -aG dialout "$USER"` and log in again (immediate, until unplugged: `sudo setfacl -m u:"$USER":rw /dev/ttyUSB0`); on Debian/Ubuntu the `brltty` package can grab CH340 ports (`sudo apt-get remove brltty`) |
| macOS | *USB Serial*, `/dev/cu.usbserial-…` / `/dev/cu.wchusbserial…` | try another cable or port; install the CH340 driver from the chip maker only if no port appears at all |
| Windows | *USB-SERIAL CH340 (COMx)* | check Device Manager → Ports; Windows normally installs the CH340 driver itself |

The page names the case when a port cannot be used (no Web Serial, not on localhost/HTTPS, no port chosen, port
busy, cannot open, no badge answers). Close other serial monitors first: only one program can hold the port.

### Install or update

1. Start the server and open <http://localhost:8000> (section 5).
2. First time on a badge: *Hardware Test (read-only)* → install only after **PASS**; keep its JSON report.
3. *Use the published build*. The page shows name, size, MD5 and SHA-256 of `cpc-why2025.bin`.
4. *Choose serial port* → pick the badge's port.
5. Optional: *Check badge*: lists the installed apps and free AppFS space. Nothing is written.
6. *Install or update CPP*. Before writing, the flasher reads and checks the partition table (AppFS at exactly
   0x420000, 8 MB), reads the app list, confirms every read with the badge's own MD5, checks room and duplicates,
   and shows a **confirmation**: installed and new version and revision, space, the apps that stay, the exact
   regions. Read it, then confirm.
7. The flasher writes, compares every region's MD5, reads the app list back and restarts the badge into the
   launcher: *Apps → Chaos Pixel Party*.

Expected confirmation for 0.2.2 rev 1 over 0.2.1 rev 4: **update**, version 0.2.1 → **0.2.2**, revision 4 → **1**
with a downgrade note (expected, section 2), other apps listed as staying, regions inside 0x420000–0xC1FFFF.

No USB: *Download ZIP for the SD card*, unpack in the card's top folder (creates
`apps/io.github.chaospaintcanvas.cpc/`). If CPP is already in app storage, the launcher keeps starting that copy:
remove it first or update over USB.

### Which CPP version is installed?

- **On the badge:** start CPP; the start screen shows `CPP 0.2.2 (revision 1)` (from the image's version and
  `CPC_REVISION`).
- **In the flasher:** *Check badge* lists the installed apps; *Install or update CPP* shows the installed and new
  version and revision in the confirmation before anything is written (cancel if you only wanted to look).

### What the flasher changes, and what it never touches

| Written | Never written |
| --- | --- |
| the CPP app, into **free** pages of AppFS (0x420000–0xC1FFFF) | bootloader |
| CPP's entry in the launcher's app list (AppFS metadata), last, into the copy not in use | partition table |
| | Tanmatsu launcher |
| | NVS (launcher settings, WiFi networks) |
| | ESP32-C6 radio firmware (ESP-Hosted) |
| | `/int` user files, other apps |

There is no erase-all. An interrupted install leaves the badge as it was until the app list switches over; then
reconnect and install again. *Remove CPP* changes only the app list. CPP's own settings (NVS namespace `cpc`, written
by the app) and drawings (`/int/cpc`) survive updates and removal.

### Hardware check after installing (0.2.2)

With a serial monitor on the side port (115200 baud, for example `idf.py -p /dev/ttyUSB0 monitor`; monitoring
only, never `flash`), press **B**: the trace goes past `radio power (ESP32-C6)` to ESP-Hosted, link, controller,
host, sync and `cpc-ble: BLE ready, address …`; the screen shows **Bluetooth: ON**. Then `docs/TEST_PLAN.md`
section 9 on two badges.

### Rollback

Every kept release can be installed again; settings and drawings stay. Example back to 0.2.1 rev 4, in a
**separate copy of the flasher** so that the current `cpc-installer/firmware/` and `dist/` stay as they are:

```sh
cp -r cpc-installer /tmp/cpp-flasher-0.2.1
cp dist/cpp-0.2.1-rev4/* /tmp/cpp-flasher-0.2.1/firmware/
printf '// rollback copy\nexport const RELEASE = Object.freeze({ version: "0.2.1", revision: 4 });\n' \
  > /tmp/cpp-flasher-0.2.1/js/version.js
python3 -m http.server -d /tmp/cpp-flasher-0.2.1 8000
```

(Or check out the Git tag of that release and serve its `cpc-installer/` with the kept files.)

---

## 7. Publishing on GitHub

Each step needs the owner's approval. The GitHub account is not fixed yet (`docs/GITHUB_RELEASE_PLAN.md`).

### What is in Git, what is not

In Git: all sources, `cpc-installer/` including `vendor/` and `firmware/metadata.json`, icons and `LICENSE`, tools,
tests, docs, `.github/workflows/build.yml`.

Not in Git (`.gitignore`): `third_party/`, build output, `sdkconfig_*`, `managed_components/`, `dependencies.lock`,
test output, `__pycache__/`, `cpc-installer/firmware/cpc-why2025.bin` and `manifest.json`, `dist/`, and the local
AI notes `CLAUDE.md`, `docs/STARTER_PACK.md`. Release binaries go to GitHub Releases; the Pages site gets the CI
build.

### Commit and tag 0.2.2 rev 1

```sh
git status                         # review every change
git switch -c release/0.2.2        # or stay on your branch
git add -A
git status                         # nothing from the "not in Git" list above may appear
git commit -m "CPP 0.2.2 revision 1: Bluetooth start fix (error 262), docs for build, release and web flasher"
make test
git tag -a v0.2.2 -m "Chaos Pixel Party 0.2.2 (revision 1)"
```

Bring it into `main` (fast-forward or merge, no rewriting), for example:

```sh
git switch main
git merge --no-ff release/0.2.2
```

### First push

```sh
git remote -v                                          # empty until a remote is added
git remote add origin https://github.com/<account>/CPP.git
git push -u origin main
git push origin release/0.2.2 dev/0.2.1               # optional: keep the branches
git push origin cpc-v0.1.1 cpp-v0.2.0-build v0.2.2      # tags, one by one, never --force
```

Before the first push, enable *Settings → Pages → Source: GitHub Actions*, or the deploy job fails.

### Release assets for v0.2.2

From the kept, hardware-tested files (not from a new build):

```sh
mkdir -p /tmp/cpp-0.2.2-assets && cd /tmp/cpp-0.2.2-assets
cp "<project root>/dist/cpp-0.2.2-rev1/cpc-why2025.bin" cpp-0.2.2-why2025.bin
cp "<project root>/dist/cpp-0.2.2-rev1/manifest.json" "<project root>/dist/cpp-0.2.2-rev1/metadata.json" .
#   cpp-0.2.2-sdcard.zip: "Download ZIP for the SD card" in the 0.2.2 flasher, save here
sha256sum * > SHA256SUMS            # macOS: shasum -a 256 * > SHA256SUMS
gh release create v0.2.2 ./* --title "Chaos Pixel Party 0.2.2" \
  --notes-file "<project root>/docs/RELEASE_NOTES_0.2.2.md" --prerelease
```

The SHA-256 of `cpp-0.2.2-why2025.bin` must be `ba46107f…bdfba` (as in `manifest.json`). Keep *pre-release* until
the two-badge checklist (`docs/TEST_PLAN.md` section 9) has passed.

Note: the CI build on GitHub is a separate build of the same source. Its bytes can differ from the local build
(paths, build time), so its SHA-256 can differ too; the release assets are the locally built, hardware-tested
files.

---

## 8. Checklist for a new version

Example: from 0.2.2 rev 1 to 0.2.3 rev 1.

- [ ] Current build kept in `dist/cpp-<version>-rev<revision>/` (section 4.3); existing `dist/` folders untouched
- [ ] `release.json` → `{"version": "0.2.3", "revision": 1}`; `python3 tools/release.py sync`
- [ ] version pins in `tools/test_release.py` and `cpc-installer/test/release.test.mjs`
- [ ] `CHANGELOG.md` new section; `docs/RELEASE_NOTES_0.2.3.md`; `docs/DEVELOPMENT_HISTORY.md`
- [ ] `make test` green
- [ ] changes committed, then `make release`; manifest checked (section 4.6)
- [ ] installed with the web flasher only; start screen shows `CPP 0.2.3 (revision 1)`; hardware test
- [ ] `dist/cpp-0.2.3-rev1/`; hashes in release notes, changelog, `HARDWARE_TEST_REPORT.md`
- [ ] `README.md`, `PROJECT_STATUS.md` status line
- [ ] owner's approval → tag `v0.2.3`, push, GitHub release (section 7)

Only a rebuild of the same version (no new version): raise the revision (0.2.3 rev 2), and follow the same list.
