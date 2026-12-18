# Chaos Pixel Party – user manual

> Experimental software, developed with the assistance of AI tools; not comprehensively tested or independently
> audited. Functionality, compatibility and reliability are not guaranteed.

Chaos Pixel Party (CPP, formerly Chaos Paint Canvas) lets WHY2025 badges draw together on shared pixel canvases
over Bluetooth LE. Installing: `INSTALLATION.md`.

## Concepts

- **Venue**: a group of badges that trust each other. All badges of one group use the same **venue ID** and
  **passphrase** (defaults: `home` / `cpc-home-test`, fine for a test at home; change them anywhere else).
- **Zone**: a named canvas, e.g. `D2`. One beacon holds one zone.
- **Beacon**: a badge that holds a zone's canvas and decides which pixels are accepted. Leave it somewhere and keep
  it powered.
- **Painter**: a badge that finds a beacon nearby, authenticates and draws on that beacon's canvas.

## Start screen

Open *Apps → Chaos Pixel Party*. The start screen shows the version (`CPP 0.2.0 (revision 3)`), this badge's ID,
venue, beacon zone and selection mode.

| Key | Action |
| --- | --- |
| `1` / `2` (or Up/Down + Enter) | start as **Painter** / **Beacon** |
| `S` | Setup: venue ID, passphrase, beacon zone, nickname, selection mode |
| `B` | Bluetooth screen |
| Esc | back to the launcher |

## Two badges: a first session

1. Badge A → `2` **Beacon**. The Beacon Status screen follows the start step by step; wait for
   **Service: ACTIVE** and **Advertising: ACTIVE**. `C` opens the canvas (header `D2  BEACON ACTIVE  painters 0`).
2. Badge B → `1` **Painter**: `Bluetooth starting` → `scanning: no beacon` → `beacon detected` → `connecting` →
   `authorizing` → `ready`. F2 shows the details.
3. Draw on either badge; both screens update. Small hollow squares mark pixels the beacon has not confirmed yet.

## Drawing

| Key | Canvas |
| --- | --- |
| Arrows (Shift: 4 cells, hold to repeat) | move the cursor |
| Space / Enter | paint |
| Backspace | erase |
| Tab, `.` `]` / Shift+Tab, `,` `[` | next / previous colour |
| `#` | type a colour `#RRGGBB` (preview, Enter) |
| `C` | cycle recent custom colours |
| `P` | pen down: moving paints |
| `E` | eraser on/off |
| F1 (yellow cross), Esc, `M` | menu: eraser, choose beacon, selection mode, preferred beacon, resync, Bluetooth, status, export, exit |
| F2 (triangle) | Bluetooth screen |
| F3 (square), beacon only | Beacon Status screen |

The palette has 30 colours plus custom colours.

## Bluetooth screen (F2, or `B` on the start screen)

Shows the Bluetooth state (Enabled / Disabled / Unavailable / Starting / Stopping), the step that is running or
failed with its error code, the BLE address, the radio firmware version, and lets you switch Bluetooth **ON / OFF**
or **retry** after a failure. OFF is only shown once every stop step was confirmed. If stopping fails, the screen
says to restart CPP.

## Beacon Status screen (beacon, F3)

Service STARTING / ACTIVE / FAILED. ACTIVE appears only after the Bluetooth stack confirms that the beacon is
advertising. Also shown: beacon ID, host badge and BLE address, zone, connected painters with the signal strength
measured on the link, and the last status check.

## Painter states

| Painter shows | Meaning | What to do |
| --- | --- | --- |
| Bluetooth unavailable / off / starting | the radio is not ready | F2: switch on, or retry |
| scanner unavailable | scanning could not start | F2 for the error; restart the app |
| no CPP beacon heard | no beacon in range | start a beacon nearby and wait for ACTIVE |
| beacon of another venue | beacons heard, but with another venue ID | Setup: same venue ID on all badges |
| beacon detected (with a reason) | heard, not connected yet | wait; move closer |
| not authorized | a beacon refused this badge's credentials | Setup: same venue ID **and** passphrase as the beacon |
| connecting / authorizing / ready | normal progress | draw when *ready* |

## Saving and exporting drawings

The beacon saves its canvas every 10 seconds while something changes (`/int/cpc/`). Beacon menu → *Export saved
drawing to SD card* copies the last saved drawing, after a checksum check, to `/sd/cpc/<venue>_<zone>.cpcz`. The SD
card is only mounted, never formatted. Open the file in the web flasher under *Current Drawing Status* to see it on
a computer (read-only).

## Troubleshooting

| Problem | Try |
| --- | --- |
| App not in the launcher after installing | reinstall with the web flasher; check *Check badge* lists `io.github.chaospaintcanvas.cpc` |
| Screen freezes or the badge restarts when Bluetooth starts | start CPP again: the Bluetooth screen shows where the previous start stopped (trace in `/int/cpc/bt_trace.txt`). Record the serial log: `idf.py -p /dev/ttyUSB0 monitor` in `cpc-badge-app`, or any terminal at 115200 baud on the side port. Log tags: `cpc`, `cpc-ble`, `cpc-beacon`, `cpc-painter` |
| Painter never finds the beacon | beacon must show ACTIVE; same venue ID; distance a few metres; F2 on the painter shows the beacons it hears |
| "not authorized" | venue ID and passphrase must match exactly on both badges |
| Pixels stay hollow | the beacon has not confirmed them: check the connection (header), use *resync* in the menu |
| Two badges never connect | report it with both serial logs: this is the least tested part (`HARDWARE_TEST_REPORT.md`) |

Reporting a problem: see *Contributing and reporting problems* in `README.md`.
