# Uma Farm

Farm cost and profit tracker by Ryan Barnal. Record every cost and sale; see profit per crop,
animal group, cycle and season, per hectare or acre, and per head.

- **Web app:** free, at ryanbarnal.com/uma-farm/app. Works offline once opened.
- **Desktop app:** Windows, macOS and Linux. 30-day trial, then a lifetime product key (1 person, up to 3 computers; entered once per computer, it works for every user account on it). Updates itself from this repo's GitHub Releases.

Records are kept on the device (IndexedDB). Nothing is uploaded.

<!-- downloads:start (written by scripts/readme-downloads.mjs after each release; edits here are replaced) -->
## Download

**Latest version: 0.3.3**, released 23 December 2026. [What's new](https://github.com/ryanbarnal/uma-farm/releases/tag/v0.3.3) · [All versions](https://github.com/ryanbarnal/uma-farm/releases)

| Computer | Installer | Size |
| --- | --- | --- |
| Windows 10 and 11 (64-bit) | [Uma-Farm-0.3.3-win-x64.exe](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.3/Uma-Farm-0.3.3-win-x64.exe) | 111 MB |
| Linux, any distribution (AppImage) | [Uma-Farm-0.3.3-linux-x86_64.AppImage](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.3/Uma-Farm-0.3.3-linux-x86_64.AppImage) | 97 MB |
| Ubuntu, Debian (.deb) | [Uma-Farm-0.3.3-linux-amd64.deb](https://github.com/ryanbarnal/uma-farm/releases/download/v0.3.3/Uma-Farm-0.3.3-linux-amd64.deb) | 98 MB |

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
| `npm run keymaker` | Open the Key Maker (password protected) |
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

Keys look like `UMA1-…` and are checked offline. They are signed with a private key that is **not in this repo**.
If it is lost, keys you sell can no longer be made for released versions. The public half is in
`electron/license-public-key.cjs` (and `APP_PUBLIC_KEY` in `keymaker/keys.cjs`; a test checks they match).

The Key Maker is **password protected** (2.0): the signing key and the list of keys made live only in an encrypted
vault, `~/.uma-farm/keymaker-vault.json` (AES-256-GCM, key from the password with scrypt). It asks for the password
each time it opens, locks itself after 10 minutes without use, and makes you wait after 3 wrong tries. On first
open it moves Key Maker 1.0's unencrypted `~/.uma-farm/signing-key.pem` into the vault and deletes it. **Save a
backup** saves a copy of the vault (useless without the password) for a USB stick; **Restore from a backup** puts
it back on a new computer. There is no way to recover a forgotten password. `npm run license` asks for the same
password (or reads `UMA_KEYMAKER_PASSWORD`).

Never ship the Key Maker or the signing key with the app.

The trial and the key are shared by every user account on a computer: besides two copies in the user's own
folders, `electron/license.cjs` keeps one in `C:\ProgramData\Uma Farm` (Windows) or `/Users/Shared/Uma Farm` (Mac),
opened up so every user can write it. On Linux it uses `/var/lib/uma-farm`, which the `.deb` installer makes
(`build/linux-after-install.tpl`: electron-builder's own after-install script plus that folder; keep its top
part in step with electron-builder when upgrading). The AppImage has no installer, so there each Linux user
enters the key once, unless an administrator makes the folder (`sudo install -d -m 1777 /var/lib/uma-farm`).
Removing the key removes it for every user account.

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
