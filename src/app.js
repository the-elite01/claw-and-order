// Label table cells for the narrow (stacked) layout.
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });

{
const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => Math.max(0, Math.floor(Number(v) || 0));
const money = v => '$' + (Number(v) || 0).toFixed(2);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);

const TYPES = [
  ['single', 'Single crane'],
  ['giant', 'Giant crane'],
  ['locker', 'Prize locker'],
  ['video', 'Video game'],
  ['other', 'Other'],
];
const typeName = t => (TYPES.find(x => x[0] === t) || TYPES[0])[1];
const hasPrizes = m => m.type !== 'video';

// State. wins and plays are kept in full (not trimmed) so totals stay right.
// products[id].stock = { locationId: qty in storage at that location }
let locations = {}, products = {}, machines = {}, logRows = [], wins = [], plays = [], view = 'stock';
let cur = 'all'; // selected location id, or 'all'
try { cur = localStorage.getItem('loc') || 'all'; } catch {}

// ---------- locations ----------
const locList = () => Object.entries(locations).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), undefined, { numeric: true }));
const multiLoc = () => Object.keys(locations).length > 1;
const locName = id => locations[id]?.name || 'Unknown location';
const locOpts = () => locList().map(([id, l]) => [id, l.name]);
const inCur = m => cur === 'all' || m.locationId === cur;
const curMachines = () => Object.fromEntries(Object.entries(machines).filter(([, m]) => inCur(m)));
const curMids = () => new Set(Object.keys(curMachines()));
// Where new things go when "All locations" is selected and only one location exists.
const defaultLoc = () => (cur !== 'all' && locations[cur]) ? cur : locList()[0]?.[0];

// ---------- periods ----------
function periodStarts() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dow = (now.getDay() + 6) % 7; // Monday = 0
  return { today, week: today - dow * 86400000, all: 0 };
}
// Events count toward a machine only after its last reset.
const since = mid => machines[mid]?.resetAt || 0;
const livePlays = () => plays.filter(p => machines[p.mid] && p.t >= since(p.mid));
const liveWins = () => wins.filter(w => machines[w.mid] && w.t >= since(w.mid));
function machineTotals(mid) {
  const s = periodStarts();
  const t = { today: { plays: 0, money: 0, wins: 0 }, week: { plays: 0, money: 0, wins: 0 }, all: { plays: 0, money: 0, wins: 0 } };
  for (const p of livePlays()) if (p.mid === mid) for (const k in s) if (p.t >= s[k]) { t[k].plays += num(p.plays); t[k].money += Number(p.amount) || 0; }
  for (const w of liveWins()) if (w.mid === mid) for (const k in s) if (w.t >= s[k]) t[k].wins += num(w.q);
  return t;
}
const stationPlays = (mid, i) => livePlays().filter(p => p.mid === mid && p.st === i).reduce((a, p) => a + num(p.plays), 0);

// ---------- derived ----------
const storageAt = (p, loc = cur) => loc === 'all' ? Object.values(p.stock || {}).reduce((s, q) => s + num(q), 0) : num(p.stock?.[loc]);
const inMachines = (pid, loc = cur) => Object.values(machines).filter(m => loc === 'all' || m.locationId === loc).reduce((s, m) => s + num(m.items?.[pid]), 0);
// At one location, only warn for products that location has stocked.
const isLow = (p, loc = cur) => p.low != null && (loc === 'all' || loc in (p.stock || {})) && storageAt(p, loc) <= num(p.low);
const sorted = o => Object.entries(o).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), undefined, { numeric: true }));
const withStock = (p, loc, delta) => ({ ...p, stock: { ...p.stock, [loc]: num(p.stock?.[loc]) + delta } });

