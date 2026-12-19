# CPC Venue Format — Initial Model

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Separation of concerns

Keep four things independent:
1. original map asset;
2. physical grid geometry and labels;
3. beacon-to-zone assignments;
4. digital pixel artwork.

## Venue object

Suggested fields:
- `venue_id`
- `name`
- `config_version`
- `map_assets[]`
- `floors[]`
- `created_at` (metadata only; not event ordering authority)

## Floor object

Suggested fields:
- `floor_id`
- `name`
- source map asset reference
- map coordinate system / image dimensions
- grid transform
- physical boundary
- zone definitions

## Zone object

Suggested fields:
- stable `zone_id` within config version, e.g. `D2`
- row/column index
- physical polygon or cell geometry
- optional room/public-area label
- assigned beacon ID(s)
- canvas region reference

## Grid overlay

The grid is rendered separately over the map. Define:
- origin;
- row/column count or explicit cell polygons;
- coordinate transform between map pixels/vector coordinates and venue coordinates;
- label placement;
- grid/config version.

Do not bake grid lines or labels into the original map file.

## Artwork

Each zone has an independent pixel canvas or defined region in a larger canvas. Physical cell size and pixel resolution are not the same thing. Changing physical grid geometry must trigger an explicit migration or a new canvas version.

## Map import

Future importers may support PDF, SVG, PNG/JPEG and GeoJSON. Preserve the original asset and record any derived raster/vector representation separately.
