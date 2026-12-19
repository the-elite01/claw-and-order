# claw-and-order

Inventory management and machine tracking for claw and crane machines. Monitor prize stock, restocks, and cabinet info in one place.

## What it does

- Products: total on hand, how many are in storage, how many are in machines, and which machine holds how many.
- Machines: load prizes from storage, pull them back, record wins, and count a machine to log what was won.
- Activity log of every change.
- Data stays on the PC in `%APPDATA%\crane-inventory\inventory.json`, with a daily backup in the `backups` folder next to it. File menu: Back up, Restore, Open data folder.
- Checks this repo's latest GitHub release on launch (and from Help > Check for updates) and offers to install a newer version.

## Install

Download `Crane-Inventory-Setup-<version>.exe` from [Releases](../../releases/latest) and run it. The installer is not code-signed, so Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.

## Develop

```
npm ci
npm start            # run the app
npm run dist:win     # build dist/Crane-Inventory-Setup-<version>.exe (needs makensis: apt install nsis)
```

The Windows build runs on Linux without Wine: electron-builder packages the app folder, `scripts/set-exe-icon.mjs` sets the icon, and `installer/installer.nsi` makes the installer.

## Releasing an update

1. Bump `version` in `package.json`.
2. `npm run dist:win`.
3. Create a GitHub release tagged `v<version>` and attach the `Crane-Inventory-Setup-<version>.exe` file. Installed copies pick it up the next time they open.
