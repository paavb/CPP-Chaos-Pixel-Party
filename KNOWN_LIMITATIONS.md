# Known limitations – CPP 0.2.1 (test build)

## New in 0.2.1

- 0.2.1 has not been built with ESP-IDF in the preparation workspace nor run on a badge yet.
- Memory use over many Bluetooth on/off cycles is not measured on hardware yet.
- Choosing Painter or Beacon switches Bluetooth on, also when it was switched off on the start screen.
- A crash still shows as a blue screen (the WHY2025 configuration halts the chip on a panic); only the serial log
  names the cause.

## From 0.2.0

> Experimental software, developed with the assistance of AI tools; not comprehensively tested or independently
> audited. Functionality, compatibility and reliability are not guaranteed.

## Testing

- CPP 0.2.0 was built and installed by the owner; its beacon crashed with a saved zone (fixed in 0.2.1).
- Bluetooth between badges, Bluetooth OFF/ON (stopping and restarting the ESP32-C6's controller over ESP-Hosted),
  reconnection and the SD export are untested on hardware or tested only once.
- The web flasher is tested against a simulated badge and once against real badges (CPC 0.1.0 install); not yet with
  this release.

## Functionality

- No physical location source (no GPS): a beacon's location is its configured zone. Signal strength (RSSI) is shown
  as measured, never as a distance.
- Painters that only listen cannot be seen by a beacon (BLE scanning is passive); connected painters are listed.
- One zone per beacon. No spectator website, relay or venue tooling yet.
- "Not authorized" means a beacon refused the badge's venue credentials; there is no operating-system scan
  permission on the badge.
- Reading saved drawings straight from the badge over USB is not available; export to SD card instead.

## Security

- The credential scheme is for home tests: one venue passphrase from which per-device keys are derived
  (`docs/SECURITY.md`). Anyone with the passphrase can join. Change the default passphrase (`cpc-home-test`) for
  anything beyond a test at home. Drawings are public by design.
- Not independently audited.

## Installation

- Web Serial only in Chrome or Edge on desktop.
- The badge must run the Tanmatsu launcher; a badge with the original BadgeVMS is refused.
- An update needs free room for the new copy next to the installed one, for a moment.
- SD-card install: the launcher keeps starting a copy already in app storage; remove it first.
- Each flasher only installs builds of its own version (rollback: `UPDATE_GUIDE.md`).

## Naming (transition from CPC)

- Visible names are CPP; technical identifiers stay CPC for compatibility: the app slug
  `io.github.chaospaintcanvas.cpc`, the beacon's Bluetooth name `CPC-<zone>`, UUID names, storage paths
  (`/int/cpc`, `/sd/cpc`, `.cpcz`), NVS namespace `cpc`, folder names `cpc-*`, log tags. A phone's Bluetooth scanner
  therefore shows beacons as `CPC-D2` etc. Full list and reasons: `docs/REBRANDING_AUDIT.md`.
- `metadata.json` has no `repository_url` yet; it is added once the GitHub address is final.

## Hardware

- WHY2025 badge only. Other Tanmatsu devices are not supported by this release.
