const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { checkForUpdates, scheduleLaunchCheck } = require('./updater');

let win;

// Keep the data folder from earlier versions (named "Crane Inventory") so
// renaming the app never loses anyone's inventory.
app.setPath('userData', path.join(app.getPath('appData'), 'Crane Inventory'));
const dataDir = () => app.getPath('userData');
const dataFile = () => path.join(dataDir(), 'inventory.json');
const backupDir = () => path.join(dataDir(), 'backups');

function readData() {
  try { return fs.readFileSync(dataFile(), 'utf8'); } catch { return ''; }
}

function writeData(text) {
  JSON.parse(text); // refuse to write anything that is not valid JSON
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, dataFile());
}

// One automatic backup per day, keeping the newest 30.
function dailyBackup() {
  const current = readData();
  if (!current) return;
  fs.mkdirSync(backupDir(), { recursive: true });
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const target = path.join(backupDir(), `inventory-${stamp}.json`);
  if (!fs.existsSync(target)) fs.writeFileSync(target, current, 'utf8');
  const files = fs.readdirSync(backupDir()).filter(f => /^inventory-\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
  for (const f of files.slice(0, Math.max(0, files.length - 30))) fs.unlinkSync(path.join(backupDir(), f));
}

async function backupTo() {
  const d = new Date();
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Save a backup of your inventory',
    defaultPath: `claw-and-order-backup-${d.toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Inventory backup', extensions: ['json'] }],
  });
  if (canceled || !filePath) return;
  fs.writeFileSync(filePath, readData() || '{}', 'utf8');
  dialog.showMessageBox(win, { message: 'Backup saved.', detail: filePath });
}

async function restoreFrom() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Restore inventory from a backup',
    filters: [{ name: 'Inventory backup', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return;
  const text = fs.readFileSync(filePaths[0], 'utf8');
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  if (!parsed || typeof parsed.products !== 'object' || typeof parsed.machines !== 'object') {
    dialog.showMessageBox(win, { type: 'error', message: 'That file is not an inventory backup.' });
    return;
  }
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning', buttons: ['Replace my current data', 'Cancel'], defaultId: 1, cancelId: 1,
    message: 'Replace your current inventory with this backup?',
    detail: 'Your current data is saved to the backups folder first.',
  });
  if (response !== 0) return;
  const current = readData();
  if (current) {
    fs.mkdirSync(backupDir(), { recursive: true });
    fs.writeFileSync(path.join(backupDir(), `before-restore-${Date.now()}.json`), current, 'utf8');
  }
  writeData(text);
  win.webContents.send('store:reload');
}

// Asks where to save a file, starting in the folder used last (Documents at first).
let lastFolder;
async function saveAs(name, filters, getBytes) {
  const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(lastFolder || app.getPath('documents'), name), filters });
  if (canceled || !filePath) return false;
  lastFolder = path.dirname(filePath);
  try { fs.writeFileSync(filePath, Buffer.from(await getBytes())); } catch (e) {
    throw new Error(e.code === 'EBUSY' || e.code === 'EPERM' ? 'that file is open in another program. Close it there and try again.' : e.message);
  }
  return true;
}
const PAGE = { pageSize: 'Letter', printBackground: true, margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 } };
const savePdf = name => saveAs(name, [{ name: 'PDF', extensions: ['pdf'] }], () => win.webContents.printToPDF(PAGE));
const printPage = () => new Promise((res, rej) => win.webContents.print({ pageSize: 'Letter', printBackground: true }, (ok, why) => ok || /cancel/i.test(why) ? res() : rej(new Error(why))));

function buildMenu() {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Back up to file…', click: backupTo },
      { label: 'Restore from backup…', click: restoreFrom },
      { type: 'separator' },
      { label: 'Open data folder', click: () => shell.openPath(dataDir()) },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit', label: 'Exit' },
    ]},
    // On a Mac, copy and paste shortcuts only work when there is an Edit menu.
    ...(isMac ? [{ role: 'editMenu' }] : []),
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [
      { label: 'Check for updates…', click: () => checkForUpdates({ manual: true }) },
      { type: 'separator' },
      { label: `Version ${app.getVersion()}`, enabled: false },
    ]},
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 420, minHeight: 500,
    title: 'Claw & Order',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    ipcMain.handle('store:load', () => readData());
    ipcMain.handle('store:save', (_e, text) => writeData(text));
    ipcMain.handle('file:save', (_e, name, bytes, filters) => saveAs(name, filters, () => bytes));
    ipcMain.handle('page:pdf', (_e, name) => savePdf(name));
    ipcMain.handle('page:print', printPage);
    try { dailyBackup(); } catch (e) { console.error('backup failed', e); }
    buildMenu();
    createWindow();
    scheduleLaunchCheck();
  });
  app.on('window-all-closed', () => app.quit());
}