// ---------- render ----------
function renderLocBar() {
  const opts = [['all', 'All locations'], ...locOpts()];
  $('locSel').innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  $('editLoc').classList.toggle('hide', cur === 'all');
}
function renderStats() {
  const pids = Object.keys(products);
  const store = pids.reduce((s, id) => s + storageAt(products[id]), 0);
  const inm = pids.reduce((s, id) => s + inMachines(id), 0);
  const low = Object.values(products).filter(p => isLow(p)).length;
  const wk = periodStarts().week, mids = curMids();
  const weekMoney = livePlays().filter(p => p.t >= wk && mids.has(p.mid)).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const weekWins = liveWins().filter(w => w.t >= wk && mids.has(w.mid)).reduce((s, w) => s + num(w.q), 0);
  const s = [
    [store + inm, 'Total prizes on hand', 'hi'],
    [store, 'In storage'],
    [inm, 'In machines'],
    [money(weekMoney), 'Made this week'],
    [weekWins, 'Wins this week'],
    [low, 'Low on storage'],
  ];
  $('stats').innerHTML = s.map(([n, l, c]) => `<div class="stat ${c || ''}"><b>${esc(n)}</b><span>${l}</span></div>`).join('');
}

function renderProducts() {
  const rows = sorted(products);
  $('transfer').classList.toggle('hide', !multiLoc() || !rows.length);
  if (!rows.length) { $('products').innerHTML = '<div class="empty">No products yet. Add your first prize to start tracking.</div>'; return; }
  $('products').innerHTML = `<table class="stack"><thead><tr><th>Product</th><th class="n">On hand</th><th class="n">In storage</th><th class="n">In machines</th><th>Where</th><th></th></tr></thead><tbody>${rows.map(([id, p]) => {
    const im = inMachines(id), st = storageAt(p), low = isLow(p);
    const storeChips = cur === 'all' && multiLoc() ? locList().filter(([l]) => num(p.stock?.[l]) > 0).map(([l, L]) => `<span class="chip st">${esc(L.name)} storage · ${num(p.stock[l])}</span>`).join('') : '';
    const where = storeChips + sorted(curMachines()).filter(([, m]) => num(m.items?.[id]) > 0).map(([, m]) => `<span class="chip">${esc(m.name)} · ${num(m.items[id])}</span>`).join('');
    return `<tr><td><div class="name">${esc(p.name)}</div>${p.cost != null && p.cost !== '' ? `<div class="sub">${money(p.cost)} each</div>` : ''}</td>
    <td class="n big">${st + im}</td><td class="n ${low ? 'low' : ''}">${st}${low ? ' · low' : ''}</td><td class="n">${im}</td>
    <td>${where || '<span class="sub">None loaded</span>'}</td>
    <td><div class="btns"><button class="b s" data-a="receive" data-p="${esc(id)}">Receive</button><button class="b g s" data-a="editP" data-p="${esc(id)}">Edit</button></div></td></tr>`;
  }).join('')}</tbody></table>`;
}

