# App identity (decision record)

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

**Decision (2026-12-15, before release 0.1.0):** the permanent AppFS and SD-card name (slug) of Chaos Paint Canvas is

    io.github.chaospaintcanvas.cpc

with the title `Chaos Paint Canvas`. It is defined once, in `cpc-installer/js/plan.js` (`CPC_APP`).

## Why it must not change

The launcher identifies an app only by this slug: it is the AppFS file name and the folder `/sd/apps/<slug>/`. An
install under another slug would be a second app next to the first, not an update. 0.1.0 is the first official
release and was never on a badge before (0.1.1 and 0.1.2 were internal development stages), so this is the last
moment a change would be free.

## Checks (tested in `cpc-installer/test/release.test.mjs`)

| Requirement | Source | Result |
| --- | --- | --- |
| Fits the AppFS name field | `char name[48]`, NUL-terminated (`tanmatsu-launcher/components/appfs/src/appfs.c:119`) | 30 bytes ≤ 47 |
| Title fits | 64-byte title field (`appfs.js`, as appfs.c) | 18 bytes |
| Safe as a folder name | used in `snprintf("%s/%s", base_path, slug)` (`main/app_management.c:136`) | only `a-z 0-9 .` |
| Convention | every WHY2025 app uses reverse-DNS (`com.github.<user>.<app>`, `com.annejan.<app>`) | reverse-DNS |
| No clash | the 31 apps in `why2025-tanmatsu/docs/firmware/sd/` | none equal, none similar |

## Duplicate installs

The installer refuses to install when the badge already has an app with the title `Chaos Paint Canvas` or a slug
containing "chaospaint" under another slug (error `DUPLICATE_TITLE`), so a badge never ends up with two CPCs.

## Open point

`io.github.chaospaintcanvas` follows the GitHub Pages naming of an account or organisation called
`chaospaintcanvas`. Registering that name on GitHub (or hosting the installer there) keeps the name unambiguous.
The slug stays valid either way.
