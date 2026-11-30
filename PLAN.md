# Uma Farm: build plan

Farm cost and profit tracker by Ryan Ocbina Barnal. Desktop app (30-day trial, then a lifetime key) and a free web app on ryanbarnal.com. Minimalist design.

## Decisions from the interview (2026-11-29)

| Topic | Decision |
|---|---|
| Stack | Same as Tala-PDF: Electron + Vite, electron-builder, auto-update from GitHub Releases |
| Platforms | Windows (.exe), macOS Intel + Apple Silicon (.dmg), Linux (AppImage, .deb) |
| Data | Local-first and works offline. Signing in with the ryanbarnal.com email-code account adds sync between desktop and web, plus editor/viewer sharing |
| Desktop license | 30-day trial, then a lifetime key for 1 user on up to 3 devices. Signed offline key (Ed25519); the private key never goes to GitHub |
| Web app | Free, at ryanbarnal.com/uma-farm/app |
| Price | US$10 lifetime (assumed USD, confirm) |
| Selling | Ryan makes each key in the Key Maker and emails it after payment |
| Repo | Public `uma-farm` on GitHub. Releases feed auto-update |
| Old tracker | `/farm/app` stays as it is. Uma Farm offers a one-click import from it |
| Features | Everything the old tracker does (crop/livestock cycles, shared costs, investments, quarterly reports, sharing, Excel export) plus a dashboard, profit per hectare/head, budget vs actual, inventory and PDF reports |
| Global | Any currency, metric or imperial units, hemisphere-aware planting calendar. English at launch, with every interface string in a translation file so more languages can be added |
| Logo | Locked: option 4, a thin single-line "U" that grows into a leaf. Black and white, in the Tala-PDF style. Source: `scripts/make-brand.mjs` (`npm run brand`), files in `branding/` and `build/` |

## Website changes (RyanBarnal-Website)

- `tech/uma-farm/`: product page with downloads, price, screenshots and a link to the manual. Linked from `tech/` and from `tech/farm-records`.
- `uma-farm/app/`: the free web app (built from this repo)
- `farm/tools/`: free tools with no sign-in:
  - planting calendar (global)
  - seed rate, fertilizer (NPK) and plant spacing calculators
  - yield, break-even and crop budget calculators
  - livestock feed, due-date and stocking rate calculators
- `_worker.js`: Uma Farm sync API, reusing the email-code sign-in

## This repo

```
uma-farm/
  src/            shared app (web and desktop): records, reports, tools, i18n
  electron/       desktop shell: trial, license check, auto-update
  keymaker/       Key Maker desktop app (only for Ryan)
  docs/manual/    user manual (also exported as PDF)
  branding/       logo options and the chosen logo
  scripts/        build, release, website deploy
  tests/
```

## Build order

1. Logos: done (option 4)
2. App core: done (dashboard, records, crops, reports, budget, inventory, lists, settings, import/export, backup)
3. Web build: done (app, farm tools at tools/, manual at manual/). Website copies dist/ to /uma-farm/app/
4. Desktop: done. Windows installer built locally; Mac and Linux via GitHub Actions on a version tag
5. Key Maker: done (Electron app + command line)
6. Sync API plus import from the old tracker
7. User manual (web, desktop F1, PDF), tests, first GitHub release (v0.1.0): done

## Still to settle

- Price currency: is it US$10?
- Code signing: there are no Windows/Mac signing certificates yet, so installers will show an "unknown publisher" warning. macOS auto-update needs a signed app.