function machineCard(mid, m) {
  const items = Object.entries(m.items || {}).filter(([pid, q]) => num(q) > 0 && products[pid]).sort((a, b) => String(products[a[0]].name).localeCompare(String(products[b[0]].name)));
  const tot = items.reduce((s, [, q]) => s + num(q), 0);
  const t = machineTotals(mid);
  const stations = m.stations || [];
  const multi = stations.length > 1;
  const swipers = multi
    ? stations.map((s, i) => `<span class="chip sw" title="${esc(s.label || 'Player ' + (i + 1))}">P${i + 1} ${s.swiper ? '#' + esc(s.swiper) : '–'} · ${stationPlays(mid, i)}</span>`).join('') + '<span class="sub">swiper # · plays</span>'
    : `<span class="chip sw">${stations[0]?.swiper ? 'Swiper #' + esc(stations[0].swiper) : 'No swiper #'}</span>`;
  const ppw = t.all.wins ? (t.all.plays / t.all.wins).toFixed(1) : '–';
  const allLabel = m.resetAt ? 'Since reset' : 'All time';
  const perf = `<table class="perf"><thead><tr><th></th><th>Today</th><th>This week</th><th>${allLabel}</th></tr></thead><tbody>
    <tr><th>Plays</th><td>${t.today.plays}</td><td>${t.week.plays}</td><td>${t.all.plays}</td></tr>
    <tr><th>Made</th><td>${money(t.today.money)}</td><td>${money(t.week.money)}</td><td>${money(t.all.money)}</td></tr>
    ${hasPrizes(m) ? `<tr><th>Wins</th><td>${t.today.wins}</td><td>${t.week.wins}</td><td>${t.all.wins}</td></tr>` : ''}
  </tbody></table>${hasPrizes(m) ? `<div class="sub ppw">Plays per win, ${allLabel.toLowerCase()}: <b>${ppw}</b></div>` : ''}${m.resetAt ? `<div class="sub">Reset ${esc(new Date(m.resetAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))}</div>` : ''}`;
  const prizeList = hasPrizes(m) ? `<ul>${items.length ? items.map(([pid, q]) => `<li><span class="q">${num(q)}</span><span class="p">${esc(products[pid].name)}</span>
    <span class="btns"><button class="b g s" data-a="unload" data-m="${esc(mid)}" data-p="${esc(pid)}" title="Move back to storage">Pull</button><button class="b g s" data-a="won" data-m="${esc(mid)}" data-p="${esc(pid)}" title="Prizes won by players">Won</button></span></li>`).join('') : '<li class="sub">Empty. Load some prizes.</li>'}</ul>` : '';
  return `<article class="mc"><div class="hd"><div><div class="type">${esc(typeName(m.type))}${m.price != null && m.price !== '' ? ' · ' + money(m.price) + ' a play' : ''}</div><h3>${esc(m.name)}</h3>${m.location ? `<div class="loc">${esc(m.location)}</div>` : ''}</div>
    ${hasPrizes(m) ? `<div class="tot">${tot}<small>prizes inside</small></div>` : ''}</div>
    <div class="sws">${swipers}</div>
    <div class="pf">${perf}</div>
    ${prizeList}
    <div class="ft">${hasPrizes(m) ? `<button class="b s" data-a="load" data-m="${esc(mid)}">Load prizes</button>` : ''}<button class="b s" data-a="plays" data-m="${esc(mid)}">Record plays</button>${hasPrizes(m) ? `<button class="b g s" data-a="count" data-m="${esc(mid)}">Count machine</button>` : ''}<button class="b g s" data-a="reset" data-m="${esc(mid)}">Reset</button><button class="b g s" data-a="editM" data-m="${esc(mid)}">Edit</button></div></article>`;
}

function renderMachines() {
  const ms = sorted(curMachines());
  if (!ms.length) { $('machines').innerHTML = `<div class="empty">No machines ${cur === 'all' ? 'yet' : 'at ' + esc(locName(cur)) + ' yet'}. Add one, then load prizes into it.</div>`; return; }
  if (cur === 'all' && multiLoc()) {
    $('machines').innerHTML = locList().map(([lid, L]) => {
      const here = ms.filter(([, m]) => m.locationId === lid);
      return here.length ? `<h3 class="grp">${esc(L.name)}</h3><div class="grid">${here.map(([id, m]) => machineCard(id, m)).join('')}</div>` : '';
    }).join('');
  } else {
    $('machines').innerHTML = '<div class="grid">' + ms.map(([id, m]) => machineCard(id, m)).join('') + '</div>';
  }
}

function renderLog() {
  const rows = logRows.filter(r => cur === 'all' || !r.loc || r.loc === cur);
  $('log').innerHTML = rows.length ? rows.map(r => `<li><time>${new Date(r.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time><span>${esc(r.text)}${cur === 'all' && multiLoc() && r.loc && locations[r.loc] ? ` <span class="sub">· ${esc(locName(r.loc))}</span>` : ''}</span></li>`).join('') : '<li class="sub">Nothing recorded yet.</li>';
}
function render() { renderLocBar(); renderStats(); renderProducts(); renderMachines(); renderLog(); }

