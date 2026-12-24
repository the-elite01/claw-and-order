// Routes, stops and collections.
// routes[id] = { name, locationId (storage its prizes come from), overdue (days, or null) }
// stops[id] = { routeId, name, address, owner, contact, pct, base: 'gross' | 'net' }
// collections[] = { id, t, day, stopId, routeId, stop, route, owner name and split as they were, costs, costNote, note,
//   ownerShare, entries, edits: [{ t, note, was }] }
// Each entry is one machine: what the person typed (in, out, cash, card, modes, picks, restock, note), its price and
// split at the time (pay, pct, base, outKind), and what was worked out from it by applyEntry.
let routeView = { at: 'list' };
const cents = v => Math.round((Number(v) || 0) * 100) / 100;
const colTotal = c => cents(c.entries.reduce((s, e) => s + e.cash + e.card, 0));
const stopCollections = sid => collections.filter(c => c.stopId === sid).sort((a, b) => b.t - a.t);

// ---------- counters ----------
// The last reading before time t: { value }, from an earlier collection or the machine's starting reading.
function lastReading(mid, key, t, skip) {
  let best = null;
  for (const c of collections) if (c !== skip && c.t < t && (!best || c.t > best.t)) {
    const e = c.entries.find(x => x.mid === mid);
    if (e && e[key] != null && !(key === 'out' && e.outKind === 'hand')) best = { t: c.t, value: e[key] };
  }
  return best ? best.value : machines[mid]?.[key === 'in' ? 'startIn' : 'startOut'] ?? null;
}
// How far a counter moved. null when there is nothing to compare with.
// mode: '' normal, 'new' replaced or started over (from startAt), 'roll' went past its highest number.
function moved(now, prev, mode, startAt) {
  if (now == null || prev == null) return null;
  if (mode === 'new') return Math.max(0, now - num(startAt));
  if (mode === 'roll' && now < prev) return 10 ** String(prev).length - prev + now;
  return Math.max(0, now - prev);
}

// ---------- applying and undoing ----------
// w is what gets changed: the real data, or copies of it while the person is still typing.
const realWorld = () => ({ products, machines, plays, wins });
const holderIn = (m, box) => (box && m.boxes?.find(b => b.id === box)) || m;
const addTo = (h, pid, q) => { h.items = { ...h.items, [pid]: Math.max(0, num(h.items?.[pid]) + q) }; };
// The prizes in a machine as separate lines: loose ones, then each box.
const prizeLines = m => [m, ...sortedBoxes(m)].flatMap(h => Object.entries(h.items || {}).filter(([pid, q]) => products[pid] && num(q) > 0)
  .map(([pid, q]) => ({ box: h === m ? null : h.id, no: h === m ? '' : h.no, pid, q: num(q) })));
// Shares out n prizes over the loose lines by how many of each there are.
function autoPicks(m, n) {
  const lines = prizeLines(m).filter(l => !l.box), all = lines.reduce((s, l) => s + l.q, 0);
  if (!all) return [];
  n = Math.min(n, all);
  const out = lines.map(l => ({ ...l, exact: l.q * n / all })).map(l => ({ box: l.box, pid: l.pid, q: Math.floor(l.exact), rest: l.exact % 1 }));
  let left = n - out.reduce((s, l) => s + l.q, 0);
  for (const l of [...out].sort((a, b) => b.rest - a.rest)) if (left > 0) { l.q++; left--; }
  return out.map(({ box, pid, q }) => ({ box, pid, q }));
}

