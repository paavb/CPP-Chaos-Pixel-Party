# First test with two badges

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

Have a serial monitor ready for the side port (115200 baud, e.g. `idf.py -p /dev/ttyUSB0 monitor` or
`python3 -m serial.tools.miniterm /dev/ttyUSB0 115200`): the log lines tagged `cpc`, `cpc-ble`, `cpc-beacon` and
`cpc-painter` show where things stop. Write down what happens at each step; that is the evidence for
`HARDWARE_COMPATIBILITY.md`.

## 0. Read-only checksum test (writes nothing)

Serve the installer folder (`python3 -m http.server -d cpc-installer 8000`) and open
`http://localhost:8000/hwtest.html` in Chrome or Edge, badge connected by its side USB-C port, launcher running.

- [ ] The first log line reads `Code: {"page":"md5-timeout-8000-settle-250-diag-1",…}` with three equal values
      (otherwise the browser uses stale files: reload with Ctrl+Shift+R; the test refuses to start).
- [ ] Badge 1 and badge 2: *Choose serial port and run the test* ends with **PASS**. Download the JSON for each.
- [ ] Every `[md5 #n]` line says `esptool timeout used 8000 ms` (8389 for the 1 MB lines) and `wrapper on`.
- [ ] The log shows `Chip is ESP32-P4`, a chip revision, `Uploading stub...` and `flasher stub running: true`.
      Note the revision and the stub (`esp32p4-rev1` below revision 300, else `esp32p4`).
