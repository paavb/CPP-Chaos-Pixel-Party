# Rebranding audit: CPC → Chaos Pixel Party (CPP)

Date: 2026-12-18. Baseline: the CPC 0.1.1 source (`Chaos Paint Canvas 0.1.1.zip`, SHA-256
`d5f08a31a4cd8b49aedf681498b0d9aade139061a0704e90ed5e355c0d0d8049`), imported unchanged as the first commit and
tagged `cpc-v0.1.1`. The original folder on the owner's computer was only read, never written.

## Method

1. Every file was searched for `CPC`, `cpc`, `Chaos Paint Canvas`, `Chaos Pixel Canvas` and `chaospaint`
   (224 exact product-name hits, about 1,100 hits including code identifiers, in 99 files).
2. Each hit was put in one of four categories (below).
3. Only category 1 was changed. Every change is in the commit "Rename visible product to Chaos Pixel Party";
   `git diff cpc-v0.1.1 -- <file>` shows it.
4. The full test suite (`make test`) ran before and after: green both times (counts in `HARDWARE_TEST_REPORT.md`).

## Category 1: visible product names, changed to CPP

| Where | Before | After |
| --- | --- | --- |
| Start screen title (`cpc-badge-app/main/view.c`) | Chaos Paint Canvas | Chaos Pixel Party |
| Start screen version line (`view.c`) | `CPC 0.1.1` | `CPP 0.2.0 (revision 3)` |
| Bluetooth messages (`btstate.c`) | "restart CPC…", "no CPC beacon heard…" | "restart CPP…", "no CPP beacon heard…" |
| Painter message (`ble_painter.c`) | "beacon is missing CPC characteristics" | "…CPP characteristics" |
| Boot log line (`main.c`) | `Chaos Paint Canvas %s` | `Chaos Pixel Party %s` |
| Launcher app name: `metadata.json` (badge app + web flasher copy) | name/author "Chaos Paint Canvas" | name "Chaos Pixel Party", author "Chaos Pixel Party contributors" |
| Launcher app description | contained `:` and `,` | rewritten: the Tanmatsu app-repository schema allows neither |
| AppFS title written by the web flasher (`plan.js`, `CPC_APP.title`) | Chaos Paint Canvas | Chaos Pixel Party |
| Web flasher pages (`index.html`, `hwtest.html`): title, heading, buttons, help, footer | CPC / Chaos Paint Canvas | CPP / Chaos Pixel Party (footer: "formerly Chaos Paint Canvas, CPC") |
| Web flasher messages (`installer.js`, `session.js`, `messages.js`, `appfs.js`, `plan.js`, `snapshot.js`, `hwtest_page.js`) | "Install CPC", "CPC removed", … | "Install CPP", "CPP removed", …; an installed copy is named by its own AppFS title, so an old install still reads "Chaos Paint Canvas" |
| `cpc-installer/package.json` description | Chaos Paint Canvas web installer | Chaos Pixel Party (CPP) web flasher |
| Release notes text (`Makefile`, `.github/workflows/build.yml`) | "Chaos Paint Canvas <version>" | "Chaos Pixel Party <version>" |
| Rendered screenshots `docs/screens/*.png` | old title | re-rendered by `make preview` |
| Documentation (README and the new documents) | CPC | CPP, with CPC as former name |

## Category 2: technical identifiers that stay CPC (compatibility)

