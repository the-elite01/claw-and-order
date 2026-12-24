// Label table cells for the narrow (stacked) layout.
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document, { childList: true, subtree: true });

// The app is a few plain scripts that share these names. index.html loads this one first and data.js last.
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
const SIZES = [['small', 'Small (one prize)'], ['medium', 'Medium (one or more prizes)'], ['large', 'Large (one or more prizes)']];
const sizeName = s => ({ small: 'Small', medium: 'Medium', large: 'Large' }[s] || 'Small');
const byText = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

// State. wins and plays are kept in full (not trimmed) so totals stay right.
// machines[id].items = prizes loose in the machine. Prize lockers can also have
// machines[id].boxes = [{ id, no, size, items }]; prizes in boxes are NOT repeated in machine.items.
// machines[id].repairs = [{ out, note, fixed, fixNote }], newest first; dates are 'YYYY-MM-DD'.
// wins[].c = cost of one prize when it was won (null when the prize had no cost).
// wins[].pid is null when the prize that went out was never loaded in the app.
// Money can be set in cash, credits or tokens: machines[id].unit, .per (credits or tokens a play) and
// .worth (dollars for one credit, token or counter click). machines[id].price is always dollars a play.
// machines[id].stopId = the route stop it is at. locationId then says which storage its prizes come from.
// Events made by a route collection carry col = collection id; ones from a spreadsheet carry imp = upload id.
// products[id].stock = { locationId: qty in storage at that location }
let locations = {}, products = {}, machines = {}, logRows = [], wins = [], plays = [], view = 'stock';
let settings = {}, routes = {}, stops = {}, collections = [], parts = {}, partUses = [], imports = [], removed = {}; // removed = names of deleted machines, for reports
let cur = 'all'; // selected location id, or 'all'
try { cur = localStorage.getItem('loc') || 'all'; } catch {}

// ---------- locations ----------
const locList = () => Object.entries(locations).sort((a, b) => String(a[1].name).localeCompare(String(b[1].name), undefined, { numeric: true }));
const multiLoc = () => Object.keys(locations).length > 1;
const locName = id => locations[id]?.name || 'Unknown location';
// Where a machine is: a location id, or 's:' + a stop id.
const placeOf = m => m.stopId && stops[m.stopId] ? 's:' + m.stopId : m.locationId;
const stopOf = place => String(place || '').startsWith('s:') ? stops[place.slice(2)] : null;
const stopTitle = st => `${routes[st.routeId]?.name || 'Route'} › ${st.name}`;
const placeName = m => m.stopId && stops[m.stopId] ? stopTitle(stops[m.stopId]) : locName(m.locationId);
const stopList = rid => Object.entries(stops).filter(([, x]) => x.routeId === rid).sort((a, b) => byText(a[1].name, b[1].name));
const placeOpts = () => [...locOpts(), ...sorted(routes).flatMap(([rid]) => stopList(rid).map(([id, x]) => ['s:' + id, stopTitle(x)]))];
const manyPlaces = () => placeOpts().length > 1;
function setPlace(m, place) {
  const st = stopOf(place);
  m.stopId = st ? place.slice(2) : null;
  m.locationId = st ? routes[st.routeId].locationId : place;
}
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
const emptyTotals = () => ({ plays: 0, money: 0, wins: 0, cost: 0, owner: 0, parts: 0, noCost: new Set(), noPart: new Set() });
// Totals for every machine in one pass: { machineId: { today, week, all, st: [plays per swiper] } }.
function allTotals() {
  const s = periodStarts(), out = {};
  for (const mid in machines) out[mid] = { today: emptyTotals(), week: emptyTotals(), all: emptyTotals(), st: [] };
  for (const p of livePlays()) {
    const t = out[p.mid];
    t.st[p.st] = (t.st[p.st] || 0) + num(p.plays);
    for (const k in s) if (p.t >= s[k]) { t[k].plays += num(p.plays); t[k].money += Number(p.amount) || 0; t[k].owner += Number(p.owner) || 0; }
  }
  for (const w of liveWins()) for (const k in s) if (w.t >= s[k]) {
    const t = out[w.mid][k];
    t.wins += num(w.q);
    if (w.c == null) t.noCost.add(w.pid); else t.cost += num(w.q) * Number(w.c);
  }
  for (const u of partUses) if (machines[u.mid] && u.t >= since(u.mid)) for (const k in s) if (u.t >= s[k]) {
    const t = out[u.mid][k];
    if (u.c == null) t.noPart.add(u.name); else t.parts += num(u.q) * Number(u.c);
  }
  return out;
}
let totals = {}; // refreshed on every render

