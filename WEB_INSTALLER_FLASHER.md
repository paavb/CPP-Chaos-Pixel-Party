# CPC Web Installer and Optional Firmware Flasher

> **Name:** this document was written when the project was called Chaos Paint Canvas (CPC). The product is now
> **Chaos Pixel Party (CPP)**; technical identifiers named here may still say CPC (`docs/REBRANDING_AUDIT.md`).

## Product goal

Provide an independently hosted CPC website that lets a user install and update the CPC application on an unmodified WHY2025 badge as easily as possible.

This is separate from the public spectator website and must not depend on Sebastius hosting or integration. Sebastius may link to it later.

## Critical distinction

There are two different operations:

### A. CPC app installation/update — required

Goal: put the CPC app bundle/files onto the badge using the supported Tanmatsu app mechanism while preserving the existing system.

Investigate in Phase 0:
- Does Tanmatsu load apps from SD card?
- Is there a documented app bundle format?
- Does the launcher provide an install/import mechanism?
- Is USB exposed as serial, mass storage, WebUSB-compatible device or another protocol?
- Can an app package be transferred without writing ESP32 firmware partitions?

Preferred order:
1. official supported app installation/import mechanism;
2. safe SD-card package workflow;
3. verified USB app-transfer protocol;
4. another non-destructive, documented route.

The browser installer may download a package and guide the user through the process if direct browser transfer is not supported. Do not promise one-click install until tested.

### B. Full badge firmware flashing — optional advanced feature

A full firmware flasher is NOT the normal CPC app installer. It may affect bootloader, partition table, Tanmatsu launcher, ESP-Hosted or other system components.

Do not implement this as a shortcut for app installation.

Only consider a browser flasher after explicit user approval and after proving:
- exact board revision and target chip(s);
- exact USB connection and browser API compatibility;
- exact firmware binaries and build provenance;
- partition table and flash offsets;
- which partitions are safe to update;
- whether P4 and C6 require separate operations;
- recovery/rollback procedure;
- tested behaviour on a spare/test badge.

Safety requirements:
- no full-chip erase by default;
- never overwrite unrelated partitions;
- never replace ESP-Hosted/radio firmware for CPC;
- never overwrite launcher/bootloader/partition table as part of an app update;
- verify checksums and hardware compatibility before writing;
- show the exact operation and target before confirmation;
- explicit confirmation for every system-firmware write;
- clear progress, errors and recovery instructions;
- abort safely on disconnect or unexpected device.

If these conditions cannot be met, ship the app installer without a firmware flasher.

## Browser implementation research

Evaluate Web Serial, WebUSB, ESP Web Tools or other browser technologies only after identifying the actual badge USB interface and supported protocol. Do not assume a generic ESP32 flasher can safely install a Tanmatsu app bundle.

Document browser/OS support only after physical testing. Provide a download/manual fallback.

## Website sections

- Install CPC
- Update CPC
- Badge/software compatibility
- Release notes and checksums
- Installation guide
- Troubleshooting and recovery
- Advanced firmware tools (only if later proven safe; visually separated and clearly labelled)

## Acceptance criteria

- CPC app can be installed/updated on an unmodified badge.
- Existing launcher and radio firmware remain intact.
- Procedure has been physically tested and documented.
- The website clearly distinguishes app installation from system firmware flashing.
