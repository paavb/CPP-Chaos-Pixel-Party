# Chaos Pixel Party – user manual

> Experimental software, developed with the assistance of AI tools; not comprehensively tested or independently
> audited. Functionality, compatibility and reliability are not guaranteed.

Chaos Pixel Party (CPP, formerly Chaos Paint Canvas) lets WHY2025 badges draw together on shared pixel canvases
over Bluetooth LE. Installing: `INSTALLATION.md`.

## Concepts

- **Venue**: a group of badges that trust each other. All badges of one group use the same **venue ID** and
  **passphrase** (defaults: `home` / `cpc-home-test`, fine for a test at home; change them anywhere else).
- **Zone**: a cell of the venue grid, written as column letters and row number (`A1`, `D3`, `AA12`), with its own
  canvas. A beacon placed on a cell holds that cell's canvas. A new beacon is **not placed** until someone places it
  (0.3.0; before, every beacon said `D2`).
- **Canvas**: 48 x 48 or 40 x 36 pixels (0.4.0), chosen on the beacon in Setup. Painters take over the beacon's
  size. Each size has its own drawing for a zone; changing the size hides the other drawing, it does not delete it.
- **Beacon**: a badge that holds a zone's canvas and decides which pixels are accepted. Leave it somewhere and keep
  it powered.
- **Painter**: a badge that finds a beacon nearby, authenticates and draws on that beacon's canvas.

## Start screen

Open *Apps → Chaos Pixel Party*. The start screen shows the version (`CPP 0.4.0 (revision 1)`), this badge's ID,
venue, beacon position and selection mode, and the **Bluetooth switch** (`Bluetooth: OFF` / `STARTING` / `ON` /
`ERROR`).

| Key | Action |
| --- | --- |
| `1` / `2` (or Up/Down + Enter) | start as **Painter** / **Beacon** (switches Bluetooth on if it is off) |
| `B` | **Bluetooth on / off** (also before choosing a role) |
| F2 | Bluetooth details |
| `S` | Setup: venue ID, passphrase, beacon position, beacon canvas, nickname, selection mode |
| Esc | back to the launcher |

## Two badges: a first session

1. Badge A → `2` **Beacon**. The Beacon Status screen follows the start step by step; wait for
   **Service: ACTIVE**. A new beacon is not placed yet: `C` opens the canvas, then Esc → *Beacon* → *Position* →
   type the cell where the badge lies (e.g. `D3`) → Enter. The header then shows `D3  BEACON ACTIVE  painters 0`.
   (Placing it from a painter works too: see *Placing a beacon* below.)
2. Badge B → `1` **Painter**: `Bluetooth starting` → `searching: no beacon found` → `beacon found` →
   `beacon selected: connecting` → `connected: authorizing` → `connected: draw!`. F2 shows the details.
3. Draw on either badge; both screens update. Small hollow squares mark pixels the beacon has not confirmed yet.

## Drawing

| Key | Canvas |
| --- | --- |
| Arrows (Shift: 4 cells, hold to repeat) | move the cursor |
| Space / Enter | paint |
| Backspace | erase |
| Tab, `.` `]` / Shift+Tab, `,` `[` | next / previous colour |
| `#` | type a colour `#RRGGBB` (preview, Enter); while typing, `B` is a letter |
| `C` | cycle recent custom colours |
| `P` | pen down: moving paints |
| `E` | eraser on/off |
| `B` | **Bluetooth on / off** |
| Esc, F1 (yellow cross), `M` | menu (below) |
| `H`, `?` | help: all keys and the version |
| Fn + R | automatic screen rotation on/off (for all apps, as in the launcher) |
| F2 (triangle) | Bluetooth details |
| F3 (square), beacon only | Beacon Status screen |

The palette has 30 colours plus custom colours.

## The menu (Esc)

Esc opens a small menu with the cursor on **Resume**: Enter or Esc again takes you back to drawing.

| Entry | What is in it |
| --- | --- |
| **Resume** | back to the canvas |
| **Beacon** | Painter: *Choose beacon…*, *Position* (place the connected beacon), *Resync canvas*, *Selection* (auto / preferred / manual), *Make D3 preferred*. Beacon: *Position*, *Beacon status*, *Export drawing to SD card* |
| **Settings** | *Bluetooth on/off*, *Forget recent colours* (only when there are some), *Exit to launcher* |
| **Help & About** | all keys and the version; Enter there opens the Bluetooth and connection details |

The right-hand side of the menu shows the state: the beacon connection next to Beacon, Bluetooth next to Settings.
In the menu: Up/Down, Enter, **Esc one step back**, **F1 straight back to the canvas**. Switching Bluetooth or the
selection mode keeps the menu open so you see the result; the other entries return to the canvas. Venue,
passphrase, zone and nickname are set on the start screen (`S`), before you choose a role.

## The Bluetooth switch (B)

`B` switches Bluetooth on and off on every screen: the start screen (before you choose a role), the canvas
(Painter and Beacon), the Beacon status screen and the Bluetooth screen. The same rule everywhere:

| You see | B does |
| --- | --- |
| `Bluetooth: OFF` | switch on |
| `Bluetooth: STARTING…` (with the step) | nothing yet: "please wait" |
| `Bluetooth: ON` | switch off |
| `Bluetooth: STOPPING` | nothing yet: "please wait" |
| `Bluetooth: ERROR` (with the step and error) | try again |

ON appears only when Bluetooth really works, OFF only when switching off really finished. Switching Bluetooth off
does not switch off WiFi and does not restart the radio chip. Choosing Painter or Beacon switches Bluetooth on if
it is off; you can switch it off again in the role.

## Bluetooth screen (F2)

Shows the Bluetooth state, the step that is running or failed with its error code, the BLE address, the radio
firmware version, and, per role, the scanner (Painter) or the beacon service (Beacon). B, Enter or Space switch;
R tries again after an error.

## Beacon Status screen (beacon, F3)

Service STARTING / ACTIVE / FAILED, and below it the **Beacon** line, which keeps Bluetooth and advertising apart:
*Bluetooth off: painters cannot find this beacon*, *Bluetooth starting*, *Bluetooth on, advertising starting*,
*Advertising: painters can connect*, *Advertising paused: all painter places taken*, *Beacon error*. Advertising
counts as active only after the Bluetooth stack confirms it. B switches Bluetooth here too. Also shown: beacon ID, host badge and BLE address, zone, connected painters with the signal strength
measured on the link, and the last status check.

## Painter states

| Painter shows | Meaning | What to do |
| --- | --- | --- |
| Bluetooth not available | starting Bluetooth failed | B: try again; F2 shows the step and error |
| Bluetooth off (B: on) | switched off | B |
| Bluetooth starting | the radio is starting | wait |
| cannot search for beacons | scanning could not start | F2 for the error; B off and on |
| searching: no beacon found | Bluetooth on, no beacon in range | start a beacon nearby and wait for *Advertising* |
| only beacons of another venue | beacons heard, but with another venue ID | Setup: same venue ID on all badges |
| beacon found (with a reason) | heard, not selected yet | wait; move closer; or choose it in the menu (Beacon → Choose beacon) |
| beacon selected: connecting | connecting to the chosen beacon | wait |
| connected: authorizing | checking the venue credentials | wait |
| connected: draw! | ready | draw |
| refused by beacon | the beacon refused this badge's credentials | Setup: same venue ID **and** passphrase as the beacon |

## Placing a beacon on the grid

A beacon's position is the grid cell where it physically lies: column letters, then row number (`A1`, `D3`,
`AA12`). Every badge learns it from the beacon itself.

- **On the beacon badge:** Esc → *Beacon* → *Position* → type the cell → Enter.
- **From a painter:** connect to the beacon (a beacon that is not placed yet: Esc → *Beacon* → *Choose beacon…*, it
  is listed as `--  (not placed)`), then Esc → *Beacon* → *Position* → type the cell → Enter.
- **Move:** the same with another cell. **Remove from the grid:** empty the field, Enter.
- **See the position:** the header and the beacon list show it; the Beacon Status screen shows *Grid position* with
  its version.

When the position changes, the beacon saves the drawing of its old cell, shows the drawing of the new cell (an
earlier drawing of that cell comes back) and its painters reconnect within a few seconds. A painter refuses a cell
that another beacon nearby already holds. If two badges place the same beacon at the same moment, the first one
wins and the other badge is told the new position ("someone placed it meanwhile"). A beacon that is not placed
keeps no drawing and painters cannot draw on it. Details: `docs/BEACON_POSITIONING.md`.

## Saving and exporting drawings

The beacon saves its canvas every 10 seconds while something changes (`/int/cpc/`). On the beacon: Esc → *Beacon* →
*Export drawing to SD card* copies the last saved drawing, after a checksum check, to `/sd/cpc/<venue>_<zone>.cpcz`. The SD
card is only mounted, never formatted. Open the file in the web flasher under *Current Drawing Status* to see it on
a computer (read-only).

## Troubleshooting

| Problem | Try |
| --- | --- |
| App not in the launcher after installing | reinstall with the web flasher; check *Check badge* lists `io.github.chaospaintcanvas.cpc` |
| Blue screen | the app crashed and the chip stopped (this is how a crash looks on this badge). Switch the badge off and on. Report it with the serial log; CPP 0.2.1 fixed the known cause (beacon start with a saved drawing) |
| Screen freezes or the badge restarts when Bluetooth starts | start CPP again: the Bluetooth screen shows where the previous start stopped (trace in `/int/cpc/bt_trace.txt`). Record the serial log: `idf.py -p /dev/ttyUSB0 monitor` in `cpc-badge-app`, or any terminal at 115200 baud on the side port. Log tags: `cpc`, `cpc-ble`, `cpc-beacon`, `cpc-painter` |
| Painter never finds the beacon | beacon must show ACTIVE; same venue ID; distance a few metres; F2 on the painter shows the beacons it hears |
| "not authorized" | venue ID and passphrase must match exactly on both badges |
| Pixels stay hollow | the beacon has not confirmed them: check the connection (header), use *Resync canvas* in the menu (Beacon) |
| Two badges never connect | report it with both serial logs: this is the least tested part (`HARDWARE_TEST_REPORT.md`) |

Reporting a problem: see *Contributing and reporting problems* in `README.md`.
