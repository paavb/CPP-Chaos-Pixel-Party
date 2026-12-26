# CPC BLE protocol v1.1 and v2.0 (as implemented)

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

All integers little-endian. Zone IDs are 4 bytes, upper case, NUL-padded (`"D2\0\0"`). A zone is a grid cell
(`A1`, `D3`, `AA12`); all zero means the beacon is **not placed** (1.1, CPP 0.3.0).

**Version 1.1 (CPP 0.3.0)** adds the POSITION characteristic and the POS notification; nothing else changes.
1.0 and 1.1 badges work together (both check only the major version); a 1.0 painter cannot place beacons and does
not connect to a beacon that is not placed. Design and conflict rules: `docs/BEACON_POSITIONING.md`.
Implementation: `cpc-core` (codecs, crypto, selection), `cpc-badge-app/main/ble_beacon.c`, `ble_painter.c`.

**Version 2.0 (CPP 0.4.0)** is the same protocol for the 48 x 48 canvas. Only these values differ:

| Where | 40 x 36 (1.1) | 48 x 48 (2.0) |
| --- | --- | --- |
| Advertisement, major and minor (offsets 4, 5) | 1, 1 | 2, 0 |
| INFO, major and minor (0, 1) | 1, 1 | 2, 0 |
| INFO, config version (6) | 1 | 2 |
| INFO, width and height (12, 14) | 40, 36 | 48, 48 |
| EVENT, major (0) and config version (2) | 1, 1 | 2, 2 |
| SNAPSHOT, total size | 4,320 | 6,912 |

The only valid pairs of major and config version are (1, 1) and (2, 2). A beacon with another major is ignored. A
beacon runs one of the two at a time and refuses an event of the other with status 5; an unknown major gets status 6.
A painter takes the canvas from the advertisement and disconnects if INFO does not fit it.

## Advertisement (beacon → everyone)

Legacy advertising, connectable, 100–150 ms. Flags + manufacturer data (AD type 0xFF), 19 bytes. Public data only.

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 2 | company ID 0xFFFF (testing; to be replaced by a registered ID or a 16-bit service UUID) |
| 2 | 2 | magic `'C' 'P'` |
| 4 | 1+1 | protocol major, minor (1.1 or 2.0) |
| 6 | 4 | venue token = first 4 bytes of SHA-256(venue ID) |
| 10 | 4 | beacon ID (from the badge's MAC) |
| 14 | 4 | zone ID |
| 18 | 1 | flags (bit 0: accepting painters; off while the beacon is not placed, 1.1) |

Painters scan passively and ignore everything that does not decode or has another venue token.

## Selection (painter)

RSSI is smoothed (EMA α = 0.2). A beacon is eligible when heard within 5 s, smoothed RSSI ≥ −90 dBm and heard for
at least 1.5 s (dwell). Auto mode connects to the strongest eligible beacon and hands over only when another is
8 dB stronger (hysteresis). Manual mode uses the chosen beacon; preferred mode uses the preferred beacon when
eligible, else auto. The painter keeps scanning while connected. All thresholds are first guesses.

## GATT service `5c1d0001-0f0e-4c9a-a3e2-7c9d5a6b2e10`

Characteristic UUIDs: same base, `5c1d000X`.

| X | Name | Props | Value |
| --- | --- | --- | --- |
| 02 | INFO | read | major, minor, venue_token(4), config_version(2), zone(4), w(2), h(2), beacon_id(4), head_seq(4), flags = 25 B |
| 03 | CHALLENGE | read | 16 random bytes, new on every read; one use |
| 04 | AUTH | write / read | write: device_id(4), painter_nonce(16), HMAC(32). Read: status(1), ttl_s(2), beacon proof(16) |
| 05 | SNAPSHOT | write / read | write: offset(2). Read: offset(2), total(2), up to 200 bytes of RGB canvas from offset. Needs authorization |
| 06 | EVENT | write | one 44-byte drawing event |
| 07 | NOTIFY | notify | ACK, PIXEL or POS messages |
| 08 | POSITION | read / write | 1.1. Read: zone(4), position version(4), flags(1, bit 0 placed) = 9 B. Write (authorized): base_version(4), zone(4, all zero = remove), device_id(4), mac(8) = 20 B; mac = HMAC-SHA256(session key, `"CPC-POS-1"` \| beacon_id \| bytes 0..11), truncated. The answer comes as a POS notification |

Sequence: connect → MTU exchange (256 preferred, ≥ 47 required) → discover → read INFO (venue, version, canvas
size must match) → read CHALLENGE → write AUTH → read AUTH (check status and beacon proof) → subscribe NOTIFY →
snapshot → send events.

Loading while others draw (CPP 0.3.1): notifications are on before the first read and every accepted pixel that
arrives during loading is kept. INFO is read before (head0) and after (head1). When all numbers from head0 + 1 to
head1 have arrived, the kept pixels above head0 are repeated on the snapshot in order and the canvas is good. If one is
missing after 1.5 s, or the keeping buffer (512) is full, the painter loads again, at most three times.

## Drawing event (44 bytes)

| Off | Size | Field |
| --- | --- | --- |
| 0 | 1 | protocol major |
| 1 | 1 | op: 1 paint, 2 erase |
| 2 | 2 | venue config version |
| 4 | 4 | venue token |
| 8 | 4 | zone |
| 12 | 8 | event ID: (random boot nonce << 32) \| per-boot counter |
| 20 | 4 | device ID (must equal the authenticated one) |
| 24 | 4 | sequence: 0 from the painter, assigned by the beacon |
| 28 | 2+2 | x, y |
| 32 | 3 | R, G, B (full 24-bit) |
| 35 | 1 | reserved 0 |
| 36 | 8 | HMAC-SHA256(session key, bytes 0..35 with seq = 0), truncated |

## Notifications

- ACK (14 B, to the sender): 0x01, event_id(8), seq(4), status(1). Status: 0 accepted, 1 duplicate (seq of the
  original), 2 out of bounds, 3 not authorized (painter re-authenticates and resends), 4 bad MAC, 5 wrong
  venue/version/zone, 6 malformed.
- PIXEL (16 B, to other authorized painters): 0x02, seq(4), x(2), y(2), R, G, B, device_id(4).
- POS (10 B, to the writer of POSITION; 1.1): 0x03, status(1), zone(4), version(4): the position after the request.
  Status: 0 applied, 1 unchanged, 2 stale (based on an older version: refused), 3 invalid label, 4 not authorized,
  5 bad MAC. After "applied" the beacon saves its old canvas, switches to the new zone's canvas and disconnects its
  painters; they reconnect.

Ordering never uses clocks: the beacon's sequence number per zone is the order. A painter that sees a gap in
sequence numbers fetches the snapshot again. Retries reuse the event ID, so the beacon applies an event once
(duplicate memory: the last 512 event IDs, saved with the canvas).

## Persistence (beacon)

Every 0.5 s, accepted events are appended to `/int/cpc/<venue_token>_<zone>.log` (44-byte records with their
sequence numbers, fsync'd). Every 10 s with changes, a snapshot goes to `…_<zone>.bin` (canvas, head_seq, duplicate
memory, CRC32; tmp file + rename) and the log is cleared. On start the beacon loads the snapshot and replays the
log; only the next sequence number is accepted, so a torn or duplicated log can never create a gap or a double.
An acknowledged pixel can be lost only in a power cut within about 0.5 s of its acknowledgement. An unreadable
snapshot is renamed `.bad`, never overwritten. (A relay will need the log kept longer: Phase 7.)
The 48 x 48 canvas has its own files, `…_<zone>.f2.bin` and `.f2.log` (0.4.0).
