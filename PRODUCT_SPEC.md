# CPC Product Specification

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Product concept

Chaos Paint Canvas is a shared pixel-art canvas tied to physical zones in an event venue. A visitor uses a WHY2025 badge to draw only when their badge is near and authenticated by a beacon assigned to that zone.

## User experience principles

- Walk into a zone; the badge discovers its beacon automatically.
- No need to open system Bluetooth settings or manually pair devices.
- The badge shows a clear zone label, e.g. D2, and drawing authorization.
- Drawing should feel immediate and playful.
- The website is a public window into the event artwork, not a way to bypass physical access.
- Nickname is optional; blank means anonymous.

## User roles

- Painter: uses a badge to draw in an authorized zone.
- Beacon operator: operates a badge in beacon mode and assigns/hosts one or more zones according to configured permissions.
- Spectator: views the public website in read-only mode.
- Venue administrator: prepares map, floors, grid and beacon assignments.

## Initial scope

- Two WHY2025 badges.
- One beacon zone.
- BLE discovery and authenticated drawing if supported by existing firmware.
- Local persistence.
- Desktop-testable core.
- Web interface mock data.

## Drawing semantics

- A physical square maps to a configurable digital pixel region.
- The beacon validates writes for its assigned square.
- Accepted operations have unique event IDs.
- Duplicate events are ignored.
- Existing artwork survives disconnects and beacon restarts.
- Conflict and replication policy must be explicit; do not rely on unsynchronised device clocks.

## Public web page

Show, from top to bottom:
1. Genuine unedited venue map with transparent indexed grid overlay.
2. Current combined artwork for the entire selected venue/floor.
3. Read-only interactive drawing viewer.

The website may display beacon status and recent activity where data is available. It cannot grant drawing permission.
