# Project status

*Updated 2026-12-18.*

| | |
| --- | --- |
| Product | Chaos Pixel Party (CPP), formerly Chaos Paint Canvas (CPC) |
| Current version | **0.2.0, revision 3**: prepared, not published, not built with ESP-IDF, not run on hardware |
| Previous releases | CPC 0.1.0 (revision 1, first release, built and installed by the owner), CPC 0.1.1 (revision 2, diagnostics) |
| Target | WHY2025 badge (ESP32-P4 + ESP32-C6) with the Tanmatsu launcher |
| Licence | MIT |

> This project has been developed with the assistance of AI tools. The software has not been comprehensively tested
> or independently audited. It is experimental software, and functionality, compatibility and reliability are not
> guaranteed.

## Done in 0.2.0

- Visible rename to Chaos Pixel Party in the badge app, launcher metadata and web flasher.
- Compatibility kept: slug, Bluetooth protocol, beacon name, settings, storage, file format (`docs/REBRANDING_AUDIT.md`).
- Update path CPC 0.1.x → CPP tested in the flasher's plan tests (same slug = update; other apps kept; new title).
- Launcher metadata checked against the Tanmatsu app-repository schema.
- Documentation for first-time users: README, installation, update, user manual, test report, limitations.
- Repository prepared for GitHub (`docs/GITHUB_RELEASE_PLAN.md`); upstream plan (`docs/TANMATSU_UPSTREAM_PLAN.md`).

## Next steps (in order)

1. Owner: run `make syntax` and `make release` locally (or let GitHub Actions build); record SHA-256 and size.
2. Owner: hardware checklist in `HARDWARE_TEST_REPORT.md` section 4, with two badges (needs a go-ahead to flash).
3. Owner: record the earlier successful two-badge session in `HARDWARE_TEST_REPORT.md`.
4. Publish on GitHub (repository `CPP`), enable Pages, tag `v0.2.0`, publish the release.
5. Add `repository_url` to `metadata.json`; prepare the upstream PR (needs approval).

## Open decisions

- GitHub account/organisation for the repository, and whether the slug's `io.github.chaospaintcanvas` should
  match it (`docs/APP_IDENTITY.md`, `docs/REBRANDING_AUDIT.md` category 4).
- Beacon Bluetooth name `CPC-<zone>`: keep, or migrate together with CPC Map and CPP Android.
- Renaming the `cpc-*` folders.
- Publishing the AI development notes (`CLAUDE.md`, `docs/STARTER_PACK.md`), kept local for now.
