# CPC BLE Protocol — Initial Requirements

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

This document specifies behaviour, not final UUIDs or byte layouts. Derive concrete identifiers and encoding after Phase 0 confirms supported APIs.

## Discovery advertisement

Advertise only public, non-secret metadata:
- CPC service marker / service UUID
- protocol major/minor version
- venue identifier or short public venue token
- beacon identifier
- zone identifier (e.g. D2)
- optional capability/status flags

Do not advertise private keys, passwords or long-term secrets.

## Automatic discovery

While CPC is active, painter mode scans for CPC-compatible advertisements. It should:
- ignore unrelated devices;
- recognize known/trusted beacon identities;
- show readable zone labels;
- support auto, manual and preferred-beacon selection;
- avoid repeated connect/disconnect attempts;
- use RSSI only as a rough ranking/eligibility heuristic.

Normal operation must not require OS Bluetooth settings or manual pairing prompts. Confirm actual platform permission requirements in the target firmware.

## Connection and authentication

After selecting a beacon:
1. connect using supported BLE central role;
2. discover CPC GATT service and characteristics;
3. exchange protocol capabilities;
4. perform fresh challenge-response using individual device credentials;
5. establish session authorization;
6. request zone metadata and canvas snapshot;
7. submit drawing events.

Authentication must be silent to the user during normal use, but failures must be visible and understandable.

## GATT capabilities

Candidate logical operations:
- capability/version negotiation
- identity/authentication challenge
- authentication response
- zone metadata
- canvas snapshot / chunked snapshot
- drawing event
- event acknowledgement/rejection
- session renewal/status

Final service/characteristic UUIDs, MTU and fragmentation must be based on tested hardware.

## Reliability

- Unique event IDs.
- Sequence numbers scoped to the authoritative beacon/zone.
- Idempotent processing.
- Explicit acknowledgements.
- Bounded retry and reconnect strategy.
- Snapshot resync after uncertain state.
- Do not resend a full canvas for every pixel.
- Queue local unsent work only where semantics are safe; distinguish pending from accepted pixels.

## Proximity limitations

RSSI varies with body obstruction, orientation, venue materials, interference and device placement. It is not a precise distance measurement and cannot prevent relay attacks. Use calibrated heuristics, smoothing, hysteresis and dwell time. Do not treat RSSI as cryptographic proof.

## Status in CPP 0.3.0

Protocol **1.1**: adds the POSITION characteristic (`5c1d0008`) and the POS notification, so a beacon can be placed on
the grid from a painter, with a position version against conflicting changes. A beacon that is not placed
advertises an all-zero zone with the "open" flag off. Everything below is unchanged. See `docs/BLE_GATT.md` and
`docs/BEACON_POSITIONING.md`.

## Status in CPP 0.2.0

The protocol as implemented is **CPC BLE protocol v1.0**, specified byte for byte in `docs/BLE_GATT.md`. CPP 0.2.0
does not change it:

| Element | Value in CPP 0.2.0 | Changed by the rename? |
| --- | --- | --- |
| Advertisement | manufacturer data, company ID 0xFFFF (testing), magic `'C' 'P'`, protocol 1.0, venue token, beacon ID, zone, flags | no |
| Advertised device name | `CPC-<zone>` | no (possibly used by CPC Map / CPP Android) |
| GATT service | `5c1d0001-0f0e-4c9a-a3e2-7c9d5a6b2e10` | no |
| Characteristics | `5c1d0002` … `5c1d0007` (INFO, CHALLENGE, AUTH, SNAPSHOT, EVENT, NOTIFY) | no |
| Authentication labels | `CPC-DEV-1`, `CPC-AUTH-1`, `CPC-BCN-1`, `CPC-SESS-1` | no |
| Roles | beacon = peripheral and zone authority; painter = central, passive scanner | no |
| Drawing event | 44 bytes, signed | no |

Painters recognise beacons by the manufacturer data (magic and venue token) and the service UUID, not by the
device name. Any future change to these values is a protocol version change (2.0), to be coordinated with the CPC
Map and CPP Android projects; it is not part of the rename.
