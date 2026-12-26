# Beacon positions on the grid (CPP 0.3.0)

How a beacon gets its place on the venue grid, how every badge learns it, and what happens when two badges place
the same beacon at the same time.

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

## What existed before 0.3.0

| | Up to 0.2.2 |
| --- | --- |
| Grid position of a beacon | its **zone ID** (`D2`, `B12`): set once in Setup on the beacon badge itself |
| Default | **`D2` for every beacon** (`settings_defaults()` in `cpc-badge-app/main/store.c`): a beacon nobody configured still said "I am D2" |
| Shared with other badges | yes, already: the zone is in the beacon's advertisement and in its INFO characteristic |
| Canvas | one canvas per venue and zone, held by the beacon (`/int/cpc/<venue>_<zone>.bin`) |
| Changing it | only in Setup before choosing the role; never from another badge; no check of the label |

So the zone already *was* the position and already was shared. Missing were: a state "not placed", placing a beacon
from another badge, and protection against conflicting changes.

## Three states, kept apart

| State | Meaning | Where you see it |
| --- | --- | --- |
| **Found** | a painter hears the beacon (advertisement of this venue) | *Beacon → Choose beacon…* list, header *beacon found* |
| **Selected / connected** | a painter is connected to it and authorized | header *connected: …* |
| **Placed** | the beacon has a grid position that a person gave it | the zone in the header and list; *Position: D3* |

A beacon that nobody placed shows **"not placed"** (list: `--  (not placed)`, beacon status: *Grid position: not
placed*). Nothing assumes a default cell.

## Grid labels

Column letters, then the row number: `A1`, `D3`, `D2`, `AA12` (one or two letters, number 1–99 without a leading
zero, at most 4 characters, stored upper case). Typing `d3` gives `D3`. Empty input removes the beacon from the grid.
Checked by `cpc_zone_label_valid()` (`cpc-core`).

## Placing a beacon

| On | Steps |
| --- | --- |
| the beacon badge itself | Esc → *Beacon* → *Position* → type `D3` → Enter (or Setup → *Beacon position* before choosing the role) |
| a painter badge | connect to the beacon (for a beacon that is not placed: Esc → *Beacon* → *Choose beacon…* → pick it), then Esc → *Beacon* → *Position* → `D3` → Enter |

Removing: the same, with the field emptied. A painter refuses a cell that another beacon it hears already holds.

What the beacon does on a change: it saves the canvas of its old zone, stores the new position (NVS), loads the
canvas of the new zone (an earlier drawing of that zone comes back), disconnects its painters (they reconnect and
fetch the new canvas; unconfirmed pixels of the old zone are dropped by the painters) and advertises the new zone.
A beacon that is not placed keeps no canvas, accepts no pixels and is skipped by automatic beacon selection; painters
can still connect to it, to place it.

## How positions are shared

No second synchronisation mechanism: the beacon is the authority for its own position, exactly as it is for its
canvas.

- **Advertisement** (existing, unchanged format): the zone field carries the position; all-zero means not placed,
  and the "open" flag is off while not placed. Every badge in range learns a change within a second.
- **POSITION characteristic** `5c1d0008` (new, protocol 1.1): read = zone + position version; write = a signed request
  from an authorized painter. Byte layout: `docs/BLE_GATT.md`.
- **After a restart** the beacon reads its position and version from NVS (settings version 2) and advertises it again.
- **A badge connecting later** reads the current position from the advertisement and the POSITION characteristic.

## Conflicts: version and compare-and-set

Each beacon keeps a **position version** (0 = never placed, +1 for every change). A request carries the version the
sender last saw (`base_version`). The beacon (`cpc_position_apply`):

| Request | Result |
| --- | --- |
| the position the beacon already has | **UNCHANGED**, whatever the version (repeated and duplicated messages do nothing) |
| based on the current version | **APPLIED**, version + 1 |
| based on an older version | **STALE**: refused; the answer carries the current position and version |
| not a grid label | **INVALID** |
| not authorized / wrong signature | **UNAUTH** / **BAD_MAC** |

Two badges that place the same beacon almost at once are both based on the same version: the request that reaches the
beacon first is applied, the second is refused as stale and that painter is shown the new position ("someone placed it
meanwhile: now A1"). An old or delayed message can therefore never overwrite a newer placement, and no clocks are
involved (badges have no common time). The request is signed with the painter's session key and bound to the beacon
ID, so it cannot be replayed on another link or sent to another beacon.

Covered by desktop tests: `cpc-core/tests/test_core.c` (`test_position`, `test_position_sync`: two painters and one
beacon through the real wire formats), `cpc-badge-app/test/test_edit.c` (input, settings upgrade, duplicate cell),
`test_menu.c`, `test_btstate.c`.

## Upgrading from 0.2.x

Settings saved by 0.2.x have no position version. On the first start of 0.3.0:

- zone **`D2` becomes "not placed"**: it was the default for every beacon, so it cannot be told apart from a real
  placement. The D2 drawing stays on the badge: placing the beacon on D2 again brings it back.
- any other zone (`B12`) stays placed, with position version 1.
- a zone that is not a grid label (allowed before 0.3.0, e.g. `HALL`) is kept; it can be changed to a grid label
  but not typed again.

## Limits

- **Two beacons on one cell** are not prevented between beacons (beacons do not listen to each other). A painter
  refuses to place a beacon on a cell another heard beacon holds, and the list shows both zones, but a beacon placed
  on its own badge is not checked.
- Any authorized painter of the venue (same venue ID and passphrase) can move or remove a beacon.
- A 0.2.x painter does not see beacons that are not placed (they are not open) and cannot place beacons. A 0.2.x
  painter set to manual selection on a beacon that is not placed keeps retrying the connection.
- A 0.2.x beacon has no POSITION characteristic: a 0.3.0 painter shows no *Position* entry for it.
- Not tested on hardware yet: `HARDWARE_TEST_REPORT.md`.
