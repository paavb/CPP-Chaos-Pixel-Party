# Bluetooth architecture (CPP 0.2.1)

How Bluetooth is brought up, switched and shown, and why the 0.2.1 design is safe. Protocol bytes:
`docs/BLE_GATT.md`. Hardware facts: `HARDWARE_COMPATIBILITY.md`.

## The layers

| # | Layer | What it is in CPP | Who controls it |
| --- | --- | --- | --- |
| 1 | ESP32-P4 | the badge's main processor: runs the launcher, CPP, the NimBLE host | — |
| 2 | ESP32-C6 | the connectivity co-processor: runs ESP-Hosted firmware with its BLE controller (and WiFi). **Never flashed or changed by CPP.** | its own firmware |
| 3 | ESP-Hosted link | SDIO link P4 ↔ C6. Started by `wifi_remote_initialize()` (tanmatsu-wifi) and `esp_hosted_connect_to_slave()`. Carries WiFi **and** Bluetooth. | CPP brings it up once per run; never takes it down |
| 4 | BLE controller | on the C6, switched by RPC: `esp_hosted_bt_controller_init/enable/disable/deinit` | CPP's Bluetooth switch |
| 5 | NimBLE host | on the P4: `nimble_port_init`, host task, `nimble_port_stop/deinit`. HCI over ESP-Hosted VHCI. | CPP's Bluetooth switch |
| 6 | BLE scanner | painter only: passive scan (`ble_gap_disc`) | painter task, once the host is in sync |
| 7 | BLE advertising | beacon only: `ble_gap_adv_start` with CPC manufacturer data | beacon, once the host is in sync |
| 8 | CPP roles | Painter (central) and Beacon (peripheral + GATT server + zone authority) | the user, once per app run |

## Threads

| Task | Core | Stack | Does |
| --- | --- | --- | --- |
| main (`app_main`) | — | 16 KB | keys, drawing, role start, beacon persistence, status checks |
| `cpc-bt` | 1 | 6 KB | **every** Bluetooth ON/OFF, one request at a time (`btstate.c` sequence) |
| NimBLE host | 0 (config) | 4 KB | NimBLE callbacks: sync, GAP and GATT events |
| `cpc-notify` (beacon) | 1 | 4 KB | sends notifications outside the NimBLE callbacks |
| `cpc-painter` (painter) | 1 | 6 KB | painter session (connect, authorize, snapshot, events) |

The app state is shared under one recursive mutex (`app_lock`). Stack frames are limited to 2048 bytes per
function at build time (`-Werror=frame-larger-than=2048`), see `docs/DEVELOPMENT_HISTORY.md` (0.2.1).

## What changed in 0.2.1, and why

**Before (0.1.1 – 0.2.0):** the `cpc-bt` task and its request queue were created by `ble_setup()` when a role
started, together with the role's callbacks (including the GATT services). Before a role there was nothing to
send a request to, so the Bluetooth screen could only say "Bluetooth starts with Painter or Beacon".

**Options considered:**

1. *Bluetooth infrastructure from app start, beacon services always registered, role activated later* (chosen).
2. *Register services only when Beacon is chosen*: if Bluetooth was switched on before the role, choosing Beacon
   would need a host restart (NimBLE only accepts GATT services before the host starts) — a stop/start the user
   would see on every beacon start, and the same cost again for each later role change.
3. *Keep Bluetooth unavailable before the role*: rejected by the requirement.

**Chosen design:**

- `ble_init()` runs once in `app_main`: it creates the request queue, the host-exit semaphore and the `cpc-bt`
  task. No radio is touched yet.
- At **every** Bluetooth start the BLE task registers the beacon's GATT service (`beacon_register_services`),
  whatever the role. A painter never advertises, so nobody can connect to it as a peripheral; the service's
  access handler refuses any connection that the beacon role did not accept itself (`conn_find`).
- `ble_set_role()` attaches the role's callbacks (`on_sync`, `on_stop`) when Painter or Beacon starts. If the
  host is already in sync (Bluetooth switched on before), the role's `on_sync` runs at once: the painter may
  scan, the beacon advertises. Both are idempotent, so a sync callback arriving at the same moment does no harm.
- Choosing a role switches Bluetooth on if it is off or failed: a role without Bluetooth does nothing useful.
  The user can switch it off again in the role.

**Why this is safe:**