function applyEntry(w, c, e, skip) {
  const m = w.machines[e.mid]; if (!m) return;
  e.prevIn = lastReading(e.mid, 'in', c.t, skip); e.prevOut = lastReading(e.mid, 'out', c.t, skip);
  e.clicks = moved(e.in, e.prevIn, e.modeIn, e.startIn);
  const income = cents(e.cash + e.card), { unit, per, worth, price } = e.pay;
  // The first visit has no earlier reading, so plays are worked out from the money when there's a price.
  e.guess = e.clicks == null && e.prevIn == null && price > 0 && income > 0;
  e.plays = e.clicks != null ? Math.round(unit === 'cash' ? (price > 0 ? e.clicks * (worth ?? 1) / price : e.clicks) : e.clicks / (per || 1)) : e.guess ? Math.round(income / price) : 0;
  e.expected = e.clicks != null && worth != null ? cents(e.clicks * worth) : null;
  e.off = e.expected == null ? 0 : cents(income - e.expected);
  if (Math.abs(e.off) < 1 || Math.abs(e.off) <= e.expected * 0.02) e.off = 0;
  // Prizes or tickets that went out.
  e.gave = e.outKind === 'hand' ? num(e.out) : e.outKind === 'none' ? 0 : moved(e.out, e.prevOut, e.modeOut, e.startOut) ?? 0;
  e.taken = []; e.unknown = 0; e.cost = 0; e.noCost = 0; e.costs ||= {};
  if (e.outKind !== 'tickets') {
    let left = e.gave;
    for (const p of e.picks || autoPicks(m, e.gave)) {
      const h = holderIn(m, p.box), q = Math.min(num(p.q), left, num(h.items?.[p.pid]));
      if (!q || !w.products[p.pid]) continue;
      addTo(h, p.pid, -q); left -= q;
      e.taken.push({ box: p.box, pid: p.pid, q });
      winFrom(p.pid, q, w.products[p.pid].cost);
    }
    e.unknown = left; // went out, but not from what the app has inside
    if (left) winFrom(null, left, m.prizeCost);
  }
  function winFrom(pid, q, cost) {
    const key = pid || 'none';
    e.costs[key] ??= cost ?? null; // keep the cost it had if this is worked out again later
    if (e.costs[key] == null) e.noCost += q; else e.cost += q * e.costs[key];
    w.wins.push({ t: c.t, mid: e.mid, pid, q, c: e.costs[key], col: c.id });
  }
  e.cost = cents(e.cost);
  // took is what storage had to give, so undoing puts back the same number.
  for (const r of e.restock) if (w.products[r.pid]) {
    r.took = Math.min(num(r.q), num(w.products[r.pid].stock?.[m.locationId])); r.from = m.locationId;
    w.products[r.pid] = withStock(w.products[r.pid], r.from, -r.took);
    addTo(holderIn(m, r.box), r.pid, num(r.q));
  }
  e.inside = sumQty(inside(m));
  e.need = m.full != null && hasPrizes(m) ? Math.max(0, num(m.full) - e.inside) : null;
  e.owner = cents((e.base === 'net' ? income - e.cost : income) * e.pct / 100);
  w.plays.push({ t: c.t, mid: e.mid, st: 0, plays: e.plays, amount: income, owner: e.owner, col: c.id });
}
function undoEntry(w, c, e) {
  const m = w.machines[e.mid]; if (!m) return;
  for (const r of e.restock) if (w.products[r.pid]) {
    addTo(holderIn(m, r.box), r.pid, -num(r.q));
    w.products[r.pid] = withStock(w.products[r.pid], r.from, num(r.took));
  }
  for (const x of e.taken) if (w.products[x.pid]) addTo(holderIn(m, x.box), x.pid, x.q);
  const mine = x => x.col === c.id && x.mid === e.mid;
  w.plays = w.plays.filter(x => !mine(x)); w.wins = w.wins.filter(x => !mine(x));
}
// Adds up the owner's share for the stop. Costs entered for the stop come off when its split is after costs.
function finishCollection(w, c) {
  const raw = c.entries.reduce((s, e) => s + (e.owner || 0), 0) - (c.base === 'net' ? c.costs * c.pct / 100 : 0);
  c.ownerShare = cents(Math.max(0, raw));
  for (const p of w.plays) if (p.col === c.id) p.owner = raw < 0 ? 0 : c.entries.find(e => e.mid === p.mid)?.owner || 0;
}
// Every later reading of a machine depends on the one before it. So to change a collection, later entries for its
// machines are undone newest first, the change is made, and they are applied again oldest first.
function rewrite(from, mids, change) {
  const w = realWorld(), later = () => collections.filter(c => c.t >= from).flatMap(c => c.entries.filter(e => mids.has(e.mid)).map(e => ({ c, e }))).sort((a, b) => a.c.t - b.c.t);
  for (const { c, e } of later().reverse()) undoEntry(w, c, e);
  change();
  const again = later();
  for (const { c, e } of again) applyEntry(w, c, e, c);
  for (const c of new Set(again.map(x => x.c))) finishCollection(w, c);
  plays = w.plays; wins = w.wins;
}

// ---------- list of routes ----------
const daysSince = t => { const a = new Date(t), b = new Date(); return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000); };
function visitText(sid, R) {
  const last = stopCollections(sid)[0];
  if (!last) return { text: 'Not collected yet', late: false };
  const n = daysSince(last.t), late = R.overdue != null && n > R.overdue;
  return { text: `${n <= 0 ? 'Collected today' : n === 1 ? 'Collected yesterday' : `${n} days since last collection`}${late ? ' · overdue' : ''}`, late };
}
const splitText = (pct, base) => Number(pct) ? `${Number(pct)}% of ${base === 'net' ? "what's left after costs" : 'total income'}` : 'No split';
const machinesAt = sid => sorted(machines).filter(([, m]) => m.stopId === sid);

function renderRoutes() {
  if (routeView.at === 'collect') {
    // Something changed on another tab. Redraw with what's been typed so far.
    if (col && stops[col.sid]) { openCollect(col.sid, col.old, typedSoFar()); return; }
    col = null;
  }
  const stp = stops[routeView.stop];
  if (routeView.at === 'past' && stp) { renderPast(routeView.stop, stp); return; }
  routeView = { at: 'list' };
  const list = sorted(routes);
  $('routes').innerHTML = `<div class="bar"><h2>Routes</h2><div class="btns"><button class="b" data-r="addRoute">Add route</button></div></div>` + (list.length ? list.map(([rid, R]) => {
    const here = stopList(rid), late = here.filter(([sid]) => visitText(sid, R).late).length;
    return `<section class="rt"><div class="bar"><h3>${esc(R.name)}</h3>${late ? `<span class="low">${plural(late, 'stop')} overdue</span>` : ''}<div class="btns"><button class="b s" data-r="addStop" data-id="${esc(rid)}">Add stop</button><button class="b g s" data-r="routeReport" data-id="${esc(rid)}">Report</button><button class="b g s" data-r="editRoute" data-id="${esc(rid)}">Edit</button></div></div>
      ${here.length ? `<div class="grid">${here.map(([sid, S]) => stopCard(sid, S, R)).join('')}</div>` : '<div class="empty">No stops yet. Add the locations on this route.</div>'}</section>`;
  }).join('') : '<div class="empty">No routes yet. Add a route, then the stops on it and the machines at each stop.</div>');
}
function stopCard(sid, S, R) {
  const ms = machinesAt(sid), need = ms.reduce((s, [, m]) => s + needs(m), 0), down = ms.filter(([, m]) => openRepair(m)).length, v = visitText(sid, R), id = `data-id="${esc(sid)}"`;
  const past = stopCollections(sid).length, draft = hasDraft(sid);
  return `<article class="mc stop"><div class="hd"><div><h3>${esc(S.name)}</h3>${S.address ? `<div class="loc">${esc(S.address)}</div>` : ''}</div><div class="tot">${ms.length}<small>${ms.length === 1 ? 'machine' : 'machines'}</small></div></div>
    <div class="pf"><div class="${v.late ? 'low' : ''}">${v.text}</div><div class="sub">Owner's share: ${splitText(S.pct, S.base)}</div>${S.owner || S.contact ? `<div class="sub">${esc([S.owner, S.contact].filter(Boolean).join(' · '))}</div>` : ''}
    ${need ? `<div>Needs ${plural(need, 'prize')}</div>` : ''}${down ? `<div class="low">${down} out of order</div>` : ''}
    <div class="mlist">${ms.map(([, m]) => `<span class="chip">${esc(m.name)}</span>`).join('') || '<span class="sub">No machines here yet.</span>'}</div></div>
    <div class="ft">${ms.length ? `<button class="b s" data-r="collect" ${id}>${draft ? 'Finish collecting' : 'Collect'}</button>` : ''}<button class="b ${ms.length ? 'g' : ''} s" data-r="addMachine" ${id}>Add machine</button>${past ? `<button class="b g s" data-r="past" ${id}>Past collections (${past})</button>` : ''}<button class="b g s" data-r="editStop" ${id}>Edit</button></div></article>`;
}
const goRoutes = v => { routeView = v; renderRoutes(); scrollTo(0, 0); };

