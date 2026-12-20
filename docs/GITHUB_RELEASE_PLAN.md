# GitHub publication plan

Status 2026-12-19: **no remote configured, nothing pushed, nothing published.** The first publication will be
**CPP 0.2.2 revision 1** (Bluetooth fix confirmed on the badge). The exact, current commands for 0.2.2 are in
`docs/BUILD_RELEASE_AND_WEBFLASHER.md` section 7; the plan below was written for 0.2.0 and is kept for its checks
and rules. Every step waits for the owner's approval.

Local Git state (2026-12-19): branch `dev/0.2.1` at `f13ca0f`; `main` at `d2d570a`; tags `cpc-v0.1.1`,
`cpp-v0.2.0-build`; the 0.2.2 changes are not committed yet.

## Repository

| | |
| --- | --- |
| Name | `CPP` |
| Description | Chaos Pixel Party – A decentralized, Bluetooth-based collaborative pixel canvas for ESP32-P4/C6 WHY2025 badges, including firmware, documentation and a web-based flasher. |
| Visibility | public (so others can test) |
| Topics (suggestion) | `why2025`, `tanmatsu`, `esp32-p4`, `esp32-c6`, `bluetooth-low-energy`, `pixel-art`, `badge`, `esp-idf`, `web-serial` |
| Licence | MIT (detected from `LICENSE`) |
| Account | to decide: `chaospaintcanvas` keeps the app slug consistent (`docs/TANMATSU_UPSTREAM_PLAN.md`) |

## Local Git history (as handed over)

```
* docs: CPP 0.2.0 documentation, audit, upstream and release plans
* Rename visible product to Chaos Pixel Party (CPP) 0.2.0, revision 3
* Import CPC 0.1.1 source           <- tag cpc-v0.1.1
```

Branches: `main` (= the reviewed result). Tags: `cpc-v0.1.1` (historical baseline), `v0.2.0` is **not** set yet: set
it after the build and hardware test (below). The baseline commit is the CPC 0.1.1 archive as it was, except local
development notes (`docs/STARTER_PACK.md` and a personal notes file) that stay in the folder but are not published.

## Repository checks done

| Check | Result |
| --- | --- |
| Passwords, API keys, tokens, private keys | none found (`venue secret`, `passphrase`, `token` hits are protocol terms; the default passphrase `cpc-home-test` is a documented test value) |
| Personal paths or configuration | none (no `/home/…`, no user names, no `sdkconfig` with local values; only `sdkconfigs/` defaults) |
| Generated files | not tracked: `build/`, `sdkconfig_*`, `managed_components/`, `dependencies.lock`, `third_party/`, `esp-idf/`, test output, `__pycache__/`, `node_modules/`, release build output |
| Required sources | tracked: all `cpc-core`, `cpc-badge-app` (CMake, `main/`, `sdkconfigs/`, `partition_tables/`, `metadata/`, `idf_component.yml`), `cpc-installer` incl. `vendor/esptool-js`, `tools/`, tests and fixtures, `.github/workflows/build.yml` |
| Fresh clone builds and tests | `make test` from a clean `git clone` of the repository: see the final report |

## What GitHub will do after the first push

`.github/workflows/build.yml` runs on every push:

1. `make test` on Ubuntu;
2. builds the badge app in `espressif/idf:v6.0.2` with the WHY2025 patch and uploads `cpc-why2025` as an artifact;
3. on `main`: deploys the web flasher **with that build** to GitHub Pages.

Before the first push, enable Pages: *Settings → Pages → Source: GitHub Actions*. Otherwise the deploy job fails
(the build and tests still run). Testers then only need the Pages address, Chrome/Edge and a cable.

## Proposed first release: `v0.2.0` (pre-release)

| | |
| --- | --- |
| Tag | `v0.2.0` on the reviewed `main` commit |
| Title | Chaos Pixel Party 0.2.0 – first release under the new name |
| Mark as | **pre-release** until the hardware checklist passes |
| Assets | `cpp-0.2.0-why2025.bin`, `manifest.json`, `metadata.json`, `cpp-0.2.0-sdcard.zip`, `SHA256SUMS` |
| Notes | below |

```markdown
Chaos Pixel Party (CPP) 0.2.0, revision 3: Chaos Paint Canvas (CPC) under its new name.

**Experimental.** This project has been developed with the assistance of AI tools. The software has not been
comprehensively tested or independently audited. It is experimental software, and functionality, compatibility
and reliability are not guaranteed.

- Same Bluetooth protocol, settings and saved drawings as CPC 0.1.1; installing over CPC is an update.
- Web flasher: https://<account>.github.io/CPP/ (Chrome/Edge, USB-C side port). Writes only the app's own storage.
- Tested: desktop test suite (see HARDWARE_TEST_REPORT.md). Not yet tested on hardware: CPP 0.2.0 itself.
- Install: INSTALLATION.md · Update and rollback: UPDATE_GUIDE.md · Limitations: KNOWN_LIMITATIONS.md

SHA-256 (cpp-0.2.0-why2025.bin): <from SHA256SUMS>
```

## Exact commands (run only after approval)

Replace `<account>` with the GitHub account or organisation. Run from the CPP project folder.

```sh
# 0. Check what you publish
git status                      # must be clean
git log --oneline --decorate    # three commits, tag cpc-v0.1.1
make test                       # all green

# 1. Build locally (optional when CI builds; required for release assets)
make syntax
make release                    # note SHA-256 and size; fill in HARDWARE_TEST_REPORT.md section 2

# 2. Create the empty repository on GitHub (web: New repository, name CPP, public, NO README/licence/.gitignore),
#    or with the GitHub CLI:
gh repo create <account>/CPP --public \
  --description "Chaos Pixel Party – A decentralized, Bluetooth-based collaborative pixel canvas for ESP32-P4/C6 WHY2025 badges, including firmware, documentation and a web-based flasher."
#    Then: Settings → Pages → Source: GitHub Actions

# 3. Connect and push (no force)
git remote add origin https://github.com/<account>/CPP.git
git push -u origin main
git push origin cpc-v0.1.1

# 4. Wait for the Actions run to pass; test with two badges via the Pages flasher (HARDWARE_TEST_REPORT.md §4)

# 5. Tag and publish the release
git tag -a v0.2.0 -m "Chaos Pixel Party 0.2.0 (revision 3)"
git push origin v0.2.0
mkdir -p dist
cp cpc-installer/firmware/cpc-why2025.bin dist/cpp-0.2.0-why2025.bin
cp cpc-installer/firmware/manifest.json cpc-installer/firmware/metadata.json dist/
#    cpp-0.2.0-sdcard.zip: click "Download ZIP for the SD card" in the flasher and save it into dist/
(cd dist && sha256sum * > SHA256SUMS)
gh release create v0.2.0 dist/* --prerelease --title "Chaos Pixel Party 0.2.0" --notes-file <notes.md>
```

Never use `git push --force`, `git reset --hard` or history rewriting on the published repository.