// ---------- derived ----------
const sumQty = items => Object.entries(items || {}).reduce((s, [id, q]) => s + (products[id] ? num(q) : 0), 0);
const holders = m => [m, ...(m.boxes || [])]; // everything in a machine that can hold prizes
// All prizes in a machine, loose and in boxes: { productId: qty }.
function inside(m) {
  const out = {};
  for (const h of holders(m)) for (const [id, q] of Object.entries(h.items || {})) if (products[id] && num(q) > 0) out[id] = (out[id] || 0) + num(q);
  return out;
}
const sortedBoxes = m => [...(m.boxes || [])].sort((a, b) => byText(a.no, b.no));
const where = (m, box) => box ? `${m.name} box ${box.no}` : m.name;
const storageAt = (p, loc = cur) => loc === 'all' ? Object.values(p.stock || {}).reduce((s, q) => s + num(q), 0) : num(p.stock?.[loc]);
const inMachines = (pid, loc = cur) => Object.values(machines).filter(m => loc === 'all' || m.locationId === loc).reduce((s, m) => s + holders(m).reduce((x, h) => x + num(h.items?.[pid]), 0), 0);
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
    const chips = storeChips + sorted(curMachines()).map(([, m]) => [m, inside(m)[id]]).filter(([, q]) => q).map(([m, q]) => `<span class="chip">${esc(m.name)} · ${q}</span>`).join('');
    return `<tr><td><div class="name">${esc(p.name)}</div>${p.cost != null && p.cost !== '' ? `<div class="sub">${money(p.cost)} each</div>` : ''}</td>
    <td class="n big">${st + im}</td><td class="n ${low ? 'low' : ''}">${st}${low ? ' · low' : ''}</td><td class="n">${im}</td>
    <td>${chips || '<span class="sub">None loaded</span>'}</td>
    <td><div class="btns"><button class="b s" data-a="receive" data-p="${esc(id)}">Receive</button><button class="b g s" data-a="editP" data-p="${esc(id)}">Edit</button></div></td></tr>`;
  }).join('')}</tbody></table>`;
}

const signed = v => (v < 0 ? '-' : '') + money(Math.abs(v));
const costsMissing = t => t.noCost.size > 0 || (Boolean(settings.partCosts) && t.noPart.size > 0);
const profitOf = t => t.money - t.owner - t.cost - (settings.partCosts ? t.parts : 0);
// Profit is left out when a cost is missing, because it would look too high.
const profitText = t => costsMissing(t) ? '<span title="A cost is missing">–</span>' : `<span class="${profitOf(t) < 0 ? 'low' : ''}">${signed(profitOf(t))}</span>`;
function missingCosts(t) {
  const names = [...t.noCost].map(id => id == null ? "prizes that weren't loaded in the app" : products[id]?.name || 'a deleted product');
  if (settings.partCosts) names.push(...t.noPart);
  return [...new Set(names)].sort(byText);
}
function noCostNote(t) {
  if (!costsMissing(t)) return '';
  const tips = [];
  if ([...t.noCost].some(id => products[id])) tips.push('Add product costs under Stock.');
  if (t.noCost.has(null)) tips.push('For prizes not loaded in the app, edit the machine and enter a cost per prize.');
  if (settings.partCosts && t.noPart.size) tips.push('Add part costs under Parts.');
  if ([...t.noCost].some(id => id != null && !products[id])) tips.push('It will show again after a reset.');
  return `<div class="sub">Profit is missing the cost of ${esc(missingCosts(t).join(', '))}. ${tips.join(' ')}</div>`;
}
const needs = m => m.full != null && hasPrizes(m) ? Math.max(0, num(m.full) - sumQty(inside(m))) : 0;
const UNITS = [['cash', 'Cash'], ['credits', 'Credits'], ['tokens', 'Tokens']];
function priceText(m) {
  if (m.unit === 'credits' || m.unit === 'tokens') return m.per ? ` · ${m.per} ${m.per === 1 ? m.unit.slice(0, -1) : m.unit} a play${m.price != null ? ` (${money(m.price)})` : ''}` : '';
  return m.price != null && m.price !== '' ? ` · ${money(m.price)} a play` : '';
}
const openRepair = m => (m.repairs || []).find(x => !x.fixed);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayText = s => { const [y, mo, d] = String(s).split('-').map(Number); return new Date(y, mo - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };

// Rows for the prizes loose in a machine, or in one of its boxes.
function prizeRows(mid, m, box) {
  const at = `data-m="${esc(mid)}"${box ? ` data-b="${esc(box.id)}"` : ''}`;
  return Object.entries((box || m).items || {}).filter(([pid, q]) => num(q) > 0 && products[pid]).sort((a, b) => byText(products[a[0]].name, products[b[0]].name))
    .map(([pid, q]) => `<li><span class="q">${num(q)}</span><span class="p">${esc(products[pid].name)}</span>
    <span class="btns">${!box && m.boxes?.length ? `<button class="b g s" data-a="toBox" ${at} data-p="${esc(pid)}">Put in box</button>` : ''}<button class="b g s" data-a="unload" ${at} data-p="${esc(pid)}" title="Move back to storage">Pull</button><button class="b g s" data-a="won" ${at} data-p="${esc(pid)}" title="Prizes won by players">Won</button></span></li>`).join('');
}
function boxList(mid, m, boxes, loose) {
  const empty = boxes.filter(b => !sumQty(b.items)).length;
  return `<div class="bxsum">${plural(boxes.length, 'box', 'boxes')} · ${empty ? `<b class="low">${empty} empty</b>` : 'none empty'}</div><div class="bxs">${loose ? `<div class="bx"><div class="bh"><b>Not in a box</b></div><ul>${loose}</ul></div>` : ''}${boxes.map(b => {
    const rows = prizeRows(mid, m, b), at = `data-m="${esc(mid)}" data-b="${esc(b.id)}"`;
    const full = b.size === 'small' && rows;
    return `<div class="bx"><div class="bh"><b>Box ${esc(b.no)}</b><span class="sub">${sizeName(b.size)}${rows ? '' : ' · empty'}</span><span class="btns">${full ? '' : `<button class="b g s" data-a="load" ${at}>${rows ? 'Add prize' : 'Fill'}</button>`}<button class="b g s" data-a="editBox" ${at}>Edit</button></span></div>${rows ? `<ul>${rows}</ul>` : ''}</div>`;
  }).join('')}</div>`;
}

function machineCard(mid, m) {
  const tot = sumQty(inside(m));
  const t = totals[mid];
  const stations = m.stations || [];
  const multi = stations.length > 1;
  const swipers = multi
    ? stations.map((s, i) => `<span class="chip sw" title="${esc(s.label || 'Player ' + (i + 1))}">P${i + 1} ${s.swiper ? '#' + esc(s.swiper) : '–'} · ${t.st[i] || 0}</span>`).join('') + '<span class="sub">swiper # · plays</span>'
    : (stations[0]?.swiper ? `<span class="chip sw">Swiper #${esc(stations[0].swiper)}</span>` : m.serial ? '' : '<span class="chip sw">No swiper #</span>');
  const serial = m.serial ? `<span class="chip sw">Serial # ${esc(m.serial)}</span>` : '';
  const ppw = t.all.wins ? (t.all.plays / t.all.wins).toFixed(1) : '–';
  const showProfit = hasPrizes(m) || t.all.owner > 0 || settings.partCosts;
  const allLabel = m.resetAt ? 'Since reset' : 'All time';
  const perf = `<table class="perf"><thead><tr><th></th><th>Today</th><th>This week</th><th>${allLabel}</th></tr></thead><tbody>
    <tr><th>Plays</th><td>${t.today.plays}</td><td>${t.week.plays}</td><td>${t.all.plays}</td></tr>
    <tr><th>Made</th><td>${money(t.today.money)}</td><td>${money(t.week.money)}</td><td>${money(t.all.money)}</td></tr>
    ${hasPrizes(m) ? `<tr><th>Wins</th><td>${t.today.wins}</td><td>${t.week.wins}</td><td>${t.all.wins}</td></tr>
` : ''}${t.all.owner ? `
    <tr><th>Owner's share</th>${['today', 'week', 'all'].map(k => `<td>${money(t[k].owner)}</td>`).join('')}</tr>` : ''}${settings.partCosts && (t.all.parts || t.all.noPart.size) ? `
    <tr><th>Parts</th>${['today', 'week', 'all'].map(k => `<td>${money(t[k].parts)}</td>`).join('')}</tr>` : ''}${showProfit ? `
    <tr><th>Profit</th>${['today', 'week', 'all'].map(k => `<td>${profitText(t[k])}</td>`).join('')}</tr>` : ''}
  </tbody></table>${hasPrizes(m) ? `<div class="sub ppw">Plays per win, ${allLabel.toLowerCase()}: <b>${ppw}</b></div>` : ''}${showProfit ? noCostNote(t.all) : ''}${m.resetAt ? `<div class="sub">Reset ${esc(new Date(m.resetAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))}</div>` : ''}`;
  const boxes = sortedBoxes(m);
  const loose = prizeRows(mid, m);
  const prizeList = !hasPrizes(m) ? '' : boxes.length ? boxList(mid, m, boxes, loose) : `<ul>${loose || '<li class="sub">Empty. Load some prizes.</li>'}</ul>`;
  const down = openRepair(m), id = esc(mid);
  return `<article class="mc"><div class="hd"><div><div class="type">${esc(typeName(m.type))}${esc(priceText(m))}</div><h3>${esc(m.name)}</h3>${m.location ? `<div class="loc">${esc(m.location)}</div>` : ''}</div>
    ${hasPrizes(m) ? `<div class="tot">${tot}<small>prizes inside</small>${m.full != null ? `<small>${needs(m) ? `needs ${needs(m)}` : 'full'}</small>` : ''}</div>` : ''}</div>
    ${down ? `<div class="ooo"><b>Out of order</b> since ${esc(dayText(down.out))}${down.note ? `: ${esc(down.note)}` : ''}</div>` : ''}
    <div class="sws">${swipers}${serial}</div>
    <div class="pf">${perf}</div>
    ${prizeList}
    <div class="ft">${hasPrizes(m) ? `<button class="b s" data-a="load" data-m="${esc(mid)}">Load prizes</button>` : ''}<button class="b s" data-a="plays" data-m="${esc(mid)}">Record plays</button>${hasPrizes(m) ? `<button class="b g s" data-a="count" data-m="${esc(mid)}">Count machine</button>` : ''}<button class="b g s" data-a="reset" data-m="${id}">Reset</button>${m.type === 'locker' ? `<button class="b g s" data-a="addBoxes" data-m="${id}">Add boxes</button>` : ''}<button class="b g s" data-a="${down ? 'fixed' : 'broken'}" data-m="${id}">${down ? 'Mark fixed' : 'Out of order'}</button>${m.repairs?.length ? `<button class="b g s" data-a="repairs" data-m="${id}">Repair log (${m.repairs.length})</button>` : ''}<button class="b g s" data-a="editM" data-m="${esc(mid)}">Edit</button></div></article>`;
}

