// Loads the saved data, after bringing files from older versions up to date.
const note = t => { $('note').classList.toggle('hide', !t); $('noteText').textContent = t || ''; };
function migrate(d) {
  d.locations = d.locations || {};
  if (!Object.keys(d.locations).length) d.locations.main = { name: 'Main location', created: Date.now() };
  const first = Object.keys(d.locations)[0];
  for (const p of Object.values(d.products || {})) {
    if (!p.stock) { p.stock = { [first]: num(p.storage) }; delete p.storage; }
  }
  for (const m of Object.values(d.machines || {})) {
    if (!m.type) m.type = 'single';
    if (!Array.isArray(m.stations) || !m.stations.length) m.stations = [{ label: 'Player 1', swiper: '' }];
    if (m.price === undefined) m.price = null;
    if (!m.locationId || !d.locations[m.locationId]) m.locationId = first;
    if (m.stopId && !d.stops?.[m.stopId]) m.stopId = null;
    m.serial = m.serial || ''; m.boxes = m.boxes || []; m.repairs = m.repairs || []; m.unit = m.unit || 'cash';
  }
  // Wins from before 1.4.0 have no cost saved, so use what the prize costs now.
  for (const w of d.wins || []) if (w.c === undefined) w.c = d.products?.[w.pid]?.cost ?? null;
  return d;
}
async function loadAll() {
  try {
    const d = migrate(JSON.parse(await window.store.load() || '{}'));
    locations = d.locations; products = d.products || {}; machines = d.machines || {}; logRows = d.log || []; wins = d.wins || []; plays = d.plays || [];
    settings = d.settings || {}; routes = d.routes || {}; stops = d.stops || {}; collections = d.collections || [];
    parts = d.parts || {}; partUses = d.partUses || []; imports = d.imports || []; removed = d.removed || {};
    if (cur !== 'all' && !locations[cur]) cur = 'all';
    routeView = { at: 'list' }; col = null; importing = null;
    render(); note('');
  } catch (e) { note('Could not read your inventory file: ' + (e?.message || e)); }
}
window.store.onReload(loadAll);
loadAll();