- No double initialisation: the transport (C6 power, ESP-Hosted, link) is brought up once per app run and
  remembered step by step (`bt_info_t.transport`); a step that failed is retried, a step that succeeded never
  runs again. Controller and host are brought up and taken down as a pair, tracked in `bt_info_t.up`; a start
  after a failed start first takes down exactly what is up.
- No overlapping start and stop: all requests go through one queue to one task. The UI only sends a request
  when `bt_switch_action()` says the switch is free; `pending` is set when a request is queued and cleared when
  the task has finished it, so a second press while busy is answered with "please wait".
- OFF never touches the transport: `nimble_port_stop` → `nimble_port_deinit` → controller disable → controller
  deinit. ESP-Hosted (and therefore WiFi) stays up; the C6 is not restarted. Tested: 25 ON/OFF cycles call
  ESP-Hosted's initialisation exactly once and the OFF sequence contains no transport call.
- The launcher is not affected: CPP only uses its own AppFS app, its own NVS namespace (`cpc`) and its files in
  `/int/cpc`; NimBLE does not persist bonding data (`CONFIG_BT_NIMBLE_NVS_PERSIST=n`).
- The screen never claims more than was confirmed: ON only after the host is in sync, OFF only after every stop
  step succeeded, advertising ACTIVE only after NimBLE reported it within the last 3 seconds.
- No memory growth on repeated switching: the task, queue and semaphore are created once; NimBLE's own
  memory is released by `nimble_port_deinit` and taken again by `nimble_port_init` (the same cycle
  that 0.1.1 introduced for OFF/ON). Not yet measured on hardware: see the test plan (heap after 10 cycles).

## The switch

One rule (`btstate.c`), used by every place where Bluetooth can be switched:

| State | Shown | B does |
| --- | --- | --- |
| OFF | `Bluetooth: OFF` | switch on |
| request queued | `Bluetooth: STARTING` / `STOPPING` | nothing: "please wait" |
| STARTING | `Bluetooth: STARTING (step)` | nothing: "please wait" |
| ON | `Bluetooth: ON` | switch off |
| STOPPING | `Bluetooth: STOPPING` | nothing: "please wait" |
| FAILED | `Bluetooth: ERROR (step)` + the error | try again |

| Where | Key |
| --- | --- |
| start screen (before the role) | **B** switches; F2 details |
| Painter canvas | **B** switches; F1 menu → "Bluetooth: …" switches; F2 details |
| Beacon canvas | **B** switches; F1 menu → "Bluetooth: …" switches; F2 details; F3 Beacon status |
| Beacon status screen | **B** switches; R tries again after an error |
| Bluetooth screen | **B**, Enter or Space switch; R tries again |

While a text or colour is being typed (Setup fields, `#RRGGBB`), B is a letter, not the switch.

## What the user sees

**Beacon** (`beacon_phase`): Bluetooth and advertising are separate facts — a running controller does not mean
painters can connect.

| Phase | Label |
| --- | --- |
| Bluetooth off | Bluetooth off: painters cannot find this beacon |
| Bluetooth starting | Bluetooth starting |
| Bluetooth on, advertising not confirmed | Bluetooth on, advertising starting |
| Advertising confirmed | Advertising: painters can connect |
| All painter places taken | Advertising paused: all painter places taken |
| Bluetooth failed, GATT failed or advertising refused | Beacon error |

**Painter** (`painter_diagnose`, most fundamental first): Bluetooth not available · Bluetooth off (B: on) ·
Bluetooth starting · cannot search for beacons · searching: no beacon found · only beacons of another venue ·
beacon found · beacon selected: connecting · connected: authorizing · connected: draw! · refused by beacon.
Choosing a beacon, the selection modes (auto, manual, preferred) and "prefer this beacon" are unchanged.

## Failure handling

| Failure | Result |
| --- | --- |
| a bring-up step fails | `ERROR (step)` with the error code; what came up is taken down on the next try; B tries again |
| the controller init answers "link not up" | retried 10 × 300 ms (ESP-Hosted reports the link a little later) |
| no HCI sync within 10 s | `ERROR (host/controller sync)`; the host task is stopped on the next try or OFF |
| a stop step fails | `ERROR (step)`, never "OFF"; B tries the rest again |
| the BLE task cannot be created (out of memory) | Bluetooth `ERROR`, the app keeps running without it |
| a crash or hang during a start | the next start shows where the previous run stopped (`/int/cpc/bt_trace.txt`) |
| a crash anywhere | `PANIC_PRINT_HALT`: the chip halts and the display turns blue (see the history); the serial log names it |
