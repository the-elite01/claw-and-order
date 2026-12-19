// Checks GitHub Releases for a newer version and offers to install it.
// The repo is set in package.json under "updates": { "owner": "...", "repo": "..." }.
const { app, dialog, net, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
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
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'CraneInventory-Updater' },
  });
  if (res.status === 404) return null; // no releases yet
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

async function download(asset, win) {
  const res = await net.fetch(asset.browser_download_url, { headers: { 'User-Agent': 'CraneInventory-Updater' } });
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || asset.size || 0;
  const file = path.join(os.tmpdir(), `crane-inventory-update-${Date.now()}.exe`);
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
  const asset = (rel.assets || []).find(a => /setup.*\.exe$/i.test(a.name));
  if (!asset) return tell('A new version exists but has no installer yet.', 'Try again later.', 'warning');

  const version = String(rel.tag_name).replace(/^v/i, '');
  const notes = String(rel.body || '').trim().slice(0, 800);
  const { response } = await dialog.showMessageBox(win, {
    type: 'info', buttons: ['Download and install', 'Later'], defaultId: 0, cancelId: 1,
    message: `Version ${version} of Crane Inventory is available.`,
    detail: `You have version ${app.getVersion()}. Your inventory data is kept when you update.` + (notes ? `\n\nWhat's new:\n${notes}` : ''),
  });
  if (response !== 0) return;
  let file;
  try { file = await download(asset, win); } catch (e) {
    return dialog.showMessageBox(win, { type: 'error', message: 'The update could not be downloaded.', detail: e.message });
  }
  // Run the installer quietly; it closes this app, updates it, and reopens it.
  spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref();
  app.quit();
}

function scheduleLaunchCheck() {
  if (!configured() || !app.isPackaged) return;
  setTimeout(() => checkForUpdates().catch(() => {}), 4000);
}

module.exports = { checkForUpdates, scheduleLaunchCheck, newer };