| Identifier | Where | Why it stays |
| --- | --- | --- |
| AppFS / SD slug `io.github.chaospaintcanvas.cpc` | `plan.js` `CPC_APP.slug`, `docs/APP_IDENTITY.md` | The launcher identifies apps only by slug. Another slug would make CPP a second app next to CPC instead of an update, and leave the old copy behind. |
| GATT service and characteristic UUIDs `5c1d000X-0f0e-4c9a-a3e2-7c9d5a6b2e10` and the `CPC_UUID_*` names | `cpc-badge-app/main/ble.h` | Protocol. CPP and CPC 0.1.x badges must find each other. |
| Beacon advertising name `CPC-<zone>` | `ble_beacon.c:403` | Seen by every BLE scanner. CPC Map and the CPP Android project track beacons and may match this prefix; changing it is a protocol decision for all three projects, not a rename. |
| Key-derivation labels `CPC-DEV-1`, `CPC-SESS-1` and the other HMAC labels | `cpc-core` | Part of the authentication. A change breaks every existing pairing between badges. |
| Drawing file magic `CPCZ`, extension `.cpcz` | `cpc-core`, `store.c`, `snapshot.js` | File format. Drawings saved by CPC stay readable. |
| NVS namespace `cpc` | `store.c` | Saved settings (venue, passphrase, zone, nickname) survive the update. |
| Storage paths `/int/cpc/`, `/sd/cpc/`, `/int/cpc/bt_trace.txt` | `store.c` | Saved drawings and the Bluetooth trace survive the update. |
| Default passphrase `cpc-home-test` | `store.c`, `tools/preview.c` | Badges with default settings keep pairing with CPC badges. |
| Executable name `cpc-why2025.bin` | `metadata.json`, `package_release.py`, `release.test.mjs` | Referenced by the launcher metadata, the manifest and the SD-card ZIP. Renaming it is possible later but gains nothing now. |
| Log tags `cpc`, `cpc-ble`, `cpc-beacon`, `cpc-painter`, `cpc-store`, `cpc-gfx`; task names | firmware | Serial-log filters in `docs/TEST_PLAN.md` and existing notes. |
| Code identifiers: `cpc_*` functions, `CPC_*` macros, `cpc/cpc.h`, `CPC_APP`, `state.cpc`, `CPC_REVISION`, CSS class `cpc` | everywhere | Internal names; a mass rename would touch ~1,000 lines without any visible effect and with real risk. |
| Folder names `cpc-core/`, `cpc-badge-app/`, `cpc-installer/`, `sdkconfigs/cpc` | project layout | Used by the Makefile, CMake, scripts, tests and the CI workflow. See category 4. |
| Duplicate-install guard: slug pattern `chaos.?(paint\|pixel)`, legacy title "Chaos Paint Canvas" | `plan.js` `LEGACY_TITLES` | Extended, not replaced: a CPC copy under another slug is still refused, so a badge never gets two copies. |

## Category 3: historical references, kept

| What | Where |
| --- | --- |
| CPC 0.1.0 and 0.1.1 entries and the internal development history | `CHANGELOG.md` |
| Hardware evidence recorded for CPC 0.1.0 | `HARDWARE_COMPATIBILITY.md` (kept as the evidence log; new results go to `HARDWARE_TEST_REPORT.md`) |
| Design documents written for CPC | `ARCHITECTURE.md`, `BLE_PROTOCOL.md`, `BADGE_UI.md`, `PRODUCT_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `DECISIONS_AND_OPEN_QUESTIONS.md`, `VENUE_FORMAT.md`, `WEB_INSTALLER_FLASHER.md`, `WEB_INTERFACE.md`, `docs/*.md` (a note at the top of the main ones says CPC is the former name) |
| Git tag `cpc-v0.1.1` on the imported baseline | this repository |
| Release ZIPs `Chaos Paint Canvas 0.1.0.zip` / `0.1.1.zip` | the owner's computer, untouched |
| `CLAUDE.md` (development notes) | kept unchanged; excluded from the public repository by default, see `docs/GITHUB_RELEASE_PLAN.md` |

## Category 4: references to migrate separately (not done in 0.2.0)

| What | Why separately | Suggested moment |
| --- | --- | --- |
| Folder names `cpc-*` → `cpp-*` | Touches the Makefile, CMake, all scripts, all tests and CI. Worth doing on its own, with its own test run. | Before 1.0, or together with the upstream PR if the reviewers ask for it. |
| Slug → e.g. `io.github.<account>.cpp` | Needs an installer migration (install the new slug, remove the old one, refuse half states) and a decision on the GitHub account. | Only if the upstream reviewers require it. |
| Beacon name `CPC-<zone>` | Must be agreed with CPC Map and CPP Android (both may filter on it). Could be done as "accept both, advertise new". | Protocol version 2. |
| `repository_url` in `metadata.json` | Depends on the final GitHub account. | When the repository is created. |
| `io.github.chaospaintcanvas` in the slug vs. the real GitHub account | `docs/APP_IDENTITY.md` already flags it as an open point. | Together with the slug decision. |
| GitHub Pages URL and CI artifact name `cpc-why2025` | Change with the repository name. | After the first push. |

## Not touched

The CPC Map and CPP Android projects; no file outside this new copy was changed.
