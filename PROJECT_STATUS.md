# Project status

*Updated 2026-12-18.*

| | |
| --- | --- |
| Product | Chaos Pixel Party (CPP), formerly Chaos Paint Canvas (CPC) |
| Current version | **0.2.1, revision 4: test build** — source ready, all automatic tests green; not yet built with ESP-IDF here, not yet on hardware, not released |
| Previous | CPP 0.2.0 rev 3 (built and installed by the owner; beacon crash with saved zones), CPC 0.1.1 rev 2, CPC 0.1.0 rev 1 |
| Target | WHY2025 badge (ESP32-P4 + ESP32-C6) with the Tanmatsu launcher |
| Licence | MIT |

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

## Done in 0.2.1

- Beacon crash (blue screen) found and fixed: stack overflow in `cpc_authority_load()`; stack limit enforced at
  build time; persistence tested with the badge's 16 KB stack.
- Bluetooth switch (B) before the role and in Painter and Beacon; one rule on every screen; no double
  ESP-Hosted start; beacon advertising shown apart from Bluetooth; painter status in plain words.
- Build works in folders with spaces (Ninja).
- Development history, Bluetooth architecture, release notes, test plan section 9.

## Next steps (in order)

1. Owner: `make test`, `make syntax`, `make release` (Ninja installed); record size, SHA-256, MD5.
2. Owner: install with the web flasher on both badges; `docs/TEST_PLAN.md` section 9, above all the beacon restart
   with a used zone. Keep a serial log running.
3. Only when that passed: mark 0.2.1 as a release (tag `v0.2.1`), fill in the hashes in the release notes.
4. GitHub publication and upstream PR as planned in `docs/GITHUB_RELEASE_PLAN.md` / `docs/TANMATSU_UPSTREAM_PLAN.md`
   (each needs the owner's approval).

## Open decisions

- Should choosing a role switch Bluetooth on when the user switched it off on the start screen? (0.2.1: yes.)
- GitHub account and the slug's `io.github.chaospaintcanvas`; beacon name `CPC-<zone>`; renaming `cpc-*` folders.