- [ ] Every region line says `MATCH`; the 1 MB line shows the same MD5 twice; note its time (must stay well
      under esptool's 8 s timeout).
- [ ] The badge restarts into the launcher; all apps still there (nothing was written).
- [ ] If it says FAIL: stop here, do not install, keep the JSON and the log.

## 0b. Build and install

- [ ] `make release` succeeds; it prints the image check (`ok … version 0.2.1`) and the manifest. Note the
      SHA-256 and size of `cpc-installer/firmware/cpc-why2025.bin`.
- [ ] Installer page shows "This installer is for CPP 0.2.1 (revision 4)" and the published build; *Use the
      published build* reports "App checked (size, SHA-256, MD5, built-in hash, version)".
- [ ] *Check badge* lists the installed apps and free space and writes nothing (badge 1 and 2).
- [ ] *Install or update CPP* shows the confirmation: install or update (from CPP 0.2.0 / CPC) of 0.2.1 revision 4, space needed, the apps that stay,
      flash regions between 0x420000 and 0xC1FFFF. *Cancel* writes nothing; *Install CPP* completes with
      "installed and checked"; the badge restarts into the launcher; *Chaos Pixel Party* is under Apps (once; no separate *Chaos Paint Canvas*).
- [ ] Other apps still start; WiFi settings still there.
- [ ] Once, on purpose: pull the cable during writing. The page says the connection was lost while writing and
      lists the steps; after replugging, the launcher still works and still shows the previous apps; running
      *Install* again completes.

## 1. Single badge (no radio needed)

- [ ] Start screen appears (rainbow band, PAINTER / BEACON) and shows "CPP 0.2.1 (revision 4)" and `Bluetooth: OFF`. `S` opens Setup, values can be edited and survive a
      restart of the app.
- [ ] Beacon role: canvas fills about 90% of the screen, palette strip at the bottom.
- [ ] Arrows move the cursor, holding repeats, Shift moves by 4. Space paints, Backspace erases, Tab/`,`/`.` change
      colour, `#` accepts `#FF8800`, `P` paints while moving, F1 opens the menu. Note any key that does nothing.
- [ ] Exit (menu → Exit to launcher), start again as beacon: the drawing is still there.

## 2. BLE comes up (most important unknown)

- [ ] Beacon role: the header shows `painters 0` in green and no "no radio" / "BLE controller did not start".
      Log: `C6 ESP-Hosted firmware 2.12.3`, `BLE ready, address …`.
- [ ] A phone BLE scanner (nRF Connect) sees an advertiser with manufacturer data starting `FF FF 43 50 01 00`.
- [ ] Optional: with nRF Connect connect and read INFO (`5c1d0002-…`): 25 bytes, zone `44 32 00 00`.

If this fails, stop here and send the serial log: it decides whether BLE through the C6 works on this firmware.

## 3. Two badges

- [ ] Badge B as painter: `scanning` → `connecting` → `connected ready` within ~5 s. Badge A: `painters 1`.
- [ ] Paint on B: the pixel shows on A within a second; on B the hollow pending marker disappears.
- [ ] Paint on A: the pixel shows on B.
- [ ] Custom colour `#123456` on B appears exactly on A (24-bit colour end to end).
- [ ] Hold `P` + arrows on B for a long line: no pixels lost (compare both screens).
- [ ] Wrong passphrase on B (Setup): B stays `not authorized`, A shows "painter rejected". Nothing painted.

## 4. Interruptions

- [ ] Walk B away until it disconnects, paint a few pixels on A, come back: B reconnects and shows A's pixels.
- [ ] Paint on B, wait a second, switch A off (power, not Exit), switch it back on and start the beacon:
      everything B showed as confirmed is still there (log: `replayed N logged events`).
- [ ] Paint on B while A is off: pixels stay pending; after A is back they are sent again, without doubles.
- [ ] Restart B: after reconnecting it shows its cached canvas briefly, then the fresh one.

## 5. Range (rough numbers)

- [ ] Smoothed RSSI (beacon list in the menu) at 1 m, 3 m, 10 m, and with the badge worn behind the body.
- [ ] Distance where B loses the connection.

Report: which steps passed, serial logs of failures, the RSSI numbers.

## 6. Bluetooth and beacon (since CPC 0.1.1)

Keep a serial log running on the badge under test when something fails:
`idf.py -p /dev/ttyUSB0 monitor` in `cpc-badge-app` (same ESP-IDF environment as the build).

- [ ] Beacon badge: choose Beacon. The Beacon Status screen shows STARTING with the running step and seconds, then
      **Service: ACTIVE**, **Advertising: ACTIVE**, a BLE address and the C6 firmware version on F2. Note how long
      each step took. If it ends in FAILED: note step and error, press R (retry) once, note the result.
- [ ] If the screen freezes (no seconds counting) or turns blue: keep the serial log; restart CPP and note the
      "previous run stopped in: …" line on the start screen.
- [ ] Painter badge: header goes `Bluetooth starting` → `scanning: no beacon` → `beacon detected` → `connecting`
      → `authorizing` → `ready`. F2 shows Scanner Active, Beacon Detected with RSSI, Authorization Authorized.
- [ ] Beacon Status lists the painter as authorized with a signal value (dBm).
- [ ] Different venue passphrase on the painter: Authorization says "Not authorized: beacon … refused"; header
      `not authorized by beacon` (not "no beacon").
- [ ] Different venue ID on the painter: Beacon "Not detected (only beacons of another venue ID)".
- [ ] Bluetooth OFF on the painter (F2, Enter): Stopping → Disabled; header `Bluetooth off`. ON again: back to
      `ready` without restarting CPP. Same on the beacon: Service OFF, then ACTIVE again; the painter reconnects.
- [ ] Draw on both badges while Bluetooth is on; drawing on the beacon also works while its Bluetooth is off.
- [ ] Beacon menu: Export saved drawing to SD card (with a card inserted, after drawing and waiting 10 s). Open the
      file on a computer in the installer's *Current Drawing Status*: same picture as the badge.
- [ ] Exit to the launcher and start CPP again: no "previous run stopped" warning after a normal exit.

## 9. CPP 0.2.1 hardware test (two WHY2025 badges)

Only results from a physical badge count here; record them in `HARDWARE_TEST_REPORT.md` with date, badge
(A/B) and the start-screen version (`CPP 0.2.1 (revision 4)`). Keep a serial log running on at least one badge
(`idf.py -p /dev/ttyUSB0 monitor` in `cpc-badge-app`, side port) and keep `build/why2025/application.elf` of the
installed build: a blue screen can then be decoded. Install only with the web flasher (never `idf.py flash`).

**Before:** note the launcher's app list and one WiFi network the launcher knows.

### 9a. The beacon crash (most important)

- [ ] 1. Badge A: Setup → zone **Z9** (never used) → Beacon. Status screen reaches *Advertising: painters can connect*. No blue screen.
- [ ] 2. Draw a few pixels on A (or from badge B as painter). Wait at least 15 s (snapshot every 10 s).
- [ ] 3. Esc → launcher (the saved drawing for Z9 is now in `/int/cpc/`).
- [ ] 4. Start CPP on A again → Beacon (same venue, zone Z9). **No blue screen**; the drawing is back.
- [ ] 5. Repeat step 4 three times in a row.
- [ ] 6. Zone **D2** (the zone used before 0.2.1, if it has a saved file): Beacon starts, the old drawing is back.
- [ ] 7. A third zone (e.g. A1): draw, exit, restart: each zone keeps its own drawing.

### 9b. The Bluetooth switch

- [ ] 8. Start screen shows `Bluetooth: OFF`. **B** → `STARTING…` (step named) → `ON` within about 10 s.
- [ ] 9. **B** again → `STOPPING` → `OFF`. Press B quickly twice: the second press says "please wait".
- [ ] 10. B on before the role, then **Painter**: the header goes to *searching…* without another Bluetooth start.
- [ ] 11. In Painter: B (and F1 menu → Bluetooth) switches off → header *Bluetooth off (B: on)*; B → on → searching again.
- [ ] 12. B on before the role, then **Beacon**: status screen *Bluetooth on, advertising starting* → *Advertising: painters can connect*.
- [ ] 13. In Beacon: B off → *Bluetooth off: painters cannot find this beacon*; painter B loses the beacon; B on → advertising again, painter reconnects.
- [ ] 14. Ten ON/OFF cycles on one badge: still works; note `heap` in the serial log before and after if shown.

### 9c. Two badges

- [ ] 15. A Beacon, B Painter: B shows *beacon found* → *beacon selected: connecting* → *connected: authorizing* → *connected: draw!*
- [ ] 16. Painter menu: choose this beacon (manual), and *prefer this beacon*; both still work.
- [ ] 17. Draw on B: appears on A within about a second; draw on A: appears on B.
- [ ] 18. Walk away with B until it loses the beacon, come back: it reconnects by itself.
- [ ] 19. Switch Bluetooth off and on on the beacon during a session: the painter reconnects, the drawing is intact.
- [ ] 20. Wrong passphrase on B: *refused by beacon*; other venue ID: *only beacons of another venue*.

### 9d. Nothing else changed

- [ ] 21. Launcher starts; all other apps still listed and start.
- [ ] 22. The noted WiFi network still connects from the launcher.
- [ ] 23. The saved drawings are still there (steps 4, 6, 7 after the other tests).
- [ ] 24. The flasher's confirmation for 0.2.1 listed only regions inside 0x420000–0xC1FFFF.

### 9e. When Bluetooth is not available

- [ ] 25. If a start fails: the start screen shows `Bluetooth: ERROR` and the step; B tries again. Note the step and error.

## 10. CPP 0.3.0 hardware test (two WHY2025 badges)

Badge A = beacon, badge B = painter, both on 0.3.0, same venue ID and passphrase. Serial log on the beacon if
possible. Note pass/fail per item in `HARDWARE_TEST_REPORT.md`; nothing here has been run on hardware yet.

### 10a. Upgrade and "not placed"

- [ ] 1. A was a 0.2.x beacon on D2: after installing 0.3.0 the start screen says *Beacon position: not placed*.
- [ ] 2. A → Beacon: status screen *Grid position: not placed*; B's beacon list shows `--  beacon …  (not placed)`;
  B does **not** connect by itself.
- [ ] 3. On A, drawing says "place this beacon first".

### 10b. Placing on the beacon itself

- [ ] 4. A: Esc → Beacon → Position → `A1` → Enter: header `A1  BEACON ACTIVE`; B finds it and connects (auto).
- [ ] 5. A: Position → `d3` → `D3`. B is disconnected and reconnects to D3 within a few seconds; B's list shows `D3`.
- [ ] 6. A: Position → `D2`: the old 0.2.x D2 drawing is back on A and on B.
- [ ] 7. A: Position → `AA12`: accepted. Invalid input `1A`, `A0`, `AAA1`, `A100`: refused with a message, position unchanged.
- [ ] 8. Draw on D2, move to AA12, back to D2: the D2 drawing is intact.

### 10c. Placing from the painter (BLE)

- [ ] 9. B connected to A: Esc → Beacon → Position → `C4`: B shows "beacon placed: C4 (it reconnects now)"; A's header shows `C4`.
- [ ] 10. A changes it to `C5` on its own badge: B reconnects and shows `C5` (header, list, Position entry).
- [ ] 11. B: Position → `C5` again: "beacon was already there".
- [ ] 12. B: Position → empty → Enter: A becomes *not placed*; B shows *connected: beacon not placed*; drawing on B is refused.
- [ ] 13. B: choose the unplaced A (Choose beacon…), Position → `B2`: A placed again.

### 10d. Restart, reconnect, conflicts

- [ ] 14. Restart A (launcher → CPP → Beacon): position and drawing kept; B reconnects and shows the same position.
- [ ] 15. Restart B: it learns A's position again from the advertisement.
- [ ] 16. Bluetooth off/on on A during a session: position unchanged.
- [ ] 17. Conflict (needs a third badge C as painter, or B and A at the same moment): B and C both connected; both open
  Position and press Enter within a second with different cells: one wins, the other shows "someone placed it
  meanwhile: now …"; A shows the winner. Neither older value comes back.
- [ ] 18. With two beacons (A on D3, a second one on E4): B refuses to place A on `E4` ("E4 already has beacon …").

### 10e. Screen orientation

- [ ] 19a. Start CPP with the badge held normally: start screen, canvas and menu are upright (0.2.2 showed them tilted).
- [ ] 19b. Turn the badge a quarter, half and three quarters: after about half a second the picture turns along and
  stays upright; lying flat it keeps the last orientation.
- [ ] 19c. Fn + R (short beep): automatic rotation off: the picture goes back to upright for the badge held normally and
  no longer turns; Fn + R again: on. The launcher shows the same setting afterwards.
- [ ] 19d. Drawing, menus and the beacon list work in every orientation; note how the arrow keys feel when turned.

### 10f. Nothing else changed

- [ ] 19. Painter: drawing, colours, eraser, pen, custom colours as in 0.2.2; *connected: draw!* on a placed beacon.
- [ ] 20. Manual and preferred selection, *Resync canvas*, Bluetooth on/off (B and Settings), F2/F3, help (H), export
  on the beacon (*Beacon → Export drawing to SD card*).
- [ ] 21. A 0.2.2 painter with a 0.3.0 beacon placed on D3: connects and draws (mixed versions).
- [ ] 22. Launcher, other apps and WiFi settings unchanged; the flasher's confirmation listed only regions inside AppFS.