const filtering = () => Boolean($('find').value.trim() || $('findType').value);
function clearFilters() { $('find').value = ''; $('findType').value = ''; }
// Every word typed must appear in the name, spot, serial number or a swiper number.
function matches(m) {
  const type = $('findType').value;
  if (type === 'down' ? !openRepair(m) : type && m.type !== type) return false;
  const text = [m.name, m.location, m.serial, m.stopId && placeName(m), ...(m.stations || []).map(s => s.swiper)].filter(Boolean).join('\n').toLowerCase();
  return $('find').value.toLowerCase().split(/\s+/).every(w => text.includes(w.replace(/^#/, '')));
}
function renderMachines() {
  const all = sorted(curMachines()), ms = all.filter(([, m]) => matches(m));
  $('finder').classList.toggle('hide', !all.length);
  $('resetMany').classList.toggle('hide', !all.length);
  $('findClear').classList.toggle('hide', !filtering());
  $('findCount').textContent = filtering() ? `Showing ${ms.length} of ${all.length}` : '';
  if (!all.length) { $('machines').innerHTML = `<div class="empty">No machines ${cur === 'all' ? 'yet' : 'at ' + esc(locName(cur)) + ' yet'}. Add one, then load prizes into it.</div>`; return; }
  if (!ms.length) { $('machines').innerHTML = '<div class="empty">No machines match. Try a different search, or clear it.</div>'; return; }
  const grid = list => '<div class="grid">' + list.map(([id, m]) => machineCard(id, m)).join('') + '</div>';
  const onRoute = ms.filter(([, m]) => m.stopId), inStore = ms.filter(([, m]) => !m.stopId);
  if (!onRoute.length && !(cur === 'all' && multiLoc())) { $('machines').innerHTML = grid(inStore); return; }
  // One section to open or close for each location, then one for each route.
  const section = (key, title, list, html) => list.length ? `<details class="sec" data-key="${esc(key)}"${filtering() || !closedSecs.has(key) ? ' open' : ''}><summary><h3>${title}</h3><span class="sub">${plural(list.length, 'machine')}</span></summary>${html(list)}</details>` : '';
  $('machines').innerHTML = locList().map(([lid, L]) => section(lid, esc(L.name), inStore.filter(([, m]) => m.locationId === lid), grid)).join('')
    + sorted(routes).map(([rid, R]) => section(rid, `Route: ${esc(R.name)}`, onRoute.filter(([, m]) => stops[m.stopId]?.routeId === rid), list => stopList(rid).map(([sid, S]) => {
      const here = list.filter(([, m]) => m.stopId === sid);
      return here.length ? `<h4 class="stp">${esc(S.name)}</h4>${grid(here)}` : '';
    }).join(''))).join('');
}
// Sections the person closed, remembered on this computer.
let closedSecs = new Set();
try { closedSecs = new Set(JSON.parse(localStorage.getItem('closed') || '[]')); } catch {}
$('machines').addEventListener('click', e => {
  const d = e.target.closest('summary')?.parentElement; if (!d || filtering()) return;
  if (d.open) closedSecs.add(d.dataset.key); else closedSecs.delete(d.dataset.key); // still the old state here
  try { localStorage.setItem('closed', JSON.stringify([...closedSecs])); } catch {}
});

function renderLog() {
  const rows = logRows.filter(r => cur === 'all' || !r.loc || r.loc === cur);
  $('log').innerHTML = rows.length ? rows.map(r => `<li><time>${new Date(r.t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time><span>${esc(r.text)}${cur === 'all' && multiLoc() && r.loc && locations[r.loc] ? ` <span class="sub">· ${esc(locName(r.loc))}</span>` : ''}</span></li>`).join('') : '<li class="sub">Nothing recorded yet.</li>';
}
function render() { totals = allTotals(); renderBrand(); renderLocBar(); renderStats(); renderProducts(); renderMachines(); renderRoutes(); renderParts(); renderReports(); renderLog(); }

// ---------- tabs ----------
const TABS = ['stock', 'machines', 'routes', 'parts', 'reports', 'log'];
function show(v) {
  view = v;
  for (const t of TABS) { $('v-' + t).classList.toggle('hide', t !== v); $('tab-' + t).setAttribute('aria-selected', t === v); }
  if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
}
for (const t of TABS) $('tab-' + t).addEventListener('click', () => show(t));
const fromHash = () => { const h = location.hash.slice(1); if (TABS.includes(h)) show(h); };
addEventListener('hashchange', fromHash); fromHash();

$('findType').innerHTML = [['', 'All types'], ...TYPES, ['down', 'Out of order']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('find').addEventListener('input', renderMachines);
$('findType').addEventListener('change', renderMachines);
$('findClear').addEventListener('click', () => { clearFilters(); renderMachines(); $('find').focus(); });

$('locSel').addEventListener('change', e => { cur = e.target.value; try { localStorage.setItem('loc', cur); } catch {} render(); });

// ---------- dialogs ----------
// Field types: text (default), number, date, select (options), lines (one entry per line),
// checks (tick list; its value is an array), qtys (a number for each item; its value is { id: number }),
// sizes (box counts and numbers for each box size), file, and html (shown as is, so escape it first).
// when(values) hides a field; hint can be text or a function of the values.
let onOk = null, onChange = null;
function fieldHtml(f) {
  if (f.html != null) return f.html;
  if (f.type === 'checks') return `<fieldset class="checks"><legend>${esc(f.label)}</legend>${f.all ? `<label class="ck all"><input type="checkbox" data-all> ${esc(f.all)}</label>` : ''}<div class="cks">${
    f.items.map(([v, l]) => `<label class="ck"><input type="checkbox" data-list="${f.id}" value="${esc(v)}"${f.value?.includes(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>`;
  if (f.type === 'qtys') return `<fieldset class="checks"><legend>${esc(f.label)}</legend><div class="cks">${
    f.items.map(([v, l]) => `<label class="ck qty"><span>${esc(l)}</span><input type="number" min="0" step="1" data-qty="${f.id}" data-id="${esc(v)}" placeholder="0"></label>`).join('')}</div></fieldset>`;
  if (f.type === 'sizes') return `<fieldset class="checks"><legend>${esc(f.label)}</legend><div class="szs"><span>Size</span><span>How many?</span><span>Box numbers</span>${
    SIZES.map(([z]) => `<b>${sizeName(z)}</b><input type="number" min="0" step="1" data-size="${z}" aria-label="How many ${z} boxes" placeholder="0"><input type="text" data-nos="${z}" aria-label="${sizeName(z)} box numbers">`).join('')}</div></fieldset>`;
  return `<label for="f-${f.id}">${esc(f.label)}</label>` + (f.options ?
    `<select id="f-${f.id}">${f.options.map(([v, l]) => `<option value="${esc(v)}"${v === f.value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` :
    f.type === 'lines' ? `<textarea id="f-${f.id}" rows="4" placeholder="${esc(f.ph || '')}"></textarea>` :
    `<input id="f-${f.id}" type="${f.type || 'text'}" ${f.accept ? `accept="${f.accept}"` : ''} ${f.type === 'number' ? 'inputmode="decimal" min="0" step="' + (f.step || 1) + '"' : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.ph || '')}">`);
}
function formValues() {
  const vals = {};
  for (const el of $('dlgFields').querySelectorAll('input,select,textarea')) {
    if (el.dataset.list) { (vals[el.dataset.list] ||= []); if (el.checked) vals[el.dataset.list].push(el.value); }
    else if (el.dataset.qty) { (vals[el.dataset.qty] ||= {}); if (num(el.value)) vals[el.dataset.qty][el.dataset.id] = num(el.value); }
    else if (el.dataset.size) (vals.sizes ||= {})[el.dataset.size] = { n: num(el.value), nos: $('dlgFields').querySelector(`[data-nos="${el.dataset.size}"]`).value.trim() };
    else if (el.type === 'file') vals[el.id.slice(2)] = el.files[0] || null;
    else if (el.id) vals[el.id.slice(2)] = el.tagName === 'TEXTAREA' ? el.value.trimEnd() : el.value.trim();
  }
  return vals;
}
function form(title, fields, okText, handler) {
  $('dlgTitle').textContent = title; $('dlgErr').textContent = ''; $('dlgOk').textContent = okText || 'Save';
  $('dlgFields').innerHTML = fields.map(f => `<div class="fld">${fieldHtml(f)}<div class="hint"></div></div>`).join('');
  const boxes = [...$('dlgFields').children];
  const first = fields.find(f => f.type === 'sizes')?.first;
  onChange = () => {
    if (first) numberBoxes(first);
    const v = formValues();
    fields.forEach((f, i) => {
      boxes[i].classList.toggle('hide', Boolean(f.when) && !f.when(v));
      const h = typeof f.hint === 'function' ? f.hint(v) : f.hint;
      boxes[i].lastChild.textContent = h || ''; boxes[i].lastChild.classList.toggle('hide', !h);
    });
    const all = $('dlgFields').querySelector('[data-all]');
    if (all) { const c = [...$('dlgFields').querySelectorAll('[data-list]')], n = c.filter(x => x.checked).length; all.checked = n === c.length; all.indeterminate = n > 0 && n < c.length; }
  };
  onChange();
  onOk = handler; $('dlg').showModal(); $('dlg').scrollTop = 0; setTimeout(() => $('dlgFields').querySelector('input,select,textarea')?.focus(), 30);
}
// Numbers new boxes in order, small first, until the person types their own numbers for a size.
function numberBoxes(next) {
  for (const [z] of SIZES) {
    const n = num($('dlgFields').querySelector(`[data-size="${z}"]`).value), nos = $('dlgFields').querySelector(`[data-nos="${z}"]`);
    if (!nos.dataset.typed) nos.value = n > 1 ? `${next}-${next + n - 1}` : n ? String(next) : '';
    next += n;
  }
}
$('dlgFields').addEventListener('input', e => {
  if (e.target.dataset.nos) e.target.dataset.typed = e.target.value.trim() ? '1' : '';
  if ('all' in e.target.dataset) for (const c of $('dlgFields').querySelectorAll('[data-list]')) c.checked = e.target.checked;
  onChange?.();
});
$('dlgCancel').addEventListener('click', () => $('dlg').close());
$('dlgForm').addEventListener('submit', async e => {
  e.preventDefault();
  try { const msg = await onOk(formValues()); if (msg) { $('dlgErr').textContent = msg; return; } $('dlg').close(); }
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
  const snap = JSON.stringify({ version: 5, settings, locations, products, machines, routes, stops, collections, parts, partUses, imports, removed, log: logRows, wins, plays });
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
const MAX_ADD = 200;
const howMany = v => num(v.count);
const reading = v => (v === '' || v == null ? null : num(v)); // a counter reading, or null when blank
// Names for several new machines: "Claw" gives Claw 1, Claw 2...; "Claw 5" starts at 5.
// Without a number, carries on after the highest one in use.
function numberedNames(name, n) {
  const typed = name.match(/^(.*?)(\d+)$/);
  const base = typed ? typed[1] : name + ' ';
  let start = typed ? Number(typed[2]) : 1;
  if (!typed) for (const m of Object.values(machines)) {
    const rest = m.name.toLowerCase().startsWith(base.toLowerCase()) ? m.name.slice(base.length) : '';
    if (/^\d+$/.test(rest)) start = Math.max(start, Number(rest) + 1);
  }
  return Array.from({ length: n }, (_, i) => base + (typed ? String(start + i).padStart(typed[2].length, '0') : start + i));
}
// "1-20, 25, A3" to a list of box numbers. Anything that isn't number-number is kept as typed.
function boxNumbers(text) {
  const out = [];
  for (const part of String(text || '').split(',').map(s => s.trim()).filter(Boolean)) {
    const r = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (!r) { out.push(part); continue; }
    const a = Number(r[1]), b = Number(r[2]);
    if (b < a || b - a >= 500) throw new Error(`"${part}" isn't a range I can use. Try something like 1-20.`);
    for (let i = a; i <= b; i++) out.push(String(i));
  }
  return [...new Map(out.map(x => [x.toLowerCase(), x])).values()];
}
const nextBoxNo = m => 1 + Math.max(0, ...(m?.boxes || []).map(b => /^\d+$/.test(b.no) ? Number(b.no) : 0));
// The boxes typed into a sizes field. Throws a message the person can act on.
function newBoxes(sizes) {
  const out = [];
  for (const [size] of SIZES) {
    const { n, nos } = sizes?.[size] || { n: 0, nos: '' }, list = boxNumbers(nos);
    if (n > 500) throw new Error('You can add up to 500 boxes of a size at a time.');
    if (n !== list.length) throw new Error(`You entered ${n} ${size} ${n === 1 ? 'box' : 'boxes'} but ${plural(list.length, 'box number')}. Make them match.`);
    for (const no of list) {
      if (out.some(b => b.no.toLowerCase() === no.toLowerCase())) throw new Error(`Box ${no} is listed twice.`);
      out.push({ id: uid(), no, size, items: {} });
    }
  }
  return out;
}
const findBox = (m, no) => (m.boxes || []).find(b => b.no.toLowerCase() === String(no).toLowerCase());

// The split of a machine's earnings with the location's owner.
const BASES = [['gross', 'Total income'], ['net', "What's left after costs"]];
// The owner's part of money that didn't come from a route collection (typed plays and uploads).
function ownerCut(m, amount, cost = 0) {
  const s = m.stopId && (m.split || stops[m.stopId]); if (!s) return 0;
  return Math.max(0, Math.round((s.base === 'net' ? amount - cost : amount) * (Number(s.pct) || 0)) / 100);
}
const pctError = v => v === '' || (Number(v) >= 0 && Number(v) <= 100) ? '' : 'Enter a percentage from 0 to 100.';
const OUTS = [['prizes', 'Prizes out'], ['tickets', 'Tickets out'], ['hand', "No counter, I'll enter how many prizes went out"], ['none', 'Nothing']];

function machineFields(m, place) {
  const adding = !m; m = m || {};
  place = place || (adding ? defaultLoc() : placeOf(m));
  const atStop = v => Boolean(stopOf(v.loc)), unit = u => v => v.unit === u, notCash = v => v.unit !== 'cash', word = v => (v.unit || 'credits').slice(0, -1);
  const fresh = adding || !collections.some(c => c.entries.some(e => machines[e.mid] === m));
  const many = v => adding && howMany(v) > 1, one = v => !many(v), locker = v => v.type === 'locker';
  return [
    ...(adding ? [{ id: 'count', label: 'How many?', type: 'number', value: 1, hint: 'Adding several of the same machine? Enter how many and they are all added at once.' }] : []),
    { id: 'name', label: 'Machine name', value: m.name || '', ph: 'e.g. Crane 1',
      hint: v => { if (!many(v) || !v.name) return ''; const x = numberedNames(v.name, Math.min(howMany(v), MAX_ADD)); return `They will be named ${x[0]} to ${x[x.length - 1]}.`; } },
    { id: 'type', label: 'Machine type', options: TYPES, value: m.type || 'single' },
    ...(manyPlaces() ? [{ id: 'loc', label: 'Location', options: placeOpts(), value: place }] : []),
    { id: 'location', label: 'Spot in the store (optional)', value: m.location || '', ph: 'e.g. Front entrance' },
    { id: 'unit', label: 'Price per play is in', options: UNITS, value: m.unit || 'cash' },
    { id: 'price', when: unit('cash'), label: 'Price per play (optional)', type: 'number', step: '0.01', value: (m.unit || 'cash') === 'cash' ? m.price ?? '' : '' },
    { id: 'per', when: notCash, label: 'How many credits or tokens for one play?', type: 'number', value: m.per ?? '' },
    { id: 'worth', when: notCash, label: 'What one credit or token is worth in dollars (optional)', type: 'number', step: '0.0001', value: (m.unit || 'cash') !== 'cash' ? m.worth ?? '' : '',
      hint: v => notCash(v) && num(v.per) && v.worth !== '' ? `That makes one play ${money(num(v.per) * Number(v.worth))}.` : `Without this, the app can count plays but can't check the money.` },
    { id: 'click', when: v => atStop(v) && unit('cash')(v), label: 'Dollars for one click of the coin counter', type: 'number', step: '0.01', value: (m.unit || 'cash') === 'cash' ? m.worth ?? 1 : 1,
      hint: 'Use 0.25 if the counter clicks once for each quarter.' },
    { id: 'full', when: v => v.type !== 'video', label: 'How many prizes it holds when full (optional)', type: 'number', value: m.full ?? '', hint: 'Used to show how many it needs.' },
    { id: 'out', when: atStop, label: 'The second counter counts', options: OUTS, value: m.out || (m.type === 'video' ? 'tickets' : 'prizes') },
    ...(fresh ? [
      { id: 'startIn', when: v => atStop(v) && one(v), label: 'Coin or credit counter now (optional)', type: 'number', value: m.startIn ?? '', hint: 'With a starting reading, the first collection can already work out plays.' },
      { id: 'startOut', when: v => atStop(v) && one(v) && ['prizes', 'tickets'].includes(v.out), label: 'Prize or ticket counter now (optional)', type: 'number', value: m.startOut ?? '' }] : []),
    { id: 'prizeCost', when: v => v.type !== 'video', label: 'Cost per prize when none are loaded in the app (optional)', type: 'number', step: '0.01', value: m.prizeCost ?? '',
      hint: "Only for prizes you don't track under Stock." },
    { id: 'own', when: atStop, label: 'Split with the location owner', options: [['stop', 'Same as the stop'], ['own', 'Different for this machine']], value: m.split ? 'own' : 'stop' },
    { id: 'pct', when: v => atStop(v) && v.own === 'own', label: "Owner's percentage", type: 'number', step: 'any', value: m.split?.pct ?? '' },
    { id: 'base', when: v => atStop(v) && v.own === 'own', label: 'Percentage of', options: BASES, value: m.split?.base || 'gross' },
    { id: 'swipers', when: one, label: 'Swiper number(s)', value: (m.stations || []).map(s => s.swiper).join(', '), ph: 'e.g. 1041  or  1041, 1042, 1043, 1044',
      hint: 'For machines with more than one swiper or player spot (like a 4-player Chibi), list every swiper number separated by commas.' },
    { id: 'serial', when: one, label: 'Serial number (optional)', value: m.serial || '', ph: 'e.g. SN-204418', hint: 'Handy for telling machines apart when they have no swiper.' },
    ...(adding ? [
      { id: 'swiperLines', when: many, label: 'Swiper numbers, one line per machine (optional)', type: 'lines', ph: '1041\n1042\n1043' },
      { id: 'serialLines', when: many, label: 'Serial numbers, one line per machine (optional)', type: 'lines', ph: 'SN-204418\nSN-204419\nSN-204420',
        hint: 'The first line goes to the first machine, and so on. Leave a line empty to skip a machine.' },
      { id: 'sizes', type: 'sizes', when: locker, first: 1, label: 'Boxes (optional)', hint: 'For example 5 small and 2 large. They are numbered for you, and you can change the numbers. You can add boxes later too.' },
    ] : []),
  ];
}
// The parts of a machine that come straight from the form, for adding and editing.
function machineSetup(v) {
  const bad = pctError(v.pct || '');
  if (v.own === 'own' && bad) throw new Error(bad);
  const cash = v.unit === 'cash', atStop = Boolean(stopOf(v.loc)), per = cash ? null : num(v.per) || null;
  const worth = cash ? (atStop ? priceOf(v.click) ?? 1 : null) : priceOf(v.worth);
  return { type: v.type, location: v.location, unit: v.unit, per, worth, price: cash ? priceOf(v.price) : per && worth != null ? per * worth : null,
    full: v.type === 'video' || v.full === '' ? null : num(v.full), prizeCost: v.type === 'video' ? null : priceOf(v.prizeCost), out: v.type === 'video' && v.out !== 'none' ? 'tickets' : v.out,
    split: atStop && v.own === 'own' ? { pct: Number(v.pct) || 0, base: v.base } : null };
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

$('addMachine').addEventListener('click', () => addMachine());
const addMachine = place => form(place ? `Add machine at ${stopOf(place).name}` : 'Add machine', machineFields(null, place), 'Add', async v => {
  const n = howMany(v);
  if (!n) return 'Enter how many machines to add.';
  if (n > MAX_ADD) return `You can add up to ${MAX_ADD} machines at a time.`;
  if (!v.name) return 'Give the machine a name.';
  const many = n > 1, at = {}; setPlace(at, v.loc || defaultLoc());
  const loc = at.locationId, setup = machineSetup(v);
  const names = many ? numberedNames(v.name, n) : [v.name];
  const lines = t => t.split('\n').map(x => x.trim());
  const swipers = many ? lines(v.swiperLines) : [v.swipers], serials = many ? lines(v.serialLines) : [v.serial];
  if (swipers.length > n) return `There are ${swipers.length} lines of swiper numbers for ${n} machines.`;
  if (serials.length > n) return `There are ${serials.length} lines of serial numbers for ${n} machines.`;
  if (many) {
    const used = new Set(Object.values(machines).map(m => m.name.toLowerCase()));
    const clash = names.find(x => used.has(x.toLowerCase()));
    if (clash) return `There is already a machine named ${clash}. Try a different name or starting number.`;
  }
  const boxes = names.map(() => v.type === 'locker' ? newBoxes(v.sizes) : []);
  names.forEach((name, i) => {
    machines[uid()] = { name, ...setup, ...at, stations: parseStations(swipers[i]), serial: serials[i] || '', startIn: reading(v.startIn), startOut: reading(v.startOut),
      boxes: boxes[i], repairs: [], items: {}, created: Date.now() };
  });
  clearFilters(); // so the new machines are visible
  log(many ? `Added ${n} machines (${typeName(v.type).toLowerCase()}): ${names[0]} to ${names[n - 1]}` : `Added ${typeName(v.type).toLowerCase()} ${v.name}`, loc); await commit();
});

// Puts one machine back to 0. what: 'stats', 'pull' (prizes to storage) or 'clear' (prizes written off).
function resetMachine(mid, what) {
  const m = machines[mid], had = allTotals()[mid].all;
  if (what === 'pull') returnPrizes(m);
  if (what !== 'stats') for (const h of holders(m)) h.items = {};
  m.resetAt = Date.now();
  log(`Reset ${m.name} (had ${had.plays} plays, ${money(had.money)}, ${had.wins} wins)${what === 'pull' ? '; prizes returned to storage' : what === 'clear' ? '; prizes inside written off' : ''}`, m.locationId);
}
function returnPrizes(m) { for (const [id, q] of Object.entries(inside(m))) products[id] = withStock(products[id], m.locationId, q); }
const saveFirst = () => ({ id: 'save', label: "Save this month's report first?", options: [['no', 'No'], ['yes', 'Yes, save it as a spreadsheet']], value: 'no' });
$('resetMany').addEventListener('click', () => {
  const list = sorted(curMachines()), showLoc = new Set(list.map(([, m]) => placeOf(m))).size > 1;
  if (showLoc) list.sort((a, b) => byText(placeName(a[1]), placeName(b[1])));
  form('Reset machines', [
    { id: 'mids', type: 'checks', label: 'Which machines?', all: `All machines${cur === 'all' ? '' : ' at ' + locName(cur)} (${list.length})`,
      items: list.map(([id, m]) => [id, m.name + (showLoc ? ` · ${placeName(m)}` : '')]) },
    { id: 'what', label: 'What should go back to 0?', options: [
      ['stats', 'Plays, money made and wins only'],
      ['pull', 'Plays, money, wins, and return prizes inside to storage'],
      ['clear', 'Plays, money, wins, and write off prizes inside'],
    ], value: 'stats', hint: 'Reports and repair logs keep their past numbers.' },
    saveFirst(),
  ], 'Reset', async v => {
    if (!v.mids.length) return 'Tick at least one machine.';
    const n = v.mids.reduce((s, id) => s + sumQty(inside(machines[id])), 0);
    const extra = !n || v.what === 'stats' ? '' : v.what === 'pull' ? ` The ${plural(n, 'prize')} inside go back to storage.` : ` The ${plural(n, 'prize')} inside are removed from inventory.`;
    const which = v.mids.length === 1 ? machines[v.mids[0]].name : v.mids.length === list.length ? `all ${list.length} machines` : `${v.mids.length} machines`;
    if (!await areYouSure(`Reset ${which} to 0?`, `Plays, money made and wins start over from now.${extra}`, `Yes, reset ${v.mids.length === 1 ? 'it' : v.mids.length}`)) return;
    if (v.save === 'yes' && !await saveMonth()) return;
    for (const id of v.mids) resetMachine(id, v.what);
    await commit();
  });
});

$('addLoc').addEventListener('click', () => form('Add location', [{ id: 'name', label: 'Location name', ph: 'e.g. Westgate Mall' }], 'Add location', async v => {
  if (!v.name) return 'Give the location a name.';
  const id = uid(); locations[id] = { name: v.name, created: Date.now() };
  cur = id; saveLoc();
  log(`Added location ${v.name}`, id); await commit();
}));
$('editLoc').addEventListener('click', () => {
  const id = cur, L = locations[id]; if (!L) return;
  const used = Object.values(machines).some(m => m.locationId === id) || Object.values(routes).some(x => x.locationId === id) || Object.values(products).some(p => num(p.stock?.[id]) > 0);
  form(`Edit ${L.name}`, [{ id: 'name', label: 'Location name', value: L.name,
      hint: used || !multiLoc() ? 'A location can be deleted once it has no machines, stock or routes using it, and it is not the only one.' : '' },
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
  { id: 'to', label: 'To', options: locOpts(), value: locOpts().find(([id]) => id !== (cur !== 'all' ? cur : locOpts()[0][0]))?.[0] },
  { id: 'q', label: 'How many?', type: 'number' }], 'Move', async v => {
  const p = products[v.p], q = num(v.q);
  if (v.from === v.to) return 'Pick two different locations.';
  if (!q) return 'Enter a quantity above 0.';
  if (q > num(p.stock?.[v.from])) return `Only ${num(p.stock?.[v.from])} ${p.name} in storage at ${locName(v.from)}.`;
  products[v.p] = withStock(withStock(p, v.from, -q), v.to, q);
  log(`Moved ${q} × ${p.name} from ${locName(v.from)} to ${locName(v.to)}`, v.to); await commit();
}));

const recordWin = (mid, pid, q) => wins.push({ t: Date.now(), mid, pid, q, c: products[pid]?.cost ?? null });
// Give wins that had no cost yet the one just entered. Wins that already have a cost keep it.
function fillCosts(pid, cost, mid) { if (cost != null) for (const w of wins) if (w.pid === pid && (!mid || w.mid === mid) && w.c == null) w.c = cost; }
// When something happened on a day: now if it is today, otherwise noon that day.
function dayTime(day) { if (day === today()) return Date.now(); const [y, mo, d] = day.split('-').map(Number); return new Date(y, mo - 1, d, 12).getTime(); }

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const a = b.dataset.a, pid = b.dataset.p, mid = b.dataset.m, p = products[pid], m = machines[mid];
  const ml = m?.locationId, box = m?.boxes?.find(x => x.id === b.dataset.b), h = box || m; // h holds the prizes
  if (a === 'receive') form(`Receive ${p.name}`, [...locField('Received at'), { id: 'q', label: 'How many arrived?', type: 'number' }], 'Add to storage', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.';
    const loc = pickLoc(v); products[pid] = withStock(p, loc, q);
    log(`Received ${q} × ${p.name} into storage`, loc); await commit();
  });
  if (a === 'editP') {
    const editLoc = cur !== 'all' ? cur : (multiLoc() ? null : defaultLoc());
    form(`Edit ${p.name}`, [{ id: 'name', label: 'Product name', value: p.name },
      ...(editLoc ? [{ id: 'storage', label: `Quantity in storage${multiLoc() ? ' at ' + locName(editLoc) : ''} (set exact count)`, type: 'number', value: num(p.stock?.[editLoc]) }] : []),
      { id: 'cost', label: 'Cost per unit (optional)', type: 'number', step: '0.01', value: p.cost ?? '',
        hint: 'Used for profit. A new cost counts for wins from now on; past wins keep the cost they had.' },
      { id: 'low', label: 'Warn when storage drops to (optional)', type: 'number', value: p.low ?? '',
        hint: editLoc ? '' : 'To fix a storage count, pick a location at the top first.' },
      { id: 'del', label: 'Delete this product?', options: [['no', 'Keep it'], ['yes', 'Delete it and remove it from all machines']], value: 'no' }], 'Save', async v => {
      if (v.del === 'yes') {
        if (!await areYouSure(`Delete ${p.name}?`, 'It is removed from storage at every location and from every machine. This cannot be undone.', 'Delete product')) return;
        for (const mm of Object.values(machines)) for (const x of holders(mm)) if (x.items) delete x.items[pid];
        delete products[pid]; log(`Deleted product ${p.name}`); await commit(); return;
      }
      if (!v.name) return 'Give the product a name.';
      const np = { ...p, name: v.name, cost: v.cost === '' ? null : Number(v.cost), low: v.low === '' ? null : num(v.low) };
      if (editLoc) {
        const st = num(v.storage), was = num(p.stock?.[editLoc]);
        np.stock = { ...p.stock, [editLoc]: st };
        if (st !== was) log(`Adjusted storage count of ${v.name} from ${was} to ${st}`, editLoc);
      }
      products[pid] = np; fillCosts(pid, np.cost); await commit();
    });
  }
  if (a === 'load') {
    if (!Object.keys(products).length) { form('No products yet', [], 'OK', () => {}); return; }
    const boxed = m.boxes?.length > 0;
    form(`Load ${where(m, box)}`, [{ id: 'p', label: 'Product', options: prodOpts(ml) },
      ...(boxed ? [{ id: 'boxes', label: 'Box number(s)', value: box?.no || '', ph: 'e.g. 3  or  1-10', hint: 'List several to put the same prize in each one.' }] : []),
      { id: 'q', label: boxed ? 'How many in each box?' : 'How many to put in?', type: 'number', value: boxed ? 1 : '' }], 'Load', async v => {
      const pp = products[v.p], q = num(v.q); if (!q) return 'Enter a quantity above 0.';
      const to = [];
      if (boxed) {
        for (const no of findBox(m, v.boxes) ? [v.boxes] : boxNumbers(v.boxes)) {
          const bx = findBox(m, no);
          if (!bx) return `${m.name} has no box ${no}.`;
          if (bx.size === 'small' && sumQty(bx.items) + q > 1) return sumQty(bx.items) ? `Box ${bx.no} is small and already has a prize.` : `Box ${bx.no} is small, so it holds one prize.`;
          to.push(bx);
        }
        if (!to.length) return 'Enter a box number.';
      } else to.push(m);
      const total = q * to.length, have = num(pp.stock?.[ml]);
      if (total > have) return `${to.length > 1 ? `That takes ${total}, but there are only` : 'Only'} ${have} ${pp.name} in storage${multiLoc() ? ' at ' + locName(ml) : ''}. Receive or move more first.`;
      products[v.p] = withStock(pp, ml, -total);
      for (const x of to) x.items = { ...x.items, [v.p]: num(x.items?.[v.p]) + q };
      log(`Loaded ${total} × ${pp.name} into ${m.name}${boxed ? ` ${to.length > 1 ? 'boxes' : 'box'} ${to.map(x => x.no).join(', ')}` : ''}`, ml); await commit();
    });
  }
  if (a === 'toBox') form(`Put ${p.name} in a box`, [
    { id: 'no', label: 'Box', options: sortedBoxes(m).filter(x => x.size !== 'small' || !sumQty(x.items)).map(x => [x.id, `Box ${x.no} (${sizeName(x.size).toLowerCase()}, ${sumQty(x.items) ? sumQty(x.items) + ' inside' : 'empty'})`]) },
    { id: 'q', label: `How many? (${num(m.items[pid])} not in a box)`, type: 'number', value: 1 }], 'Put in box', async v => {
    const bx = m.boxes.find(x => x.id === v.no), q = num(v.q);
    if (!bx) return 'Every box is full. Add a box first.';
    if (!q) return 'Enter a quantity above 0.';
    if (q > num(m.items[pid])) return `There are only ${num(m.items[pid])} not in a box.`;
    if (bx.size === 'small' && q > 1) return `Box ${bx.no} is small, so it holds one prize.`;
    m.items = { ...m.items, [pid]: num(m.items[pid]) - q };
    bx.items = { ...bx.items, [pid]: num(bx.items?.[pid]) + q };
    log(`Put ${q} × ${p.name} in ${where(m, bx)}`, ml); await commit();
  });
  if (a === 'addBoxes') form(`Add boxes to ${m.name}`, [
    { id: 'sizes', type: 'sizes', first: nextBoxNo(m), label: 'Boxes to add', hint: 'They are numbered for you, and you can change the numbers.' }], 'Add boxes', async v => {
    const add = newBoxes(v.sizes);
    if (!add.length) return 'Enter how many boxes to add.';
    const dup = add.find(x => findBox(m, x.no)); if (dup) return `${m.name} already has a box ${dup.no}.`;
    m.boxes = [...(m.boxes || []), ...add];
    log(`Added ${SIZES.map(([z]) => [z, add.filter(x => x.size === z)]).filter(([, l]) => l.length).map(([z, l]) => `${plural(l.length, z + ' box', z + ' boxes')} (${l.map(x => x.no).join(', ')})`).join(' and ')} to ${m.name}`, ml); await commit();
  });
  if (a === 'editBox') form(`Edit ${where(m, box)}`, [
    { id: 'no', label: 'Box number', value: box.no },
    { id: 'size', label: 'Size', options: SIZES, value: box.size },
    { id: 'del', label: 'Remove this box?', options: [['no', 'Keep it'], ['yes', 'Remove it and return its prizes to storage']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      const n = sumQty(box.items);
      if (!await areYouSure(`Remove box ${box.no}?`, n ? `The ${plural(n, 'prize')} inside go back to storage.` : 'This box is empty.', 'Remove box')) return;
      for (const [id, q] of Object.entries(box.items || {})) if (products[id] && num(q)) products[id] = withStock(products[id], ml, num(q));
      m.boxes = m.boxes.filter(x => x !== box); log(`Removed box ${box.no} from ${m.name}`, ml); await commit(); return;
    }
    if (!v.no) return 'Give the box a number.';
    const other = findBox(m, v.no); if (other && other !== box) return `${m.name} already has a box ${v.no}.`;
    if (v.size === 'small' && sumQty(box.items) > 1) return 'A small box holds one prize, and this one has more. Pull some first.';
    Object.assign(box, { no: v.no, size: v.size }); await commit();
  });
  if (a === 'broken') form(`${m.name} is out of order`, [
    { id: 'out', label: 'Since', type: 'date', value: today() },
    { id: 'note', label: "What's wrong? (optional)", ph: 'e.g. Claw is stuck' }], 'Mark out of order', async v => {
    if (!v.out) return 'Pick a date.';
    m.repairs = [{ id: uid(), out: v.out, note: v.note, fixed: null, fixNote: '' }, ...(m.repairs || [])];
    log(`${m.name} is out of order${v.note ? ': ' + v.note : ''}`, ml); await commit();
  });
  if (a === 'fixed') form(`${m.name} is fixed`, [
    { id: 'fixed', label: 'Fixed on', type: 'date', value: today() },
    { id: 'note', label: 'What was done? (optional)', ph: 'e.g. Replaced the claw motor' }, ...partsField(mid)], 'Mark fixed', async v => {
    const rep = openRepair(m);
    if (!v.fixed) return 'Pick a date.';
    if (v.fixed < rep.out) return `It went out of order on ${dayText(rep.out)}, so it can't be fixed before that.`;
    const short = partsShort(v.used); if (short) return short;
    Object.assign(rep, { fixed: v.fixed, fixNote: v.note });
    useParts(mid, v.used, rep, dayTime(v.fixed));
    log(`${m.name} is fixed${v.note ? ': ' + v.note : ''}`, ml); await commit();
  });
  if (a === 'repairs') form(`Repair log: ${m.name}`, [
    { html: `<ul class="reps">${m.repairs.map(x => `<li><b>${esc(dayText(x.out))}</b> ${x.fixed ? `to <b>${esc(dayText(x.fixed))}</b>` : '<span class="low">still out of order</span>'}${x.note ? `<div>Problem: ${esc(x.note)}</div>` : ''}${x.fixNote ? `<div>Fix: ${esc(x.fixNote)}</div>` : ''}${usedText(x) ? `<div>Parts: ${esc(usedText(x))}</div>` : ''}</li>`).join('')}</ul>` },
    { id: 'del', label: 'Added one by mistake?', options: [['', 'Keep them all'], ...m.repairs.map((x, i) => [String(i), `Delete ${dayText(x.out)}${x.note ? ': ' + x.note : ''}`])], value: '' }], 'Done', async v => {
    if (v.del === '') return;
    const gone = m.repairs[v.del];
    if (!await areYouSure('Delete this repair?', `${dayText(gone.out)}${gone.note ? ': ' + gone.note : ''} will be removed from the repair log.${usedText(gone) ? ' The parts it used go back on hand.' : ''}`, 'Delete it')) return;
    returnParts(gone);
    m.repairs = m.repairs.filter(x => x !== gone); log(`Deleted a repair from ${m.name}`, ml); await commit();
  });
  if (a === 'unload') form(`Pull ${p.name} from ${where(m, box)}`, [{ id: 'q', label: `How many back to storage? (${num(h.items[pid])} inside)`, type: 'number', value: num(h.items[pid]) }], 'Move to storage', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.'; if (q > num(h.items[pid])) return `There are only ${num(h.items[pid])} inside.`;
    if (!await areYouSure(`Remove ${q} × ${p.name}?`, `${q} ${p.name} will be taken out of ${where(m, box)} and put back in storage.`, 'Yes, remove them')) return;
    products[pid] = withStock(p, ml, q);
    h.items = { ...h.items, [pid]: num(h.items[pid]) - q };
    log(`Pulled ${q} × ${p.name} from ${where(m, box)} back to storage`, ml); await commit();
  });
  if (a === 'won') form(`${p.name} won from ${where(m, box)}`, [{ id: 'q', label: `How many were won? (${num(h.items[pid])} inside)`, type: 'number' }], 'Record', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.'; if (q > num(h.items[pid])) return `There are only ${num(h.items[pid])} inside.`;
    if (!await areYouSure(`Record ${q} × ${p.name} as won?`, `${q} ${p.name} will be removed from ${where(m, box)} and counted as wins.`, 'Yes, record wins')) return;
    recordWin(mid, pid, q);
    h.items = { ...h.items, [pid]: num(h.items[pid]) - q };
    log(`${q} × ${p.name} won from ${where(m, box)}`, ml); await commit();
  });
  if (a === 'count') {
    // One line per prize, in each box and loose in the machine.
    const lines = [m, ...sortedBoxes(m)].flatMap(x => Object.entries(x.items || {}).filter(([id, q]) => products[id] && num(q) > 0)
      .map(([id, q]) => ({ x, id, was: num(q), label: (x === m ? '' : `Box ${x.no}: `) + products[id].name })));
    if (!lines.length) { form('Nothing to count', [], 'OK', () => {}); return; }
    form(`Count ${m.name}`, lines.map((l, i) => ({ id: 'c' + i, label: `${l.label} (system says ${l.was})`, type: 'number', value: l.was })), 'Save count', async v => {
      const gone = [];
      for (const [i, l] of lines.entries()) {
        const c = num(v['c' + i]);
        if (c > l.was) return `${l.label}: count is higher than what was loaded. Use Load prizes for extra stock.`;
        if (c < l.was) gone.push({ ...l, c });
      }
      const notes = gone.map(l => `${l.was - l.c} × ${l.label}`).join(', ');
      if (gone.length && !await areYouSure('Save this count?', `${notes} will be removed from ${m.name} and counted as wins.`, 'Yes, save count')) return;
      for (const l of gone) { recordWin(mid, l.id, l.was - l.c); l.x.items = { ...l.x.items, [l.id]: l.c }; }
      log(gone.length ? `Counted ${m.name}: ${notes} won since last count` : `Counted ${m.name}: no change`, ml); await commit();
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
      counts.forEach((c, i) => { if (c) plays.push({ t, mid, st: i, plays: c, amount: amount * c / total, owner: ownerCut(m, amount * c / total) }); });
      log(`Recorded ${total} plays (${money(amount)}) on ${m.name}`, ml); await commit();
    });
  }
  if (a === 'reset') {
    const n = sumQty(inside(m));
    form(`Reset ${m.name}`, [
      { id: 'what', label: 'What should go back to 0?', options: [
        ['stats', 'Plays, money made and wins only'],
        ...(n ? [['pull', `Plays, money, wins, and return the ${n} prizes inside to storage`], ['clear', `Plays, money, wins, and write off the ${n} prizes inside`]] : []),
      ], value: 'stats', hint: 'Use this for a new month or a new prize. Reports keep past numbers.' },
      saveFirst(),
    ], 'Reset', async v => {
      const extra = v.what === 'pull' ? ` The ${n} prizes inside go back to storage.` : v.what === 'clear' ? ` The ${n} prizes inside are removed from inventory.` : '';
      if (!await areYouSure(`Reset ${m.name} to 0?`, `Plays, money made and wins for this machine start over from now.${extra}`, 'Yes, reset')) return;
      if (v.save === 'yes' && !await saveMonth()) return;
      resetMachine(mid, v.what); await commit();
    });
  }
  if (a === 'editM') form(`Edit ${m.name}`, [...machineFields(m),
    { id: 'del', label: 'Delete this machine?', options: [['no', 'Keep it'], ['yes', 'Delete it and return its prizes to storage']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${m.name}?`, 'The machine is removed and any prizes inside go back to storage. This cannot be undone.', 'Delete machine')) return;
      returnPrizes(m);
      removed[mid] = { name: m.name, type: m.type, serial: m.serial, place: placeName(m), locationId: ml };
      delete machines[mid]; log(`Deleted machine ${m.name}; its prizes went back to storage`, ml); await commit(); return;
    }
    if (!v.name) return 'Give the machine a name.';
    const setup = machineSetup(v), was = placeOf(m), at = {}, dropBoxes = v.type !== 'locker' && m.boxes?.length;
    setPlace(at, v.loc || was);
    if (dropBoxes && !await areYouSure(`Change ${m.name} to ${typeName(v.type).toLowerCase()}?`, `Its ${plural(m.boxes.length, 'box', 'boxes')} will be removed. The prizes stay in the machine.`, 'Yes, change it')) return;
    if (placeOf(at) !== was) {
      const n = sumQty(inside(m)), from = placeName(m);
      if (n && !await areYouSure(`Move ${m.name} to ${placeName(at)}?`, `The ${n} prizes inside move with it.`, 'Yes, move it')) return;
      log(`Moved ${m.name} from ${from} to ${placeName(at)}`, at.locationId);
    }
    Object.assign(m, { name: v.name, ...setup, ...at, stations: parseStations(v.swipers, m.stations), serial: v.serial });
    if ('startIn' in v) Object.assign(m, { startIn: reading(v.startIn), startOut: reading(v.startOut) });
    fillCosts(null, m.prizeCost, mid);
    if (dropBoxes) { m.items = inside(m); m.boxes = []; }
    await commit();
  });
});