// ---------- tabs ----------
function show(v) {
  view = v;
  for (const t of ['stock', 'machines', 'log']) { $('v-' + t).classList.toggle('hide', t !== v); $('tab-' + t).setAttribute('aria-selected', t === v); }
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
}
for (const t of ['stock', 'machines', 'log']) $('tab-' + t).addEventListener('click', () => show(t));
const fromHash = () => { const h = location.hash.slice(1); if (['stock', 'machines', 'log'].includes(h)) show(h); };
addEventListener('hashchange', fromHash); fromHash();

$('locSel').addEventListener('change', e => { cur = e.target.value; try { localStorage.setItem('loc', cur); } catch {} render(); });

// ---------- dialogs ----------
let onOk = null;
function form(title, fields, okText, handler) {
  $('dlgTitle').textContent = title; $('dlgErr').textContent = ''; $('dlgOk').textContent = okText || 'Save';
  $('dlgFields').innerHTML = fields.map(f => `<label for="f-${f.id}">${esc(f.label)}</label>` + (f.options ?
    `<select id="f-${f.id}">${f.options.map(([v, l]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` :
    `<input id="f-${f.id}" type="${f.type || 'text'}" ${f.type === 'number' ? 'inputmode="decimal" min="0" step="' + (f.step || 1) + '"' : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.ph || '')}">`) +
    (f.hint ? `<div class="hint">${esc(f.hint)}</div>` : '')).join('');
  onOk = handler; $('dlg').showModal(); setTimeout(() => $('dlgFields').querySelector('input,select')?.focus(), 30);
}
$('dlgCancel').addEventListener('click', () => $('dlg').close());
$('dlgForm').addEventListener('submit', async e => {
  e.preventDefault();
  const vals = {}; for (const el of $('dlgFields').querySelectorAll('input,select')) vals[el.id.slice(2)] = el.value.trim();
  try { const msg = await onOk(vals); if (msg) { $('dlgErr').textContent = msg; return; } $('dlg').close(); }
  catch (err) { $('dlgErr').textContent = 'Could not save: ' + (err?.message || err); }
});

// "Are you sure?" step. Resolves true only when the person confirms.
let confirmDone = null;
function areYouSure(title, text, okText) {
  $('cfTitle').textContent = title; $('cfText').textContent = text; $('cfOk').textContent = okText || 'Yes, do it';
  if ($('dlg').open) $('dlg').close();
  $('cf').showModal(); setTimeout(() => $('cfCancel').focus(), 30);
  return new Promise(res => { confirmDone = ok => { confirmDone = null; $('cf').close(); res(ok); }; });
}
$('cfOk').addEventListener('click', () => confirmDone?.(true));
$('cfCancel').addEventListener('click', () => confirmDone?.(false));
$('cf').addEventListener('cancel', () => confirmDone?.(false));

// ---------- writes ----------
let saving = Promise.resolve();
function persist() {
  const snap = JSON.stringify({ version: 3, locations, products, machines, log: logRows, wins, plays });
  saving = saving.then(() => window.store.save(snap)).catch(e => note('Could not save to disk: ' + (e?.message || e)));
  return saving;
}
async function commit() { render(); await persist(); }
function log(text, loc) { logRows.unshift({ t: Date.now(), text, loc: loc || null }); logRows = logRows.slice(0, 1000); }
const prodOpts = loc => sorted(products).map(([id, p]) => [id, `${p.name} (${storageAt(p, loc)} in storage${multiLoc() ? ' at ' + locName(loc) : ''})`]);
// When a form needs a location and "All locations" is showing, ask which one.
const locField = (label = 'Location') => (cur === 'all' && multiLoc()) ? [{ id: 'loc', label, options: locOpts(), value: defaultLoc() }] : [];
const pickLoc = v => v.loc || defaultLoc();
const saveLoc = () => { try { localStorage.setItem('loc', cur); } catch {} };

