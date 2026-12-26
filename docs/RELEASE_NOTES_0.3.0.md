# Chaos Pixel Party 0.3.0 (revision 1) — release notes

> **Status: source ready and desktop-tested; not yet built with ESP-IDF and not yet run on a badge.** Build with
> `make release`, install with the web flasher and run `docs/TEST_PLAN.md` section 10 before tagging `v0.3.0`.
>
> This project has been developed with the assistance of AI tools. The software has not been comprehensively
> tested or independently audited. It is experimental software, and functionality, compatibility and reliability
> are not guaranteed.

## What is new

### Beacons on the grid

- **Place a beacon on a grid cell**: `A1`, `D3`, `D2`, `AA12` (column letters, row number). On the beacon itself or
  from a connected painter: Esc → *Beacon* → *Position*. Move it the same way; an empty field removes it from the grid.
- **No default position any more.** Up to 0.2.2 every beacon said `D2` unless someone changed it. A new beacon is now
  **not placed** and shown as such (header, list `--  (not placed)`, status screen). It keeps no drawing, accepts no
  pixels and painters do not connect to it automatically; they can choose it to place it.
- **Shared between badges** through the existing advertisement (the zone field) and a new POSITION characteristic
  (protocol 1.1). After a restart the beacon advertises its saved position; a badge that connects later reads it.
- **Conflicts**: every position has a version. A change is applied only when it is based on the current version; an
  older, delayed or concurrent request is refused as *stale* and the sender is shown the current position. Repeating
  the same request changes nothing. Requests are signed with the painter's session key. Details:
  `docs/BEACON_POSITIONING.md`.
- When a beacon moves, it saves the drawing of its old cell, shows the drawing of the new cell and its painters
  reconnect.

### Screen the right way up

- The picture was shown tilted a quarter turn (the WHY2025 panel is mounted turned; CPP up to 0.2.2 ignored that).
  CPP now turns its picture onto the panel and follows the badge's orientation with the accelerometer
  (**automatic rotation**, the BSP's own, as in the Tanmatsu launcher). **Fn + R** switches automatic rotation off or on
  for all apps (also in the launcher's Settings); off, the picture is upright for the badge held normally. The arrow
  keys are not turned along (same as the launcher).

### Menu and help

- **A smaller Esc menu**: Resume, Beacon, Settings, Help & About (was one list of ten). Esc opens it on Resume; Esc goes
  one step back, F1 straight to the canvas. Each page shows only what can do something right now.
- **Help** (`H` / `?`): all keys and the version.

Nothing was removed: every former menu entry is still reachable and every key works as before.

| 0.2.2 menu | 0.3.0 |
| --- | --- |
| Eraser: on/off | key `E` (the header shows ERASER) |
| Choose beacon… | Beacon → Choose beacon… |
| Beacon selection | Beacon → Selection |
| Make this beacon preferred | Beacon → Make D3 preferred |
| Resync canvas from beacon | Beacon → Resync canvas |
| Forget recent custom colours | Settings → Forget recent colours |
| Bluetooth on/off | Settings → Bluetooth (and key `B`) |
| Connection status (F2) / Beacon status (F3) | Help & About → Enter / Beacon → Beacon status (and F2 / F3) |
| Export saved drawing to SD card | Beacon → Export drawing to SD card (beacon) |
| Exit to launcher | Settings → Exit to launcher |

## Upgrading from 0.2.x: read this

- A beacon on **D2** becomes **not placed** (D2 was everyone's default, so it is not taken as a real placement). Its D2
  drawing stays on the badge: place the beacon on D2 again and it is back.
- Any other zone stays placed. Settings, nickname, colours and drawings are kept.
- Mixed versions: a 0.2.2 painter works with a placed 0.3.0 beacon; it does not see beacons that are not placed and
  cannot place beacons. A 0.3.0 painter works with a 0.2.2 beacon but cannot place it.

## Version

0.3.0, revision 1: new compatible features raise the MINOR version; the revision restarts at 1 for a new version
(`docs/RELEASING.md`). Over 0.2.2 rev 1 the flasher shows revision 1 → 1; check that the version line says 0.3.0.
Protocol 1.1 (was 1.0).

## Build

Full procedure: `docs/BUILD_RELEASE_AND_WEBFLASHER.md` (beginners: `docs/BUILD_ENVIRONMENT.md`).

```sh
. ~/esp/esp-idf-v6.0.2/export.sh
cd "<project folder>"
make test
make release        # -> cpc-installer/firmware/ (0.3.0, revision 1)
```

Keep the 0.2.2 rev 1 build first (`dist/cpp-0.2.2-rev1/`, already there). Never use `idf.py flash`.

| File | Size | SHA-256 | MD5 |
| --- | --- | --- | --- |
| `cpc-why2025.bin` (0.3.0 rev 1) | *to fill in* | *to fill in* | *to fill in* |

## Tested

| Kind | Result |
| --- | --- |
| Desktop tests (`make test`) | all green: core 695 checks (+ ASan/UBSan) incl. positions and a two-painter BLE simulation through the real wire formats; persistence 5,048; editor 108; Bluetooth state 402; menu 746; web flasher 7,850; AppFS reference reader; flasher pages 56 |
| Compiler check (`make syntax`) | 14/14 sources against the real ESP-IDF 6.0.2, NimBLE, ESP-Hosted and BSP headers, 2048-byte stack limit |
| ESP-IDF build | not yet (owner) |
| Hardware (two badges) | **not yet**: `docs/TEST_PLAN.md` section 10 |

## Known limits

- With the badge turned, the arrow keys still move in the badge's own directions (the BSP does not remap keys).
- Two beacons on one cell are not prevented between beacons; a painter refuses it, a beacon placed on its own badge
  is not checked.
- Any authorized painter of the venue can move or remove a beacon.
- A 0.2.x painter in manual mode on a beacon that is not placed keeps retrying.

## Rollback

Settings and drawings stay. The 0.2.2 rev 1 files are in `dist/cpp-0.2.2-rev1/`; serve them from a separate copy of
the flasher (`docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 6). Note: after running 0.3.0, a beacon's saved settings
are version 2; 0.2.2 does not read them and starts with its defaults (venue `home`, zone D2). Drawings stay.
