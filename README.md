# Uma Farm

Farm cost and profit tracker by Ryan Barnal. Record every cost and sale; see profit per crop,
animal group, cycle and season, per hectare or acre, and per head.

- **Web app:** free, at ryanbarnal.com/uma-farm/app. Works offline once opened.
- **Desktop app:** Windows, macOS and Linux. 30-day trial, then a lifetime product key (1 person, up to 3 computers). Updates itself from this repo's GitHub Releases.

Records are kept on the device (IndexedDB). Nothing is uploaded.

<!-- downloads:start (written by scripts/readme-downloads.mjs after each release; edits here are replaced) -->
## Download

**Latest version: 0.3.2**, released 1 December 2026. [What's new](https://github.com/ryanbarnal/uma-farm/releases/tag/v0.3.2) · [All versions](https://github.com/ryanbarnal/uma-farm/releases)

| Computer | Installer | Size |
| --- | --- | --- |
| Windows 10 and 11 (64-bit) | [Uma-Farm-0.3.2-win-x64.exe](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.2/Uma-Farm-0.3.2-win-x64.exe) | 111 MB |
| Mac with Apple silicon (M1 and later) | [Uma-Farm-0.3.2-mac-arm64.dmg](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.2/Uma-Farm-0.3.2-mac-arm64.dmg) | 105 MB |
| Mac with Intel | [Uma-Farm-0.3.2-mac-x64.dmg](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.2/Uma-Farm-0.3.2-mac-x64.dmg) | 111 MB |
| Linux, any distribution (AppImage) | [Uma-Farm-0.3.2-linux-x86_64.AppImage](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.2/Uma-Farm-0.3.2-linux-x86_64.AppImage) | 97 MB |
| Ubuntu, Debian (.deb) | [Uma-Farm-0.3.2-linux-amd64.deb](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.2/Uma-Farm-0.3.2-linux-amd64.deb) | 98 MB |

Or use the free web app, no installation: [ryanbarnal.com/uma-farm/app](https://ryanbarnal.com/uma-farm/app/).
The installers aren't code-signed yet: on Windows choose **More info → Run anyway**; on a Mac, right-click the
app and choose **Open** the first time.
<!-- downloads:end -->

## Features

Dashboard · records with search and filters · crops and animal groups with cycles, batches and years planted ·
farm-wide costs shared out fairly · running costs vs investments · reports (profit and loss, by crop, by cycle,
by category, by quarter and month) printable to PDF and exportable to Excel · budget vs actual · inventory with
low-stock warnings · editable lists · several farms · any currency, metric or imperial units, farm year start ·
spreadsheet import (CSV, Excel, and workbooks from the old ryanbarnal.com farm tracker) · backup and restore.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install everything |
| `npm run dev` | Web app at http://localhost:5178 |
| `npm run build` | Web app into `dist/` (copy to the website's `uma-farm/app/`) |
| `npm run desktop` | Build and open the desktop app |
| `npm run dist` | Make installers into `release/` |
| `npm run release` | Make installers and publish them as a GitHub release (needs `GH_TOKEN`) |
| `npm test` | Build both versions and check the trial and product keys |
| `npm run keymaker` | Open the Key Maker |
| `npm run dist:keymaker` | Build the Key Maker as its own app into `release/keymaker/` |
| `npm run license -- issue --name "Name" --email a@b.c` | Make a key from the command line |
| `npm run brand` | Rebuild every logo and icon file from `scripts/make-brand.mjs` |
| `npm run manual` | Retake the manual's screenshots from the real app and make `docs/Uma-Farm-User-Manual.pdf` |

## Releasing a new version

1. `npm version 0.1.1` (sets the version and makes the tag `v0.1.1`).
2. `git push --follow-tags`.
3. GitHub Actions (`.github/workflows/release.yml`) builds the Windows, macOS and Linux installers and publishes
   them as a release. Installed apps pick it up within a few hours, or straight away with Settings → Check for updates.
4. Nothing else to update by hand: the **README downloads** workflow rewrites the Download section at the top of
   this README from the new release, and ryanbarnal.com picks up the new version within 3 hours.

Windows installs updates by itself. On macOS the app offers a Download button instead, because Apple only lets
signed apps replace themselves. The installers are not code-signed yet, so Windows SmartScreen shows "Windows
protected your PC" (More info → Run anyway) and macOS needs right-click → Open the first time.

`npm run dist -- --win` builds just the Windows installer locally into `release/`.

## Product keys

Keys look like `UMA1-…` and are checked offline. They are signed with a private key that is **not in this repo**:
`~/.uma-farm/signing-key.pem`. Back that file up (password manager, USB stick). If it is lost, keys you sell can no
longer be made for released versions. The public half is in `electron/license-public-key.cjs`.

Never ship the Key Maker or the signing key with the app.

## Layout

```
src/          the app (shared by web and desktop)
  views/      dashboard, records, crops, reports, budget, inventory, lists, settings
  i18n.js     every visible string goes through t(); add a language there
electron/     desktop shell: window, trial and key check, auto-update
keymaker/     Key Maker app and the key signing code
scripts/      logo builder, key command line
branding/     logo files; build/ has the app icons and installer licence
manual/       user manual page (in both builds; F1 in the desktop app); pictures in public/manual/img
tools/        standalone farm tools page (web build)
docs/         the manual as a PDF
tests/        npm test
```

© 2026 Ryan Barnal. Licensed under the GNU General Public License v3.0 or later (see LICENSE).
