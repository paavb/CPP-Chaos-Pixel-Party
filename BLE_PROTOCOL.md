# CPC BLE Protocol — Initial Requirements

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
