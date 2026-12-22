// Checks GitHub Releases for a newer version and offers to install it.
// The repo is set in package.json under "updates": { "owner": "...", "repo": "..." }.
const { app, dialog, net, shell, BrowserWindow } = require('electron');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const pkg = require('./package.json');

const cfg = pkg.updates || {};
const configured = () => Boolean(cfg.owner && cfg.repo);

function newer(a, b) { // true when version a is newer than b
  const pa = String(a).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

async function latestRelease() {
  const res = await net.fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ClawAndOrder-Updater' },
  });
  if (res.status === 404) return null; // no releases yet
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

// Windows uses the Setup .exe, Macs the .dmg (one file for Intel and Apple chips),
// and Linux (including Chromebooks) the .deb for this CPU.
function assetForThisPC(a) {
  if (process.platform === 'win32') return /setup.*\.exe$/i.test(a.name);
  if (process.platform === 'darwin') return /-mac\.dmg$/i.test(a.name);
  if (process.platform === 'linux') {
    const arch = process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'amd64' : process.arch;
    return a.name.toLowerCase().endsWith(`-${arch}.deb`);
  }
  return false;
}

// Linux: try a quiet install (Chromebook Linux allows sudo without a password),
// otherwise save the .deb to Downloads and show it so the person can open it.
async function installDeb(file, version, win) {
  const ok = await new Promise(res => execFile('sudo', ['-n', 'apt-get', 'install', '-y', file], { timeout: 300000 }, err => res(!err)));
  if (ok) {
    await dialog.showMessageBox(win, { message: `Version ${version} is installed.`, detail: 'Claw & Order will now restart.' });
    app.relaunch(); app.exit(0); return;
  }
  const dest = path.join(app.getPath('downloads'), `Claw-and-Order-${version}.deb`);
  fs.copyFileSync(file, dest);
  shell.showItemInFolder(dest);
  dialog.showMessageBox(win, { message: 'The update is in your Downloads folder.', detail: `Open ${path.basename(dest)} to install it (on a Chromebook, double-click it in the Files app and choose Install). Then reopen Claw & Order.` });
}

async function download(asset, win) {
  const res = await net.fetch(asset.browser_download_url, { headers: { 'User-Agent': 'ClawAndOrder-Updater' } });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const file = path.join(os.tmpdir(), `claw-and-order-update-${Date.now()}${path.extname(asset.name)}`);
  const out = fs.createWriteStream(file);
  const hash = crypto.createHash('sha256');
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value);
    hash.update(buf);
    got += buf.length;
    if (!out.write(buf)) await new Promise(r => out.once('drain', r));
    if (total && win && !win.isDestroyed()) win.setProgressBar(got / total);
  }
  await new Promise((r, j) => out.end(e => (e ? j(e) : r())));
  if (win && !win.isDestroyed()) win.setProgressBar(-1);
  const expected = typeof asset.digest === 'string' && asset.digest.startsWith('sha256:') ? asset.digest.slice(7) : null;
  if (expected && expected !== hash.digest('hex')) {
    fs.unlinkSync(file);
    throw new Error('The download was damaged. Please try again.');
  }
  return file;
}

async function checkForUpdates({ manual = false } = {}) {
  const win = BrowserWindow.getAllWindows()[0];
  const tell = (message, detail, type = 'info') => manual && dialog.showMessageBox(win, { type, message, detail });
  if (!configured()) return tell('Update checks are not set up yet.');
  let rel;
  try { rel = await latestRelease(); } catch (e) { return tell('Could not check for updates.', 'Check your internet connection and try again.\n\n' + e.message, 'warning'); }
  if (!rel || rel.draft || !newer(rel.tag_name, app.getVersion())) return tell("You're up to date.", `Version ${app.getVersion()} is the latest.`);
  const asset = (rel.assets || []).find(assetForThisPC);
  if (!asset) return tell('A new version exists but has no installer for this computer yet.', 'Try again later.', 'warning');

  const version = String(rel.tag_name).replace(/^v/i, '');
  const notes = String(rel.body || '').trim().slice(0, 800);
  // The Mac app is not signed with an Apple Developer ID, so it can't safely replace
  // itself. Send the person to the download page instead.
  const isMac = process.platform === 'darwin';
  const { response } = await dialog.showMessageBox(win, {
    type: 'info', buttons: [isMac ? 'Open download page' : 'Download and install', 'Later'], defaultId: 0, cancelId: 1,
    message: `Version ${version} of Claw & Order is available.`,
    detail: `You have version ${app.getVersion()}. Your inventory data is kept when you update.` + (isMac ? '\n\nDownload the .dmg, quit Claw & Order, then drag the new version into Applications and choose Replace.' : '') + (notes ? `\n\nWhat's new:\n${notes}` : ''),
  });
  if (response !== 0) return;
  if (isMac) return shell.openExternal(rel.html_url);
  let file;
  try { file = await download(asset, win); } catch (e) {
    return dialog.showMessageBox(win, { type: 'error', message: 'The update could not be downloaded.', detail: e.message });
  }
  if (process.platform === 'linux') return installDeb(file, version, win);
  // Run the installer quietly; it closes this app, updates it, and reopens it.
  spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

function scheduleLaunchCheck() {
  if (!configured() || !app.isPackaged) return;
  setTimeout(() => checkForUpdates().catch(() => {}), 4000);
}

module.exports = { checkForUpdates, scheduleLaunchCheck, newer };