const routeFields = (R = {}) => [
  { id: 'name', label: 'Route name', value: R.name || '', ph: 'e.g. North side' },
  ...(multiLoc() ? [{ id: 'base', label: 'Prizes for this route come from', options: locOpts(), value: R.locationId || defaultLoc() }] : []),
  { id: 'overdue', label: 'Mark a stop overdue after how many days? (optional)', type: 'number', value: R.name ? R.overdue ?? '' : 30, hint: 'Leave blank to never mark stops overdue.' }];
const stopFields = (S = {}) => [
  { id: 'name', label: 'Stop name', value: S.name || '', ph: "e.g. Joe's Pizza" },
  { id: 'address', label: 'Address (optional)', value: S.address || '' },
  { id: 'owner', label: "Owner or manager's name (optional)", value: S.owner || '' },
  { id: 'contact', label: 'Phone or email (optional)', value: S.contact || '' },
  { id: 'pct', label: "Owner's percentage (optional)", type: 'number', step: 'any', value: S.pct || '', hint: 'You can set a different split on any one machine by editing it.' },
  { id: 'base', label: 'Percentage of', options: BASES, value: S.base || 'gross', hint: v => v.base === 'net' ? 'Costs are the prizes that went out, plus any other costs you enter when collecting.' : '' }];

$('routes').addEventListener('click', e => {
  const b = e.target.closest('button[data-r]'); if (!b) return;
  const a = b.dataset.r, id = b.dataset.id, R = routes[id], S = stops[id];
  if (a === 'addRoute') form('Add route', routeFields(), 'Add route', async v => {
    if (!v.name) return 'Give the route a name.';
    routes[uid()] = { name: v.name, locationId: v.base || defaultLoc(), overdue: v.overdue === '' ? null : num(v.overdue), created: Date.now() };
    log(`Added route ${v.name}`); await commit();
  });
  if (a === 'editRoute') form(`Edit ${R.name}`, [...routeFields(R), stopList(id).length ? { html: '<div class="sub">A route can be deleted once it has no stops.</div>' }
    : { id: 'del', label: 'Delete this route?', options: [['no', 'Keep it'], ['yes', 'Delete it']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${R.name}?`, 'The route is removed. Past collections still count in monthly reports.', 'Delete route')) return;
      delete routes[id]; log(`Deleted route ${R.name}`); await commit(); return;
    }
    if (!v.name) return 'Give the route a name.';
    Object.assign(R, { name: v.name, locationId: v.base || R.locationId, overdue: v.overdue === '' ? null : num(v.overdue) });
    for (const m of Object.values(machines)) if (stops[m.stopId]?.routeId === id) m.locationId = R.locationId;
    await commit();
  });
  if (a === 'addStop') form(`Add stop to ${R.name}`, stopFields(), 'Add stop', async v => {
    if (!v.name) return 'Give the stop a name.';
    const bad = pctError(v.pct); if (bad) return bad;
    stops[uid()] = { routeId: id, name: v.name, address: v.address, owner: v.owner, contact: v.contact, pct: Number(v.pct) || 0, base: v.base, created: Date.now() };
    log(`Added stop ${v.name} to ${R.name}`); await commit();
  });
  if (a === 'editStop') form(`Edit ${S.name}`, [...stopFields(S), { id: 'route', label: 'Route', options: sorted(routes).map(([rid, x]) => [rid, x.name]), value: S.routeId },
    machinesAt(id).length ? { html: '<div class="sub">A stop can be deleted once its machines are moved or deleted.</div>' }
      : { id: 'del', label: 'Delete this stop?', options: [['no', 'Keep it'], ['yes', 'Delete it']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${S.name}?`, 'The stop is removed. Its past collections stay in reports.', 'Delete stop')) return;
      delete stops[id]; clearDraft(id); log(`Deleted stop ${S.name}`); await commit(); return;
    }
    if (!v.name) return 'Give the stop a name.';
    const bad = pctError(v.pct); if (bad) return bad;
    Object.assign(S, { name: v.name, address: v.address, owner: v.owner, contact: v.contact, pct: Number(v.pct) || 0, base: v.base, routeId: v.route });
    for (const [, m] of machinesAt(id)) m.locationId = routes[S.routeId].locationId;
    await commit();
  });
  if (a === 'addMachine') {
    const others = sorted(machines).filter(([, m]) => m.stopId !== id);
    if (!others.length) { addMachine('s:' + id); return; }
    form(`Add machines to ${S.name}`, [
      { id: 'how', label: 'Which machines?', options: [['new', 'A new machine'], ['move', 'Machines already in the app']], value: 'new' },
      { id: 'mids', type: 'checks', when: v => v.how === 'move', label: 'Move these here', items: others.map(([mid, m]) => [mid, `${m.name} · ${placeName(m)}`]), hint: 'Prizes inside move with them. Edit a machine after to set its counters.' }], 'Next', async v => {
      if (v.how === 'new') { setTimeout(() => addMachine('s:' + id)); return; }
      if (!v.mids.length) return 'Tick at least one machine.';
      for (const mid of v.mids) {
        const m = machines[mid]; log(`Moved ${m.name} from ${placeName(m)} to ${stopTitle(S)}`, m.locationId);
        setPlace(m, 's:' + id); m.out ||= m.type === 'video' ? 'tickets' : 'prizes'; if ((m.unit || 'cash') === 'cash') m.worth ??= 1;
      }
      await commit();
    });
  }
  if (a === 'collect') openCollect(id);
  if (a === 'past') goRoutes({ at: 'past', stop: id });
  if (a === 'back') goRoutes({ at: 'list' });
  if (a === 'routeReport') openRouteReport(id);
  if (a === 'receipt') showReceipt(collections.find(c => c.id === id));
  if (a === 'editCol') openCollect(routeView.stop, collections.find(c => c.id === id));
  if (a === 'delCol') deleteCollection(collections.find(c => c.id === id));
});

