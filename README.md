# claw-and-order

Inventory management and machine tracking for claw and crane machines. Monitor prize stock, restocks, and cabinet info in one place.

## What it does

- Products: total on hand, how many are in storage, how many are in machines, and which machine holds how many.
- Machines: type (single crane, giant crane, prize locker, video game), price per play, and one or more swiper numbers. Load prizes, pull them back, record wins, count a machine, and record plays per swiper.
- Optional serial number per machine, search and type filters, and several machines added or reset in one action.
- Prize lockers: numbered boxes (small, medium or large) and which prizes are in each.
- Repair log per machine: out of order and fixed dates, with notes and parts used.
- Routes: stops and their machines, collections from machine counters, the location owner's split, receipts, and overdue stops.
- Parts: spare parts on hand and which machines they fit.
- Reports: monthly, per route, and a restock list, to print or save as a PDF or spreadsheet.
- Spreadsheet upload: plays and money from Excel or CSV files, with a preview and undo.
- Settings: business name and logo for the app, reports and receipts.
- Each machine shows plays, money made, wins and profit (money made minus the cost of prizes won) for today, this week and all time (or since its last reset).
- Multiple locations, each with its own machines, storage and stats, plus an All locations view.
- Activity log of every change.
- Data stays on the computer in a `Crane Inventory` folder (it keeps its original name): `%APPDATA%` on Windows, `~/Library/Application Support` on Mac, `~/.config` on Linux. The file is `inventory.json`, with a daily backup in the `backups` folder next to it. File menu: Back up, Restore, Open data folder.
- Checks the latest release in the public [claw-and-order-downloads](https://github.com/the-elite01/claw-and-order-downloads) repo on launch (and from Help > Check for updates) and offers to install a newer version. On a Mac it opens the download page instead.

See [ROADMAP.md](ROADMAP.md) for what's planned next.

## Install

Download the file for your computer from [the downloads repo](https://github.com/the-elite01/claw-and-order-downloads/releases/latest).

**Windows:** run `Claw-and-Order-Setup-<version>.exe`. The installer is not code-signed, so Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.

**Mac:** open `Claw-and-Order-<version>-mac.dmg` and drag Claw & Order into Applications. It works on Intel and Apple chips, on macOS 13 or newer. The app is not signed with an Apple Developer account, so the first time you open it the Mac blocks it: click **Done**, go to **System Settings > Privacy & Security**, scroll down to the message about Claw & Order, click **Open Anyway**, then **Open**. Expect the same after each update.

**Linux and Chromebook:** use `Claw-and-Order-<version>-amd64.deb` for Intel/AMD or `-arm64.deb` for ARM. On a Chromebook, turn on Linux in Settings, then double-click the file and choose Install. Elsewhere: `sudo apt install ./Claw-and-Order-<version>-amd64.deb`.

## Develop

```
npm ci
npm start            # run the app
npm run dist:win     # build dist/Claw-and-Order-Setup-<version>.exe (needs makensis: apt install nsis)
npm run dist:linux   # build the amd64 and arm64 .deb files
npm run dist:mac     # build the universal .dmg (only works on a Mac)
```

The Windows build runs on Linux without Wine: electron-builder packages the app folder, `scripts/set-exe-icon.mjs` sets the icon, and `installer/installer.nsi` makes the installer.

## Releasing an update

1. Bump `version` in `package.json`.
2. `npm run dist:win` for the Windows installer.
3. On GitHub, open **Actions > Build Mac and Linux > Run workflow**. When it finishes, download the Mac and Linux files from the bottom of the run's page and unzip them.
4. In the claw-and-order-downloads repo, create a GitHub release tagged `v<version>` and attach the .exe, the .dmg and both .deb files. Keep the file names as they are, because the updater looks for them. Installed copies pick it up the next time they open.