// Swiper numbers are typed as one comma-separated list; one entry per swiper / player spot.
function parseStations(text, old = []) {
  const parts = String(text || '').split(',').map(s => s.trim());
  const list = parts.length === 1 && parts[0] === '' ? [''] : parts;
  return list.map((sw, i) => ({ label: old[i]?.label || 'Player ' + (i + 1), swiper: sw }));
}
function machineFields(m = {}) {
  return [
    { id: 'name', label: 'Machine name', value: m.name || '', ph: 'e.g. Crane 1' },
    { id: 'type', label: 'Machine type', options: TYPES, value: m.type || 'single' },
    ...(multiLoc() ? [{ id: 'loc', label: 'Location', options: locOpts(), value: m.locationId || defaultLoc() }] : []),
    { id: 'location', label: 'Spot in the store (optional)', value: m.location || '', ph: 'e.g. Front entrance' },
    { id: 'price', label: 'Price per play (optional)', type: 'number', step: '0.01', value: m.price ?? '' },
    { id: 'swipers', label: 'Swiper number(s)', value: (m.stations || []).map(s => s.swiper).join(', '), ph: 'e.g. 1041  or  1041, 1042, 1043, 1044',
      hint: 'For machines with more than one swiper or player spot (like a 4-player Chibi), list every swiper number separated by commas.' },
  ];
}
const priceOf = v => (v === '' || v == null ? null : Math.max(0, Number(v) || 0));

$('addProduct').addEventListener('click', () => form('Add product', [
  { id: 'name', label: 'Product name', ph: 'e.g. Plush bear, small' },
  ...locField('Starting stock goes to'),
  { id: 'storage', label: 'Starting quantity in storage', type: 'number', value: 0 },
  { id: 'cost', label: 'Cost per unit (optional)', type: 'number', step: '0.01' },
  { id: 'low', label: 'Warn me when storage drops to (optional)', type: 'number' }], 'Add product', async v => {
  if (!v.name) return 'Give the product a name.';
  const loc = pickLoc(v), q = num(v.storage);
  products[uid()] = { name: v.name, stock: q ? { [loc]: q } : {}, cost: v.cost === '' ? null : Number(v.cost), low: v.low === '' ? null : num(v.low), created: Date.now() };
  log(`Added product ${v.name} with ${q} in storage`, loc); await commit();
}));

$('addMachine').addEventListener('click', () => form('Add machine', machineFields(), 'Add machine', async v => {
  if (!v.name) return 'Give the machine a name.';
  const m = { name: v.name, type: v.type, locationId: v.loc || defaultLoc(), location: v.location, price: priceOf(v.price), stations: parseStations(v.swipers), items: {}, created: Date.now() };
  machines[uid()] = m; log(`Added ${typeName(m.type).toLowerCase()} ${m.name}`, m.locationId); await commit();
}));

