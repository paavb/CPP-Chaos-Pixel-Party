# CPC Public Web Interface

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Required page structure

The page has three main sections in this order.

### 1. Real venue map with indexed grid

- Display the original venue map/floor plan as supplied.
- Do not redraw, cartoonize, stylize or edit the source map itself.
- Overlay a transparent grid as a separate layer.
- Show stable zone labels such as A1, A2, B1, D2.
- Show beacon markers and status where known.
- Support zoom and pan.
- Selecting a cell reveals zone ID, beacon assignment/status and artwork preview.
- Grid must stay aligned with map under zoom and responsive resizing.
- Map asset and grid configuration must be independently replaceable/versioned.

The surrounding UI may use a colourful, playful exploration/adventure-map visual language. That style applies to interface chrome, labels and controls, not to the underlying map.

### 2. Current artwork for the entire area

- Show the combined artwork for the selected venue/floor.
- Compose it from zone canvases using venue configuration.
- Preserve crisp pixels; disable smoothing/interpolation.
- Support fit-to-area and zoom.
- Make it clear that this is the current overall collaborative drawing.

### 3. Read-only drawing web interface

- Interactive spectator canvas.
- Pan, zoom and inspect zones.
- Show selected zone ID and optional event/activity information.
- No drawing tools, edit controls, upload, write API or public mutation actions.
- Make read-only status clear.

## Other elements

- Venue and floor selector.
- Recent activity and last update.
- Beacon status and connected counts only when sourced from actual data.
- Responsive desktop/tablet/mobile layouts.
- Accessible contrast and keyboard navigation.

## Data and live updates

Develop against mock JSON fixtures first. Define versioned data contracts for venue configuration, zone snapshots and events. Later an optional relay can publish updates using WebSocket, SSE or another justified transport.

The browser is a spectator. It does not connect directly to badge BLE and does not authorize painting.
