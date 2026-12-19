# Updating Chaos Pixel Party (CPP)

## From CPP 0.2.2 to 0.3.0

0.3.0 adds beacon positions on the grid, simplifies the Esc menu and adds a help screen
(`docs/RELEASE_NOTES_0.3.0.md`). Drawings, settings and the app's identity are kept, with one deliberate change:
**a beacon on D2 becomes "not placed"** (D2 was every beacon's default). Its D2 drawing stays on the badge; place the
beacon on D2 again (Esc → Beacon → Position) and it is back. Other zones stay placed.

1. Serve the 0.3.0 flasher from the project root: `python3 -m http.server -d cpc-installer 8000`, open
   <http://localhost:8000> in Chrome or Edge.
2. *Use the published build* → *Install or update CPP*. The confirmation must say **update**, version 0.2.2 →
   **0.3.0**, revision 1 → 1, your other apps listed as staying, regions inside 0x420000–0xC1FFFF.
3. The start screen shows `CPP 0.3.0 (revision 1)`. On the canvas, Esc shows the new menu and `H` the help.
4. Beacons: place each one on its cell (Esc → Beacon → Position), then `docs/TEST_PLAN.md` section 10.

**Rollback to 0.2.2 rev 1:** files in `dist/cpp-0.2.2-rev1/`, served from a separate flasher copy
(`docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 6).

## From CPP 0.2.1 to 0.2.2

0.2.2 fixes the Bluetooth start on the WHY2025 badge (error 262) (`docs/RELEASE_NOTES_0.2.2.md`). Settings,
drawings, protocol and the app's identity are unchanged.

1. Serve the 0.2.2 flasher from the project root: `python3 -m http.server -d cpc-installer 8000`, open
   <http://localhost:8000> in Chrome or Edge.
2. *Use the published build* → *Install or update CPP*. The confirmation must say **update**, version 0.2.1 →
   **0.2.2**, revision 4 → **1** with a downgrade note (expected: the revision restarts per version,
   `docs/RELEASING.md`), your other apps listed as staying, regions inside 0x420000–0xC1FFFF.
3. The start screen shows `CPP 0.2.2 (revision 1)`. Press **B**: Bluetooth must reach **ON**.
4. Run `docs/TEST_PLAN.md` section 9.

**Rollback to 0.2.1 rev 4:** files in `dist/cpp-0.2.1-rev4/`; serve them from a separate flasher copy
(`docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 6). 0.2.1 has the Bluetooth error 262.

## From CPP 0.2.0 to 0.2.1 (test build)

0.2.1 fixes the beacon crash and adds the Bluetooth switch (`docs/RELEASE_NOTES_0.2.1.md`). Settings, drawings,
protocol and the app's identity are unchanged.

1. Build 0.2.1 (`make release`; Ninja needed) and serve its flasher: `python3 -m http.server -d cpc-installer 8000`.
2. *Use the published build* → *Install or update CPP*. The confirmation must say **update**, installed
   revision **3**, new revision **4**, your other apps listed as staying, regions inside 0x420000–0xC1FFFF.
3. After "updated and checked": the start screen shows `CPP 0.2.1 (revision 4)` and `Bluetooth: OFF`.
4. Run `docs/TEST_PLAN.md` section 9.

**Rollback to 0.2.0:** serve the flasher of your 0.2.0 folder (it holds the 0.2.0 build, SHA-256
`9a51cc88…463e`) and install it: shown as a downgrade from 4 to 3; settings and drawings stay. 0.2.0 still has
the beacon crash with saved zones. Never overwrite or delete the 0.2.0 folder or its build.

# Updating to Chaos Pixel Party (CPP) 0.2.0

> Experimental software, developed with the assistance of AI tools; not comprehensively tested or independently
> audited. Functionality, compatibility and reliability are not guaranteed.

## From Chaos Paint Canvas (CPC) 0.1.0 or 0.1.1

CPP 0.2.0 is CPC under its new name. The update keeps everything:

| What | After the update |
| --- | --- |
| App in the launcher | one entry, now called **Chaos Pixel Party** (same slug `io.github.chaospaintcanvas.cpc`, revision 3) |
| Settings: venue ID, passphrase, zone, nickname, selection mode | kept (NVS namespace `cpc`) |
| Saved drawings `/int/cpc/`, exports `/sd/cpc/*.cpcz` | kept, same format |
| Bluetooth | protocol unchanged compared with CPC 0.1.1 (same UUIDs, same beacon name `CPC-<zone>`, same authentication); mixing CPP and CPC badges is expected to work but has not been tested on hardware |
| Other apps, launcher, WiFi settings, radio firmware | not touched |

Steps:

1. Open the CPP 0.2.0 web flasher (published page or `python3 -m http.server -d cpc-installer 8000`).
2. Connect the badge (side USB-C port), *Choose serial port*.
3. *Use the published build* (or choose your own 0.2.0 build).
4. *Install or update CPP*. The confirmation must say **update**, show the installed revision (1 or 2) and the new
   revision **3**, and list your other apps as staying. If it says *install* while CPC is on the badge, cancel and
   report it.
5. After "updated and checked" the badge restarts into the launcher. Check:
   - *Apps* shows **Chaos Pixel Party** once, no separate *Chaos Paint Canvas*;
   - the start screen shows `CPP 0.2.0 (revision 3)`;
   - Setup (`S`) still shows your venue ID and zone;
   - your other apps still start; WiFi still connects.

**Mixed groups:** the firmware of CPP 0.2.0 differs from CPC 0.1.1 only in text on screen and in the log, so CPC 0.1.1
and CPP 0.2.0 badges should work together. This is derived from the source, not tested on hardware; when in doubt,
update all badges.

## From an earlier CPP

Same steps. The confirmation shows a lower or equal installed revision. The flasher warns when you are about to
install an **older** revision ("this is a downgrade") or the same revision ("this reinstalls it").

## If the update is interrupted

Nothing is lost: the new copy goes into free pages and the app list switches over only at the very end. Reconnect
and click *Install or update CPP* again.

## Rollback to CPC 0.1.1

Rollback means installing the previous release over CPP, with the flasher of that release (each flasher only
accepts builds of its own version):

1. Unpack the archived `Chaos Paint Canvas 0.1.1` release (or check out tag `cpc-v0.1.1`) and build it
   (`make release`), or use its already built `cpc-installer/firmware/`.
2. Serve that release's flasher: `python3 -m http.server -d cpc-installer 8000`.
3. *Install or update CPC*. The confirmation shows the installed revision 3 and the new revision 2, marked as a
   downgrade. Confirm.

Settings and drawings stay; the app is called *Chaos Paint Canvas* again. Alternatively: *Remove CPP*, then install
CPC 0.1.1 as a new install.

The CPC 0.1.1 source and release files are kept unchanged (tag `cpc-v0.1.1`, and the original archive on the
owner's machine). Never overwrite them.

## Where the version lives

`release.json` is the only source. `python3 tools/release.py show` prints it; `make release` refuses to package a
build whose embedded version differs. Details in `docs/RELEASING.md`.
