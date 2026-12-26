# Project status

*Updated 2026-12-19.*

| | |
| --- | --- |
| Product | Chaos Pixel Party (CPP), formerly Chaos Paint Canvas (CPC) |
| Current version | **0.3.0, revision 1** — beacons on the grid (place, move, remove; shared between badges with a version against conflicts), simpler Esc menu, help. Source ready and desktop-tested; to be built with `make release` and tested on two badges (`docs/TEST_PLAN.md` section 10) |
| Previous | **0.2.2, revision 1** — fixes Bluetooth start on the WHY2025 (error 262). Built by the owner (`make release`, ESP-IDF 6.0.2), installed with the web flasher, **Bluetooth fix confirmed on a physical badge (2026-12-19)**. Files kept in `dist/cpp-0.2.2-rev1/` |
| Older | CPP 0.2.1 rev 4 (built and installed by the owner; Bluetooth failed: radio power 262; files in `dist/cpp-0.2.1-rev4/`), CPP 0.2.0 rev 3 (built and installed by the owner; beacon crash with saved zones), CPC 0.1.1 rev 2, CPC 0.1.0 rev 1 |
| Target | WHY2025 badge (ESP32-P4 + ESP32-C6) with the Tanmatsu launcher |
| Licence | MIT |

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

## Done in 0.2.2

- Bluetooth start on the WHY2025: `p_radio_on()` accepts `ESP_ERR_NOT_SUPPORTED` from the BSP (the badge has no
  radio power switch). Found from the owner's serial log of 0.2.1 rev 4 (`radio power (ESP32-C6) failed (262)`).

## Done in 0.2.1

- Beacon crash (blue screen) found and fixed: stack overflow in `cpc_authority_load()`; stack limit enforced at
  build time; persistence tested with the badge's 16 KB stack.
- Bluetooth switch (B) before the role and in Painter and Beacon; one rule on every screen; no double
  ESP-Hosted start; beacon advertising shown apart from Bluetooth; painter status in plain words.
- Build works in folders with spaces (Ninja).
- Development history, Bluetooth architecture, release notes, test plan section 9.

## Next for 0.3.0

1. Owner: `make test`, `make release` (0.3.0 rev 1); record size, SHA-256, MD5 in `docs/RELEASE_NOTES_0.3.0.md`.
2. Install with the web flasher on both badges; `docs/TEST_PLAN.md` section 10; keep the build in
   `dist/cpp-0.3.0-rev1/`; fill in size and hashes in the release notes.
3. Commit, tag `v0.3.0`, push (owner's approval).

## Build of 0.2.2 rev 1

| File | Size | SHA-256 | MD5 |
| --- | --- | --- | --- |
| `cpc-why2025.bin` | 962,512 bytes | `ba46107fea331bf2dcdb6d9ff854511ce87524f38997fa8d9e557ba349bbdfba` | `4da4b46966780a0a23315cd22aff5cb5` |

## Next steps (in order)

1. ~~`make test`, `make release` for 0.2.2 rev 1; record size, SHA-256, MD5.~~ Done (above).
2. ~~Install with the web flasher; Bluetooth must reach ON.~~ Done: confirmed on the badge (owner, 2026-12-19).
   Still to record: `docs/TEST_PLAN.md` section 9 on both badges.
3. Commit the 0.2.2 changes, tag `v0.2.2` (procedure: `docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 7).
4. GitHub publication (remote, push, Pages, release v0.2.2 as pre-release until section 9 passed) and upstream PR
   as planned in `docs/GITHUB_RELEASE_PLAN.md` / `docs/TANMATSU_UPSTREAM_PLAN.md` (each needs the owner's
   approval).

## Open decisions

- Should choosing a role switch Bluetooth on when the user switched it off on the start screen? (0.2.1: yes.)
- Revision restarts at 1 per version (decided for 0.2.2): check how the launcher's repository updater treats a
  lower revision with a higher version before CPP is offered through an app repository.
- GitHub account and the slug's `io.github.chaospaintcanvas`; beacon name `CPC-<zone>`; renaming `cpc-*` folders.
