# claw-and-order

Inventory management and machine tracking for claw and crane machines. Monitor prize stock, restocks, and cabinet info in one place.

## What it does

- Products: total on hand, how many are in storage, how many are in machines, and which machine holds how many.
- Machines: type (single crane, giant crane, prize locker, video game), price per play, and one or more swiper numbers. Load prizes, pull them back, record wins, count a machine, and record plays per swiper.
- Each machine shows plays, money made and wins for today, this week and all time (or since its last reset).
- Multiple locations, each with its own machines, storage and stats, plus an All locations view.
- Activity log of every change.
- Data stays on the PC in `%APPDATA%\Crane Inventory\inventory.json` (the folder keeps its original name), with a daily backup in the `backups` folder next to it. File menu: Back up, Restore, Open data folder.
- Checks this repo's latest GitHub release on launch (and from Help > Check for updates) and offers to install a newer version.

See [ROADMAP.md](ROADMAP.md) for what's planned next.

## Install

Download `Claw-and-Order-Setup-<version>.exe` from [Releases](../../releases/latest) and run it. The installer is not code-signed, so Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.

## Develop

```
npm ci
npm start            # run the app
npm run dist:win     # build dist/Claw-and-Order-Setup-<version>.exe (needs makensis: apt install nsis)
```

The Windows build runs on Linux without Wine: electron-builder packages the app folder, `scripts/set-exe-icon.mjs` sets the icon, and `installer/installer.nsi` makes the installer.

## Releasing an update

1. Bump `version` in `package.json`.
2. `npm run dist:win`.
3. Create a GitHub release tagged `v<version>` and attach the `Claw-and-Order-Setup-<version>.exe` file. Installed copies pick it up the next time they open.
