# CPC Badge UI — Minimal Canvas-First Design

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Core principle

The WHY2025 badge is a dedicated pixel-art drawing instrument. The canvas is the product; tools are secondary.

## Layout

- Target approximately 85–90% of usable display area for the drawing canvas.
- Reserve a thin strip at the bottom for the colour palette.
- Keep status information compact, ideally in a narrow header/footer.
- Do not use large permanent toolbars or desktop-style panels.
- Verify exact screen dimensions and safe areas from the actual badge BSP.

## Colour palette

- Full-width horizontal rainbow strip at the bottom.
- Initial target: 26–32 equally sized small square swatches.
- Use a visually continuous spectrum.
- All swatches share the same dimensions.
- Selected colour gets a subtle, high-contrast outline/marker.
- Palette uses the full available width.
- Include a compact custom-colour action.

## Custom colours

- Accept HEX input in `#RRGGBB` format.
- Preview colour before confirming.
- Allow recent custom colours to be recalled where practical.
- Store colours as 24-bit RGB in the logical data model.
- Compression in storage/wire representation is permitted only if full colour fidelity remains.
- Do not impose a fixed 16-colour ceiling.

## Controls

Use physical keys for cursor movement, draw/confirm, colour navigation and menu/back where supported by verified BSP APIs. Do not invent key mappings before inspecting the keyboard driver and existing apps.

## Minimal status

Show only what is useful while drawing:
- current zone, e.g. D2;
- beacon state: scanning / connected / offline;
- authorization: ready / not authorized;
- selected colour (small swatch or HEX when editing).

## Secondary tools

Erase, undo or other less-used functions belong in a small temporary menu or verified key shortcut. They must not permanently reduce canvas area.
