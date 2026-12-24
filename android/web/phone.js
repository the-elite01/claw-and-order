// Phone-only parts: the Demo button, backups, and the Back button. Loads after the shared scripts and before data.js.
$('paperPrint').textContent = 'Print or save as PDF';
$('openSettings').insertAdjacentHTML('beforebegin', '<button class="b lb" id="openDemo">Demo</button>');
{ const two = document.createElement('div'); two.className = 'btns'; $('openSettings').before(two); two.append($('openDemo'), $('openSettings')); }

// Puts everything back to how a new install is, then runs fill().
async function startOver(fill) {
  localStorage.clear();
  settings = {}; products = {}; machines = {}; routes = {}; stops = {}; collections = []; parts = {}; partUses = []; imports = []; removed = {}; logRows = []; wins = []; plays = [];
  locations = { main: { name: 'Main location', created: Date.now() } };
  cur = 'all'; closedSecs = new Set(); col = null; importing = null; routeView = { at: 'list' }; clearFilters();
  fill?.();
  await commit(); scrollTo(0, 0);
}
const pickFile = () => new Promise(res => {
  const i = Object.assign(document.createElement('input'), { type: 'file' });
  i.addEventListener('change', () => res(i.files[0])); i.addEventListener('cancel', () => res(null)); i.click();
});
async function restoreBackup() {
  const file = await pickFile(); if (!file) return;
  let d = null;
  try { d = JSON.parse(await readFile(file, 'readAsText')); } catch {}
  if (!d || typeof d.products !== 'object' || typeof d.machines !== 'object') return 'That file is not an inventory backup. Pick one that ends in .json.';
  if (!await areYouSure('Use this backup?', 'It replaces everything in the app on this phone.', 'Yes, use it')) return;
  localStorage.clear(); cur = 'all';
  await window.store.save(JSON.stringify(d)); await loadAll();
}
$('openDemo').addEventListener('click', () => form('Demo', [
  { id: 'what', label: 'What would you like to do?', options: [
    ['sample', 'Put the sample data back'], ['empty', 'Clear everything and start empty'], ['backup', 'Save a backup file'], ['restore', 'Open a backup from a computer or phone']], value: 'sample',
    hint: v => ({ sample: 'Made-up machines, prizes, routes and money. Good to do before each demo.', empty: 'For trying the app from scratch.', backup: 'Saves everything on this phone to a file you can keep.',
      restore: 'On the computer, use File > Back up to file, then send that file to this phone.' })[v.what] },
  { html: '<div class="sub">This is a demo. Everything stays on this phone and does not sync with the computer app.</div>' }], 'Next', async ({ what }) => {
  if (what === 'backup') { await persist(); await window.store.saveFile(`claw-and-order-backup-${today()}.json`, new TextEncoder().encode(await window.store.load())); return; }
  if (what === 'restore') return restoreBackup();
  if (!await areYouSure(what === 'sample' ? 'Put the sample data back?' : 'Clear everything?', 'Anything you changed on this phone is replaced.', 'Yes, go ahead')) return;
  await startOver(what === 'sample' ? sampleData : null);
}));

// Android's Back button. Says whether there was something to close or go back from.
window.phoneBack = () => {
  if ($('cf').open) { confirmDone?.(false); return true; }
  if ($('dlg').open) { $('dlg').close(); return true; }
  if (paper) { closePaper(); return true; }
  if (view === 'reports' && importing) { importing = null; renderReports(); return true; }
  if (view === 'routes' && routeView.at !== 'list') { ($('colBack') || document.querySelector('#routes [data-r="back"]'))?.click(); return true; }
  if (view !== 'stock') { show('stock'); scrollTo(0, 0); return true; }
  return false;
};
for (const t of TABS) $('tab-' + t).addEventListener('click', () => scrollTo(0, 0));

// The first time the app opens, show the sample data. data.js has finished loading by then.
const firstRun = !Android.load();
addEventListener('load', () => { if (firstRun) startOver(sampleData); });
