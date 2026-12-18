# Plan: CPP in the Tanmatsu app repository

Status: **prepared, not submitted.** No upstream file was changed and no pull request was opened. Submitting needs
the owner's approval.

Researched 2026-12-18: [Nicolai-Electronics/app-repository](https://github.com/Nicolai-Electronics/app-repository)
at commit `2e6fff1` (README, `.validator/schema.json`, `.validator/validate.js`, workflows, directory listing), and
the WHY2025 Tanmatsu launcher (sebastius/tanmatsu-launcher, branch `why2025`, `60fc4af`).

## How the app repository works

- One folder per app at the top level, named after the app's **slug** (reverse-DNS that "clearly indicates its
  author", e.g. `com.example.test`). 255 apps at the time of research, e.g. `at.cavac.*`, `com.annejan.*`.
- The folder holds the **built binaries**, icons, assets, optionally a `LICENSE`, and `metadata.json`.
- `metadata.json` is validated by CI (`verify_metadata.yml`, ajv against `.validator/schema.json`, plus a check that
  every asset file exists). Required: `name`, `description`, `categories`, `version`, `icon`, `author`,
  `license_type`, `application` (each with `targets` and `type`). Optional: `repository_url`, `license_file`,
  per application `revision`, `bsp_version`, `executable`, `assets`, storage preferences. No other keys allowed.
- `name` and `description` may only contain letters, digits, spaces and `_-.!@#$%^&*()/\`; `name` 3–128,
  `description` up to 256 characters.
- `version` / `revision`: change them to trigger an update on devices that have the app.
- Pull requests that touch `.github`, `.gitignore` or `.validator` are closed automatically.
- Licensing: the README states that contributors agree to a contributor licence agreement which (section 2.1) lets
  Nicolai Electronics distribute the app regardless of the app's own licence. **The owner must read and accept
  this before submitting.**

## Does the launcher need a change? No.

The WHY2025 launcher port installs apps from a repository server (default `https://apps.tanmatsu.cloud`,
`main/device_settings.h`), by slug, into AppFS, reading `targets`, `type`, `executable` and `revision`
(`main/app_management.c`). CPP uses only these existing features. Its target name `why2025` matches the badge's
`bsp_device_get_name()` (`HARDWARE_COMPATIBILITY.md`). No launcher contribution is needed. Whether a given server
lists WHY2025 apps from this repository is for the maintainers to confirm (question in the PR).

## Does the web flasher go upstream? No.

The repository distributes app files; installation happens on the badge (launcher, over WiFi). The CPP web flasher
stays in the CPP repository for USB installs and testing.

## What CPP already meets

| Requirement | CPP 0.2.0 |
| --- | --- |
| Schema-valid metadata | yes: validated against `schema.json` (2e6fff1); also an offline test in `tools/test_release.py` |
| Icons 16/32/64 PNG | yes (`cpc-badge-app/metadata/icon{16,32,64}.png`) |
| SPDX licence + licence file | `MIT`, `LICENSE` |
| `targets` / `type` / `executable` / `revision` / `bsp_version` | `why2025` / `appfs` / `cpc-why2025.bin` / 3 / 2 |
| Category | `graphics` |

## Open points before submitting

1. **Slug and author.** The slug `io.github.chaospaintcanvas.cpc` implies the GitHub account `chaospaintcanvas`.
   The README asks for a slug that clearly identifies the author. Options:
   - create or claim the GitHub account/organisation `chaospaintcanvas` and host the repository there (keeps the
     slug; no migration; recommended);
   - or switch to `io.github.<account>.cpp`: needs a migration in the web flasher (badges with CPC/CPP under the
     old slug would otherwise get a second app) and is a separate release.
2. **Built binary.** The PR must contain the ESP-IDF build. Use the binary from a tagged release (`v0.2.0` or later)
   that passed the hardware checklist, with its SHA-256 recorded.
3. **`repository_url`**: add once the GitHub address is final (allowed by the schema).
4. **Hardware test first**: submit only after `HARDWARE_TEST_REPORT.md` section 4 has passed on real badges.

## Prepared PR contents

Folder `io.github.chaospaintcanvas.cpc/` (or the slug decided above):

```
io.github.chaospaintcanvas.cpc/
  metadata.json        from cpc-installer/firmware/metadata.json + "repository_url"
  cpc-why2025.bin      the released build (SHA-256 as in the GitHub release)
  icon16.png icon32.png icon64.png
  LICENSE
```

`metadata.json` (version and revision follow `release.json` at the time of submission):

```json
{
  "name": "Chaos Pixel Party",
  "description": "Collaborative pixel art over Bluetooth LE. Choose Painter or Beacon. Painters near a beacon draw together on the canvas of its zone.",
  "repository_url": "https://github.com/<account>/CPP",
  "categories": ["graphics"],
  "version": "0.2.0",
  "icon": { "16x16": "icon16.png", "32x32": "icon32.png", "64x64": "icon64.png" },
  "author": "Chaos Pixel Party contributors",
  "license_type": "MIT",
  "application": [
    { "targets": ["why2025"], "revision": 3, "bsp_version": 2, "type": "appfs", "executable": "cpc-why2025.bin" }
  ],
  "license_file": "LICENSE"
}
```

Suggested PR title and text:

> **Add Chaos Pixel Party (why2025)**
>
> Chaos Pixel Party is a collaborative pixel canvas over Bluetooth LE for the WHY2025 badge (Tanmatsu launcher
> port). One badge acts as a beacon for a zone; badges nearby draw on its canvas. Source, documentation and test
> status: <repository URL>. Built with ESP-IDF v6.0.2 + the WHY2025 PSRAM patch; SHA-256 of the binary: <…>.
> Experimental, developed with the assistance of AI tools; see the repository's test report.
> Question: is `why2025` served from this repository by the WHY2025 launcher's default server?

## Steps (after approval)

```sh
# on GitHub: fork Nicolai-Electronics/app-repository to <account>
git clone https://github.com/<account>/app-repository.git && cd app-repository
git checkout -b add-chaos-pixel-party
mkdir io.github.chaospaintcanvas.cpc
cp <CPP>/cpc-installer/firmware/{metadata.json,cpc-why2025.bin,icon16.png,icon32.png,icon64.png,LICENSE} io.github.chaospaintcanvas.cpc/
# add "repository_url" to metadata.json
(cd .validator && npm install && node validate.js ../io.github.chaospaintcanvas.cpc/metadata.json)
git add io.github.chaospaintcanvas.cpc && git commit -m "Add Chaos Pixel Party (why2025)"
git push -u origin add-chaos-pixel-party
# open the pull request on GitHub; accept the CLA
```