// ---------- past collections ----------
const whenText = c => dayText(c.day);
function renderPast(sid, S) {
  const list = stopCollections(sid);
  $('routes').innerHTML = `<div class="bar"><h2>${esc(S.name)}: past collections</h2><div class="btns"><button class="b g" data-r="back">Back to routes</button><button class="b" data-r="collect" data-id="${esc(sid)}">Collect</button></div></div>` + (list.length ? `<table class="stack"><thead><tr><th>Date</th><th class="n">Plays</th><th class="n">Prizes out</th><th class="n">Collected</th><th class="n">Owner's share</th><th class="n">You keep</th><th></th></tr></thead><tbody>${list.map(c => {
    const sum = k => c.entries.reduce((s, e) => s + (e[k] || 0), 0), id = `data-id="${esc(c.id)}"`, off = c.entries.filter(e => e.off);
    return `<tr><td><div class="name">${esc(whenText(c))}</div>${off.length ? `<div class="sub low">Money didn't match the counter: ${esc(off.map(e => e.name).join(', '))}</div>` : ''}${c.note ? `<div class="sub">${esc(c.note)}</div>` : ''}${(c.edits || []).map(x => `<div class="sub">Changed ${esc(new Date(x.t).toLocaleDateString([], { month: 'short', day: 'numeric' }))}: ${esc(x.note)} (was ${money(x.was)})</div>`).join('')}</td>
      <td class="n">${sum('plays')}</td><td class="n">${c.entries.reduce((s, e) => s + (e.outKind === 'tickets' ? 0 : e.gave || 0), 0)}</td><td class="n">${money(colTotal(c))}</td><td class="n">${money(c.ownerShare)}</td><td class="n">${money(colTotal(c) - c.ownerShare)}</td>
      <td><div class="btns"><button class="b s" data-r="receipt" ${id}>Receipt</button><button class="b g s" data-r="editCol" ${id}>Edit</button><button class="b g s" data-r="delCol" ${id}>Delete</button></div></td></tr>`;
  }).join('')}</tbody></table>` : '<div class="empty">No collections yet.</div>');
}
const deleteCollection = c => form(`Delete the ${whenText(c)} collection?`, [
  { html: `<div>${esc(c.stop)}, ${money(colTotal(c))} collected. Its plays, money and wins are removed, and its prizes go back to how they were.</div>` },
  { id: 'why', label: 'Why are you deleting it?', ph: 'e.g. Entered twice' }], 'Delete collection', async v => {
  if (!v.why) return 'Add a short note, so there is a record of why.';
  rewrite(c.t, new Set(c.entries.map(e => e.mid)), () => { collections = collections.filter(x => x !== c); });
  // Machines that were deleted since aren't touched by rewrite.
  plays = plays.filter(p => p.col !== c.id); wins = wins.filter(w => w.col !== c.id);
  log(`Deleted the ${whenText(c)} collection at ${c.stop} (${money(colTotal(c))}): ${v.why}`); await commit();
});

// ---------- collecting ----------
// What's typed is kept on this computer until it's saved, in case the app or laptop closes.
const draftKey = sid => 'collect:' + sid;
const hasDraft = sid => { try { return Boolean(localStorage.getItem(draftKey(sid))); } catch { return false; } };
const clearDraft = sid => { try { localStorage.removeItem(draftKey(sid)); } catch {} };
const payOf = m => ({ unit: m.unit || 'cash', per: m.per ?? null, worth: m.worth ?? ((m.unit || 'cash') === 'cash' ? 1 : null), price: m.price ?? null });
const blankEntry = (mid, m, S) => ({ mid, name: m.name, serial: m.serial || '', type: m.type, outKind: m.out || (m.type === 'video' ? 'tickets' : 'prizes'), pay: payOf(m),
  pct: m.split ? m.split.pct : Number(S.pct) || 0, base: m.split ? m.split.base : S.base || 'gross', in: null, out: null, modeIn: '', modeOut: '', startIn: 0, startOut: 0, cash: 0, card: 0, picks: null, restock: [], note: '' });

