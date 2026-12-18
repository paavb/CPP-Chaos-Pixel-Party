# CPC security model (prototype) — for review

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## What is protected

Only authenticated painters near a beacon can change that beacon's zone; replayed or forged writes are rejected;
painters only trust beacons that know the venue secret. Artwork is public: confidentiality is not a goal.

## Credentials

```
venue_secret = SHA-256(venue passphrase)                    beacons hold this
device_key   = HMAC-SHA256(venue_secret, "CPC-DEV-1" | device_id)   individual per painter
session_key  = HMAC-SHA256(device_key, "CPC-SESS-1" | beacon_id | zone | beacon_nonce | painter_nonce | device_id)
```

Authentication is a fresh challenge-response: the beacon's 16-byte nonce is new for every read and used once; the
painter adds its own nonce and proves knowledge of its device key. The beacon answers with its own proof
(`CPC-BCN-1`), so the painter also authenticates the beacon. Each drawing event carries a truncated HMAC with the
session key, and its device ID must match the authenticated one. Authorization expires after 10 minutes and is
renewed in the background. No BLE pairing or bonding is used, so no OS prompts appear.

## Deviation from the brief, to be decided

The brief asks for per-device keys "or another reviewed individual credential scheme; do not rely solely on a
shared global secret". This version derives individual keys from a venue secret (key diversification):

- Good: keys differ per device, a device ID cannot be swapped, a stolen device key lets an attacker paint only
  as that one device.
- Not good enough for a public event: in this home-test version **every badge** has the passphrase (the same
  binary can be a beacon), so any badge can derive any device key. For a real event, beacons should hold the venue
  secret and painters only their own `device_key`, provisioned by an operator (for example a QR code or a
  one-time enrolment over BLE at an info desk), with a revocation list on the beacons.

## Known limits

- RSSI is not proof of distance; a relay attack (forwarding BLE between a far painter and a beacon) is not
  prevented. Shorter authorization lifetimes and event rate limits on the beacon reduce the impact.
- The 8-byte event MAC is enough against forgery for single pixels but is not a long-term signature.
- The beacon accepts at most 4 connections (`CONFIG_BT_NIMBLE_MAX_CONNECTIONS`); there is no rate limit yet.
- Change the default passphrase `cpc-home-test` for anything outside your home.