$('addLoc').addEventListener('click', () => form('Add location', [{ id: 'name', label: 'Location name', ph: 'e.g. Westgate Mall' }], 'Add location', async v => {
  if (!v.name) return 'Give the location a name.';
  const id = uid(); locations[id] = { name: v.name, created: Date.now() };
  cur = id; saveLoc();
  log(`Added location ${v.name}`, id); await commit();
}));
$('editLoc').addEventListener('click', () => {
  const id = cur, L = locations[id]; if (!L) return;
  const used = Object.values(machines).some(m => m.locationId === id) || Object.values(products).some(p => num(p.stock?.[id]) > 0);
  form(`Edit ${L.name}`, [{ id: 'name', label: 'Location name', value: L.name,
      hint: used || !multiLoc() ? 'A location can be deleted once it has no machines or stock, and it is not the only one.' : '' },
    ...(!used && multiLoc() ? [{ id: 'del', label: 'Delete this location?', options: [['no', 'Keep it'], ['yes', 'Delete it']], value: 'no' }] : [])], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${L.name}?`, 'This location has no machines or stock. It will be removed from the list.', 'Delete location')) return;
      delete locations[id]; cur = 'all'; saveLoc();
      log(`Deleted location ${L.name}`); await commit(); return;
    }
    if (!v.name) return 'Give the location a name.';
    locations[id] = { ...L, name: v.name }; await commit();
  });
});
$('transfer').addEventListener('click', () => form('Move stock between locations', [
  { id: 'p', label: 'Product', options: sorted(products).map(([id, p]) => [id, p.name]) },
  { id: 'from', label: 'From', options: locOpts(), value: cur !== 'all' ? cur : undefined },
  { id: 'to', label: 'To', options: locOpts(), value: locOpts().find(([id]) => id !== cur)?.[0] },
  { id: 'q', label: 'How many?', type: 'number' }], 'Move', async v => {
  const p = products[v.p], q = num(v.q);
  if (v.from === v.to) return 'Pick two different locations.';
  if (!q) return 'Enter a quantity above 0.';
  if (q > num(p.stock?.[v.from])) return `Only ${num(p.stock?.[v.from])} ${p.name} in storage at ${locName(v.from)}.`;
  products[v.p] = withStock(withStock(p, v.from, -q), v.to, q);
  log(`Moved ${q} × ${p.name} from ${locName(v.from)} to ${locName(v.to)}`, v.to); await commit();
}));

const recordWin = (mid, pid, q) => wins.push({ t: Date.now(), mid, pid, q });

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const a = b.dataset.a, pid = b.dataset.p, mid = b.dataset.m, p = products[pid], m = machines[mid];
  const ml = m?.locationId;
  if (a === 'receive') form(`Receive ${p.name}`, [...locField('Received at'), { id: 'q', label: 'How many arrived?', type: 'number' }], 'Add to storage', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.';
    const loc = pickLoc(v); products[pid] = withStock(p, loc, q);
    log(`Received ${q} × ${p.name} into storage`, loc); await commit();
  });
  if (a === 'editP') {
    const editLoc = cur !== 'all' ? cur : (multiLoc() ? null : defaultLoc());
    form(`Edit ${p.name}`, [{ id: 'name', label: 'Product name', value: p.name },
      ...(editLoc ? [{ id: 'storage', label: `Quantity in storage${multiLoc() ? ' at ' + locName(editLoc) : ''} (set exact count)`, type: 'number', value: num(p.stock?.[editLoc]) }] : []),
      { id: 'cost', label: 'Cost per unit (optional)', type: 'number', step: '0.01', value: p.cost ?? '' },
      { id: 'low', label: 'Warn when storage drops to (optional)', type: 'number', value: p.low ?? '',
        hint: editLoc ? '' : 'To fix a storage count, pick a location at the top first.' },
      { id: 'del', label: 'Delete this product?', options: [['no', 'Keep it'], ['yes', 'Delete it and remove it from all machines']], value: 'no' }], 'Save', async v => {
      if (v.del === 'yes') {
        if (!await areYouSure(`Delete ${p.name}?`, 'It is removed from storage at every location and from every machine. This cannot be undone.', 'Delete product')) return;
        for (const mm of Object.values(machines)) if (mm.items?.[pid] != null) delete mm.items[pid];
        delete products[pid]; log(`Deleted product ${p.name}`); await commit(); return;
      }
      if (!v.name) return 'Give the product a name.';
      const np = { ...p, name: v.name, cost: v.cost === '' ? null : Number(v.cost), low: v.low === '' ? null : num(v.low) };
      if (editLoc) {
        const st = num(v.storage), was = num(p.stock?.[editLoc]);
        np.stock = { ...p.stock, [editLoc]: st };
        if (st !== was) log(`Adjusted storage count of ${v.name} from ${was} to ${st}`, editLoc);
      }
      products[pid] = np; await commit();
    });
  }
  if (a === 'load') {
    if (!Object.keys(products).length) { form('No products yet', [], 'OK', () => {}); return; }
    form(`Load ${m.name}`, [{ id: 'p', label: 'Product', options: prodOpts(ml) }, { id: 'q', label: 'How many to put in?', type: 'number' }], 'Load', async v => {
      const pp = products[v.p], q = num(v.q); if (!q) return 'Enter a quantity above 0.';
      const have = num(pp.stock?.[ml]);
      if (q > have) return `Only ${have} ${pp.name} in storage${multiLoc() ? ' at ' + locName(ml) : ''}. Receive or move more first.`;
      products[v.p] = withStock(pp, ml, -q);
      m.items = { ...m.items, [v.p]: num(m.items?.[v.p]) + q };
      log(`Loaded ${q} × ${pp.name} into ${m.name}`, ml); await commit();
    });
  }
  if (a === 'unload') form(`Pull ${p.name} from ${m.name}`, [{ id: 'q', label: `How many back to storage? (${num(m.items[pid])} inside)`, type: 'number', value: num(m.items[pid]) }], 'Move to storage', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.'; if (q > num(m.items[pid])) return `There are only ${num(m.items[pid])} inside.`;
    if (!await areYouSure(`Remove ${q} × ${p.name}?`, `${q} ${p.name} will be taken out of ${m.name} and put back in storage.`, 'Yes, remove them')) return;
    products[pid] = withStock(p, ml, q);
    m.items = { ...m.items, [pid]: num(m.items[pid]) - q };
    log(`Pulled ${q} × ${p.name} from ${m.name} back to storage`, ml); await commit();
  });
  if (a === 'won') form(`${p.name} won from ${m.name}`, [{ id: 'q', label: `How many were won? (${num(m.items[pid])} inside)`, type: 'number' }], 'Record', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.'; if (q > num(m.items[pid])) return `There are only ${num(m.items[pid])} inside.`;
    if (!await areYouSure(`Record ${q} × ${p.name} as won?`, `${q} ${p.name} will be removed from ${m.name} and counted as wins.`, 'Yes, record wins')) return;
    recordWin(mid, pid, q);
    m.items = { ...m.items, [pid]: num(m.items[pid]) - q };
    log(`${q} × ${p.name} won from ${m.name}`, ml); await commit();
  });
  if (a === 'count') {
    const ids = Object.keys(m.items || {}).filter(id => products[id] && num(m.items[id]) > 0);
    if (!ids.length) { form('Nothing to count', [], 'OK', () => {}); return; }
    form(`Count ${m.name}`, ids.map(id => ({ id: 'c' + id, label: `${products[id].name} (system says ${num(m.items[id])})`, type: 'number', value: num(m.items[id]) })), 'Save count', async v => {
      const items = { ...m.items }, notes = [], gone = [];
      for (const id of ids) {
        const c = num(v['c' + id]), was = num(m.items[id]);
        if (c > was) return `${products[id].name}: count is higher than what was loaded. Use Load prizes for extra stock.`;
        if (c !== was) { items[id] = c; notes.push(`${was - c} × ${products[id].name}`); gone.push([id, was - c]); }
      }
      if (gone.length && !await areYouSure('Save this count?', `${notes.join(', ')} will be removed from ${m.name} and counted as wins.`, 'Yes, save count')) return;
      gone.forEach(([id, q]) => recordWin(mid, id, q));
      m.items = items;
      log(notes.length ? `Counted ${m.name}: ${notes.join(', ')} won since last count` : `Counted ${m.name}: no change`, ml); await commit();
    });
  }
  if (a === 'plays') {
    const sts = m.stations?.length ? m.stations : [{ label: 'Player 1', swiper: '' }];
    const multi = sts.length > 1;
    form(`Record plays: ${m.name}`, [
      ...sts.map((s, i) => ({ id: 'p' + i, label: multi ? `${s.label || 'Player ' + (i + 1)}${s.swiper ? ' (swiper #' + s.swiper + ')' : ''}: plays` : 'Number of plays', type: 'number' })),
      { id: 'amt', label: 'Money made (optional)', type: 'number', step: '0.01',
        hint: m.price != null && m.price !== '' ? `Leave blank to use plays × ${money(m.price)}.` : 'No price per play is set, so enter the amount, or set a price under Edit.' },
    ], 'Record', async v => {
      const counts = sts.map((_, i) => num(v['p' + i]));
      const total = counts.reduce((x, y) => x + y, 0);
      if (!total) return 'Enter at least one play.';
      const typed = v.amt === '' ? null : Math.max(0, Number(v.amt) || 0);
      const amount = typed ?? total * (Number(m.price) || 0);
      const t = Date.now();
      counts.forEach((c, i) => { if (c) plays.push({ t, mid, st: i, plays: c, amount: amount * c / total }); });
      log(`Recorded ${total} plays (${money(amount)}) on ${m.name}`, ml); await commit();
    });
  }
  if (a === 'reset') {
    const inside = Object.entries(m.items || {}).filter(([id, q]) => products[id] && num(q) > 0);
    const n = inside.reduce((s, [, q]) => s + num(q), 0);
    form(`Reset ${m.name}`, [
      { id: 'what', label: 'What should go back to 0?', options: [
        ['stats', 'Plays, money made and wins only'],
        ...(n ? [['pull', `Plays, money, wins, and return the ${n} prizes inside to storage`], ['clear', `Plays, money, wins, and write off the ${n} prizes inside`]] : []),
      ], value: 'stats', hint: 'Use this for a new month or a new prize. Past numbers stay in the Activity log.' },
    ], 'Reset', async v => {
      const extra = v.what === 'pull' ? ` The ${n} prizes inside go back to storage.` : v.what === 'clear' ? ` The ${n} prizes inside are removed from inventory.` : '';
      if (!await areYouSure(`Reset ${m.name} to 0?`, `Plays, money made and wins for this machine start over from now.${extra}`, 'Yes, reset')) return;
      const tot = machineTotals(mid).all;
      if (v.what === 'pull') for (const [id, q] of inside) products[id] = withStock(products[id], ml, num(q));
      if (v.what !== 'stats') m.items = {};
      m.resetAt = Date.now();
      log(`Reset ${m.name} (had ${tot.plays} plays, ${money(tot.money)}, ${tot.wins} wins)${v.what === 'pull' ? '; prizes returned to storage' : v.what === 'clear' ? '; prizes inside written off' : ''}`, ml); await commit();
    });
  }
  if (a === 'editM') form(`Edit ${m.name}`, [...machineFields(m),
    { id: 'del', label: 'Delete this machine?', options: [['no', 'Keep it'], ['yes', 'Delete it and return its prizes to storage']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${m.name}?`, 'The machine is removed and any prizes inside go back to storage. This cannot be undone.', 'Delete machine')) return;
      for (const [id, q] of Object.entries(m.items || {})) if (products[id] && num(q) > 0) products[id] = withStock(products[id], ml, num(q));
      delete machines[mid]; log(`Deleted machine ${m.name}; its prizes went back to storage`, ml); await commit(); return;
    }
    if (!v.name) return 'Give the machine a name.';
    const nl = v.loc || ml;
    if (nl !== ml) {
      const n = Object.values(m.items || {}).reduce((s, q) => s + num(q), 0);
      if (n && !await areYouSure(`Move ${m.name} to ${locName(nl)}?`, `The ${n} prizes inside move with it and will count toward ${locName(nl)}.`, 'Yes, move it')) return;
      log(`Moved ${m.name} from ${locName(ml)} to ${locName(nl)}`, nl);
    }
    Object.assign(m, { name: v.name, type: v.type, locationId: nl, location: v.location, price: priceOf(v.price), stations: parseStations(v.swipers, m.stations) });
    await commit();
  });
});

// ---------- data ----------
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
  }
  return d;
}
async function loadAll() {
  try {
    const d = migrate(JSON.parse(await window.store.load() || '{}'));
    locations = d.locations; products = d.products || {}; machines = d.machines || {}; logRows = d.log || []; wins = d.wins || []; plays = d.plays || [];
    if (cur !== 'all' && !locations[cur]) cur = 'all';
    render(); note('');
  } catch (e) { note('Could not read your inventory file: ' + (e?.message || e)); }
}
window.store.onReload(loadAll);
loadAll();
}