let col = null; // the collection screen: { sid, old (when editing), entries, lines: { mid: prize lines before this visit }, base: { products, machines } }
function openCollect(sid, old, keep) {
  const S = stops[sid], here = machinesAt(sid).map(([mid]) => mid);
  // Start from things as they were before this collection.
  const copy = { products: { ...products }, machines: {}, plays: [], wins: [] };
  const mids = [...new Set([...(old ? old.entries.map(e => e.mid) : []), ...here])].filter(mid => machines[mid]);
  for (const mid of mids) copy.machines[mid] = structuredClone(machines[mid]);
  if (old) for (const e of old.entries) undoEntry(copy, old, e);
  let saved = keep || null;
  if (!old && !keep) try { saved = JSON.parse(localStorage.getItem(draftKey(sid)) || 'null'); } catch {}
  col = { sid, old, base: copy, lines: {}, split: old ? { pct: old.pct, base: old.base } : { pct: Number(S.pct) || 0, base: S.base || 'gross' } };
  col.entries = mids.map(mid => {
    col.lines[mid] = prizeLines(copy.machines[mid]);
    const e = structuredClone(old?.entries.find(x => x.mid === mid)) || blankEntry(mid, machines[mid], S), d = saved?.entries?.[mid];
    return d ? { ...e, ...d } : e;
  });
  routeView = { at: 'collect', stop: sid };
  const top = saved || old || {}, touched = keep?.touched;
  drawCollect({ day: top.day || today(), costs: top.costs || '', costNote: top.costNote || '', note: top.note || '', why: top.why || '' }, Boolean(saved) && !keep);
  if (keep) { col.touched = touched; return; }
  show('routes'); scrollTo(0, 0);
}
const restockRow = (mid, r = {}) => {
  const m = machines[mid], last = r.pid || col.lines[mid][0]?.pid || '';
  return `<div class="rs"><select data-k="pid" aria-label="Prize">${sorted(products).map(([pid, p]) => `<option value="${esc(pid)}"${pid === last ? ' selected' : ''}>${esc(p.name)} (${num(col.base.products[pid]?.stock?.[m.locationId])} in storage)</option>`).join('')}</select>
    ${m.boxes?.length ? `<select data-k="box" aria-label="Box">${sortedBoxes(m).map(b => `<option value="${esc(b.id)}"${b.id === r.box ? ' selected' : ''}>Box ${esc(b.no)}</option>`).join('')}</select>` : ''}
    <input data-k="q" type="number" min="0" step="1" inputmode="numeric" aria-label="How many added" placeholder="0" value="${r.q || ''}"></div>`;
};
function drawCollect(top, restored) {
  const S = stops[col.sid], v = x => x == null || x === '' ? '' : esc(x);
  const mode = (e, side) => `<div class="mode hide" data-mode="${side}"><div class="low">Lower than last time.</div><select data-k="mode${side}" aria-label="Why is it lower?">${[['', 'Typing mistake? Fix the number above, or pick a reason'], ['new', 'The counter was replaced or started over'], ['roll', 'It went past its highest number']].map(([x, l]) => `<option value="${x}"${x === e['mode' + side] ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <label class="hide" data-start>It started over from <input data-k="start${side}" type="number" min="0" step="1" value="${v(e['start' + side])}"></label></div>`;
  $('routes').innerHTML = `<div class="bar"><h2>${col.old ? `Edit collection: ${esc(S.name)}` : `Collect: ${esc(S.name)}`}</h2><div class="btns"><button class="b g" type="button" id="colBack">Back to routes</button></div></div>
  ${restored ? '<div class="ok">Your unsaved entries are back. <button class="b g s" type="button" id="colFresh">Start over</button></div>' : ''}
  <form id="colForm" autocomplete="off"><div class="cday"><label>Date <input id="colDay" type="date" max="${today()}" value="${esc(top.day)}"></label></div>
  ${col.entries.map(e => {
    const m = machines[e.mid], lines = col.lines[e.mid], prizes = e.outKind !== 'none', word = e.outKind === 'tickets' ? 'Ticket counter' : e.outKind === 'hand' ? 'Prizes out since last visit' : 'Prize counter';
    return `<fieldset class="cm" data-mid="${esc(e.mid)}"><legend>${esc(e.name)}</legend><div class="sub">${esc([typeName(e.type) + priceText(m), m.serial && `Serial # ${m.serial}`, m.location].filter(Boolean).join(' · '))}</div>
      <div class="cin">
        <div><label>${e.pay.unit === 'cash' ? 'Coin counter' : e.pay.unit === 'tokens' ? 'Token counter' : 'Credit counter'}<input data-k="in" type="number" min="0" step="1" inputmode="numeric" value="${v(e.in)}"></label><div class="sub" data-last="in"></div>${mode(e, 'In')}</div>
        ${prizes ? `<div><label>${word}<input data-k="out" type="number" min="0" step="1" inputmode="numeric" value="${v(e.out)}"></label><div class="sub" data-last="out"></div>${mode(e, 'Out')}</div>` : ''}
        <div><label>Cash collected<input data-k="cash" type="number" min="0" step="0.01" inputmode="decimal" value="${e.cash || ''}" placeholder="0.00"></label></div>
        <div><label>Card income<input data-k="card" type="number" min="0" step="0.01" inputmode="decimal" value="${e.card || ''}" placeholder="0.00"></label></div>
      </div>
      ${lines.length > 1 && e.outKind !== 'tickets' ? `<div class="pk hide"><div class="lb">Which prizes went out?</div>${lines.map((l, i) => { const p = e.picks?.find(x => x.pid === l.pid && (x.box || null) === l.box); return `<label class="pkr">${esc((l.no ? `Box ${l.no}: ` : '') + products[l.pid].name)} <span class="sub">(${l.q} inside)</span><input data-pick="${i}" type="number" min="0" max="${l.q}" step="1" value="${e.picks ? p?.q || 0 : ''}"></label>`; }).join('')}</div>` : ''}
      ${hasPrizes(m) ? (Object.keys(products).length ? `<div class="rss"><div class="lb">Prizes added</div>${(e.restock.length ? e.restock : [{}]).map(r => restockRow(e.mid, r)).join('')}<button class="b g s" type="button" data-more>Another prize</button></div>` : '<div class="sub">Add products under Stock to record the prizes you put in.</div>') : ''}
      <label class="nt">Note<input data-k="note" type="text" value="${v(e.note)}" placeholder="Optional"></label>
      <div class="res" aria-live="polite"></div></fieldset>`;
  }).join('')}
  <fieldset class="cm"><legend>Whole stop</legend><div class="cin"><div><label>Other costs<input id="colCosts" type="number" min="0" step="0.01" inputmode="decimal" value="${top.costs || ''}" placeholder="0.00"></label><div class="sub">${col.split.base === 'net' ? "Come off before the owner's share." : "Come off your side only, because the owner's share is of total income."}</div></div>
    <div><label>What for?<input id="colCostNote" type="text" value="${v(top.costNote)}" placeholder="Optional"></label></div><div><label>Note<input id="colNote" type="text" value="${v(top.note)}" placeholder="Optional"></label></div></div>
    ${col.old ? `<label class="nt">What did you change?<input id="colWhy" type="text" value="${v(top.why)}" placeholder="e.g. Typed the wrong cash amount"></label>` : ''}
    <div class="sum" id="colSum"></div><div class="err" id="colErr" role="alert"></div>
    <div class="act"><button class="b" id="colSave">${col.old ? 'Save changes' : 'Save collection'}</button></div></fieldset></form>`;
  const f = $('colForm');
  f.addEventListener('input', e => { readCollect(); figure(); keepDraft(); });
  f.addEventListener('click', e => {
    const b = e.target.closest('[data-more]'); if (!b) return;
    b.insertAdjacentHTML('beforebegin', restockRow(b.closest('.cm').dataset.mid)); b.previousElementSibling.querySelector('select').focus();
  });
  f.addEventListener('submit', e => { e.preventDefault(); saveCollect(); });
  // Enter moves on to the next box, like a spreadsheet, so it can't save half a collection by accident.
  f.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    const all = [...f.querySelectorAll('input,select,#colSave')].filter(x => x.offsetParent); all[all.indexOf(e.target) + 1]?.focus();
  });
  $('colBack').addEventListener('click', async () => {
    if (col.old && col.touched && !await areYouSure('Leave without saving?', 'Your changes to this collection will be lost.', 'Leave')) return;
    const { sid, old } = col; col = null; goRoutes(old ? { at: 'past', stop: sid } : { at: 'list' });
  });
  $('colFresh')?.addEventListener('click', () => { clearDraft(col.sid); openCollect(col.sid); });
  readCollect(); figure(); col.touched = false;
}
const TYPED = ['in', 'out', 'modeIn', 'modeOut', 'startIn', 'startOut', 'cash', 'card', 'picks', 'restock', 'note'];
const typedSoFar = () => ({ day: $('colDay').value, costs: $('colCosts').value, costNote: $('colCostNote').value, note: $('colNote').value, why: $('colWhy')?.value, touched: col.touched,
  entries: Object.fromEntries(col.entries.map(e => [e.mid, Object.fromEntries(TYPED.map(k => [k, e[k]]))])) });
function keepDraft() {
  col.touched = true; if (col.old) return;
  try { localStorage.setItem(draftKey(col.sid), JSON.stringify(typedSoFar())); } catch {}
}
// Reads the screen into col.entries.
function readCollect() {
  for (const e of col.entries) {
    const box = $('colForm').querySelector(`[data-mid="${CSS.escape(e.mid)}"]`), val = k => box.querySelector(`[data-k="${k}"]`)?.value ?? '';
    Object.assign(e, { in: reading(val('in')), out: reading(val('out')), modeIn: val('modeIn'), modeOut: val('modeOut'), startIn: num(val('startIn')), startOut: num(val('startOut')),
      cash: cents(Math.max(0, val('cash'))), card: cents(Math.max(0, val('card'))), note: val('note').trim() });
    const picks = [...box.querySelectorAll('[data-pick]')];
    e.picks = picks.some(x => x.value !== '') ? picks.map(x => ({ box: col.lines[e.mid][x.dataset.pick].box, pid: col.lines[e.mid][x.dataset.pick].pid, q: num(x.value) })) : null;
    e.restock = [...box.querySelectorAll('.rs')].map(x => ({ pid: x.querySelector('[data-k="pid"]').value, box: x.querySelector('[data-k="box"]')?.value || null, q: num(x.querySelector('[data-k="q"]').value) })).filter(x => x.q);
  }
}
const filled = e => e.in != null || e.out != null || e.cash > 0 || e.card > 0 || e.restock.length > 0;
// The day picked, as a time that no other collection has. An edit keeps its time unless the day changed.
function collectTime() {
  if (col.old && $('colDay').value === col.old.day) return col.old.t;
  let t = dayTime($('colDay').value || today());
  while (collections.some(c => c.t === t && c !== col.old)) t++;
  return t;
}
const draftCollection = () => ({ id: col.old?.id || 'draft', t: collectTime(), ...col.split, costs: cents(Math.max(0, $('colCosts').value)), entries: structuredClone(col.entries.filter(filled)) });
const isLower = (now, prev, mode) => now != null && prev != null && now < prev && !mode;

// Works everything out on copies and shows it, on every keystroke.
function figure() {
  const w = { products: { ...col.base.products }, machines: structuredClone(col.base.machines), plays: [], wins: [] }, c = draftCollection();
  for (const e of c.entries) applyEntry(w, c, e, col.old);
  finishCollection(w, c); col.now = c;
  for (const e0 of col.entries) {
    const box = $('colForm').querySelector(`[data-mid="${CSS.escape(e0.mid)}"]`), e = c.entries.find(x => x.mid === e0.mid), m = machines[e0.mid];
    for (const [key, side] of [['in', 'In'], ['out', 'Out']]) {
      const at = box.querySelector(`[data-last="${key}"]`); if (!at) continue;
      const prev = lastReading(e0.mid, key, c.t, col.old);
      at.textContent = key === 'out' && e0.outKind === 'hand' ? '' : prev == null ? 'First reading' : `Last time: ${prev}`;
      const lower = !(key === 'out' && e0.outKind === 'hand') && e0[key] != null && prev != null && e0[key] < prev, md = box.querySelector(`[data-mode="${side}"]`);
      md.classList.toggle('hide', !lower && !e0['mode' + side]); md.querySelector('[data-start]').classList.toggle('hide', e0['mode' + side] !== 'new');
    }
    const lines = [], warn = [], res = box.querySelector('.res');
    if (e) {
      const bits = [`${e.guess ? 'About ' : ''}${plural(e.plays, 'play')}${e.guess ? ' (from the money, until there are two readings)' : ''}`];
      if (e.outKind !== 'none') bits.push(e.outKind === 'tickets' ? `${plural(e.gave, 'ticket')} out` : `${plural(e.gave, 'prize')} out`);
      if (e.expected != null) bits.push(`counter says ${money(e.expected)}`);
      bits.push(`collected ${money(e.cash + e.card)}`);
      lines.push(bits.join(' · '));
      if (e.pct) lines.push(`Owner's share: ${signed(e.owner)} (${splitText(e.pct, e.base)})`);
      if (e.off) warn.push(`The money is ${money(Math.abs(e.off))} ${e.off < 0 ? 'less' : 'more'} than the counter says. Check the reading and the count, or add a note about why.`);
      const picked = e.picks?.reduce((s, x) => s + x.q, 0);
      if (e.outKind !== 'tickets' && e.picks && picked > e.gave) warn.push(`You picked ${picked} prizes, but the counter says ${e.gave} went out. Only ${e.gave} will be counted.`);
      else if (e.unknown && col.lines[e.mid].length) warn.push(col.lines[e.mid].some(l => l.box) && !e.picks ? `Pick which boxes the ${plural(e.gave, 'prize')} came from.` : `${plural(e.unknown, 'prize')} went out that the app didn't have inside this machine.`);
      if (e.noCost && e.base === 'net' && e.pct) warn.push("Some prizes that went out have no cost, so the owner's share may be too high.");
      for (const r of e.restock) if (r.took < r.q) warn.push(`Storage only shows ${r.took} ${products[r.pid].name}. All ${r.q} will be added to the machine, and storage will go to 0.`);
    }
    const full = m.full != null && hasPrizes(m), now = e ? e.inside : sumQty(inside(col.base.machines[e0.mid]));
    if (hasPrizes(m) && (full || now)) lines.push(`${now} inside${full ? (now < m.full ? `, add ${m.full - now} to fill it` : ', full') : ''}`);
    res.innerHTML = lines.map(l => `<div>${esc(l)}</div>`).join('') + warn.map(l => `<div class="wn">${esc(l)}</div>`).join('');
    const pk = box.querySelector('.pk');
    if (pk) {
      pk.classList.toggle('hide', !(e?.gave > 0));
      const auto = autoPicks(col.base.machines[e0.mid], e?.gave || 0);
      for (const x of pk.querySelectorAll('[data-pick]')) { const l = col.lines[e0.mid][x.dataset.pick]; x.placeholder = e0.picks ? 0 : auto.find(p => p.pid === l.pid && p.box === l.box)?.q || 0; }
    }
  }
  const total = colTotal(c), cost = c.entries.reduce((s, e) => s + e.cost, 0);
  $('colSum').innerHTML = [['Collected', money(total)], ["Owner's share", money(c.ownerShare)], ['You keep', money(total - c.ownerShare)], ...(cost || c.costs ? [['After costs', signed(total - c.ownerShare - cost - c.costs)]] : [])].map(([l, n]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
}

async function saveCollect() {
  readCollect(); figure();
  const c = col.now, fail = (msg, mid) => { $('colErr').textContent = msg; if (mid) $('colForm').querySelector(`[data-mid="${CSS.escape(mid)}"]`).scrollIntoView({ block: 'center' }); };
  $('colErr').textContent = '';
  if (!$('colDay').value || $('colDay').value > today()) return fail('Pick a date that is today or earlier.');
  if (!c.entries.length) return fail('Fill in at least one machine.');
  for (const e of c.entries) {
    if (isLower(e.in, e.prevIn, e.modeIn) || (e.outKind !== 'hand' && isLower(e.out, e.prevOut, e.modeOut))) return fail(`${e.name}: a counter is lower than last time. Fix it, or pick why.`, e.mid);
    // Work out what each small box would hold after this visit.
    const m = structuredClone(col.base.machines[e.mid]);
    for (const x of e.taken) addTo(holderIn(m, x.box), x.pid, -x.q);
    for (const r of e.restock) { const h = holderIn(m, r.box); addTo(h, r.pid, r.q); if (h.size === 'small' && sumQty(h.items) > 1) return fail(`${e.name}: box ${h.no} is small, so it holds one prize.`, e.mid); }
  }
  const { old, sid } = col, S = stops[sid], why = old ? $('colWhy').value.trim() : '';
  if (old && !why) { $('colWhy').focus(); return fail('Add a short note about what you changed.'); }
  const next = { ...(old || { id: uid(), stopId: sid, routeId: S.routeId, stop: S.name, route: routes[S.routeId].name, owner: S.owner || '', edits: [] }), ...col.split,
    t: c.t, day: $('colDay').value, costs: c.costs, costNote: $('colCostNote').value.trim(), note: $('colNote').value.trim(),
    // Machines deleted since then keep the entry they had.
    entries: [...c.entries, ...(old ? old.entries.filter(e => !machines[e.mid]) : [])] };
  if (old) next.edits = [...(old.edits || []), { t: Date.now(), note: why, was: colTotal(old) }];
  const mids = new Set([...next.entries, ...(old?.entries || [])].map(e => e.mid));
  rewrite(Math.min(c.t, old?.t ?? c.t), mids, () => { collections = [...collections.filter(x => x !== old), next]; });
  log(old ? `Changed the ${whenText(next)} collection at ${next.stop} from ${money(colTotal(old))} to ${money(colTotal(next))}: ${why}`
    : `Collected ${next.stop}: ${money(colTotal(next))}, ${plural(next.entries.reduce((s, e) => s + e.plays, 0), 'play')}`, routes[S.routeId].locationId);
  if (!old) clearDraft(sid);
  col = null; routeView = { at: 'past', stop: sid };
  await commit(); scrollTo(0, 0);
}

// ---------- receipt ----------
function showReceipt(c) {
  const sum = k => c.entries.reduce((s, e) => s + (e[k] || 0), 0), total = colTotal(c), net = c.entries.some(e => e.base === 'net' && e.pct) || (c.base === 'net' && c.pct > 0);
  const own = c.entries.some(e => e.pct !== c.pct || e.base !== c.base), tickets = c.entries.some(e => e.outKind === 'tickets' && e.gave);
  showPaper(`Receipt ${c.stop} ${c.day}`, `<h2>Collection receipt</h2><div class="two"><div><b>${esc(c.stop)}</b>${stops[c.stopId]?.address ? `<br>${esc(stops[c.stopId].address)}` : ''}</div><div>${esc(whenText(c))}</div></div>
    <table><thead><tr><th>Machine</th><th class="n">Plays</th><th class="n">Prizes out</th>${tickets ? '<th class="n">Tickets out</th>' : ''}<th class="n">Cash</th><th class="n">Card</th><th class="n">Total</th>${own ? '<th class="n">Owner\'s split</th>' : ''}<th class="n">Owner's share</th></tr></thead><tbody>${c.entries.map(e => `<tr><td>${esc(e.name)}</td><td class="n">${e.plays}</td><td class="n">${e.outKind === 'tickets' ? '–' : e.gave}</td>${tickets ? `<td class="n">${e.outKind === 'tickets' ? e.gave : '–'}</td>` : ''}<td class="n">${money(e.cash)}</td><td class="n">${money(e.card)}</td><td class="n">${money(e.cash + e.card)}</td>${own ? `<td class="n">${Number(e.pct)}%${e.base === 'net' ? ' after costs' : ''}</td>` : ''}<td class="n">${signed(e.owner)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th>Total</th><th class="n">${sum('plays')}</th><th class="n">${c.entries.reduce((s, e) => s + (e.outKind === 'tickets' ? 0 : e.gave), 0)}</th>${tickets ? `<th class="n">${c.entries.reduce((s, e) => s + (e.outKind === 'tickets' ? e.gave : 0), 0)}</th>` : ''}<th class="n">${money(sum('cash'))}</th><th class="n">${money(sum('card'))}</th><th class="n">${money(total)}</th>${own ? '<th></th>' : ''}<th class="n">${signed(sum('owner'))}</th></tr></tfoot></table>
    <table class="tots"><tbody><tr><td>Total collected</td><td class="n">${money(total)}</td></tr>${net ? `<tr><td>Cost of prizes that went out</td><td class="n">${money(c.entries.reduce((s, e) => s + (e.base === 'net' && e.pct ? e.cost : 0), 0))}</td></tr>` : ''}${c.base === 'net' && c.pct && c.costs ? `<tr><td>Other costs${c.costNote ? `: ${esc(c.costNote)}` : ''}</td><td class="n">${money(c.costs)}</td></tr>` : ''}
      <tr class="big"><td>Owner's share${own ? '' : ` (${splitText(c.pct, c.base)})`}</td><td class="n">${money(c.ownerShare)}</td></tr><tr><td>${esc(settings.business || 'Operator')} keeps</td><td class="n">${money(total - c.ownerShare)}</td></tr></tbody></table>
    ${c.note ? `<p>${esc(c.note)}</p>` : ''}
    <div class="sign"><div>${esc(c.owner || 'Location owner')}, signature and date</div><div>${esc(settings.business || 'Collected by')}, signature and date</div></div>`);
}
