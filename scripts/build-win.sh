#!/usr/bin/env bash
# Builds dist/Claw-and-Order-Setup-<version>.exe on Linux without Wine.
# Needs: node, npm, makensis (apt install nsis).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
rm -rf dist
npx electron-builder --win dir --x64
node scripts/set-exe-icon.mjs "dist/win-unpacked/ClawAndOrder.exe" build/icon.ico "$VERSION"
(cd installer && makensis -V2 -DVERSION="$VERSION" installer.nsi)
ls -la dist/*.exe
