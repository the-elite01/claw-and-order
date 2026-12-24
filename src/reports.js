// Reports tab: monthly report, route report and restock list. Each opens as a page to print, save as a PDF or save as a spreadsheet.
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const thisMonth = () => today().slice(0, 7);
const monthText = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' }); };
const monthRange = ym => { const [y, m] = ym.split('-').map(Number); return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()]; };
const weekStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7); };

function periodOpts(kind) {
  const out = [], from = plays.concat(wins, collections).reduce((t, x) => Math.min(t, x.t), Date.now()), now = new Date();
  for (let i = 0; i < 260; i++) {
    const a = kind === 'week' ? new Date(weekStart(now).getFullYear(), weekStart(now).getMonth(), weekStart(now).getDate() - 7 * i) : new Date(now.getFullYear(), now.getMonth() - i, 1);
    const b = kind === 'week' ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7) : new Date(a.getFullYear(), a.getMonth() + 1, 1);
    if (i && b.getTime() <= from) break;
    out.push([ymd(a), kind === 'week' ? `${dayText(ymd(a))} to ${dayText(ymd(new Date(b - 43200000)))}` : monthText(ymd(a).slice(0, 7))]);
  }
  return out;
}
const optHtml = (opts, value) => opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('');
const pickedOr = (id, opts, d) => { const v = $(id)?.value; return opts.some(([x]) => x === v) ? v : d; };
// What a report covers: everything, one location's own machines, or one route.
const scopeOpts = () => [['all', 'Everything'], ...(multiLoc() || Object.keys(routes).length ? locOpts() : []), ...sorted(routes).map(([id, R]) => ['r:' + id, `Route: ${R.name}`])];
const inScope = (m, scope) => scope === 'all' || (scope.startsWith('r:') ? stops[m.stopId]?.routeId === scope.slice(2) : m.locationId === scope && !m.stopId);

function renderReports() {
  if (importing) { renderImport(); return; }
  const months = periodOpts('month'), scopes = scopeOpts(), kind = $('rrKind')?.value || 'month', periods = periodOpts(kind), rts = sorted(routes).map(([id, R]) => [id, R.name]);
  const html = `<div class="bar"><h2>Reports</h2></div><div class="grid rep">
    <section class="mc"><div class="hd"><h3>Monthly report</h3></div><div class="pf"><p class="sub">Plays, money, wins, costs and profit for each machine.</p>
      <label>Month<select id="mrMonth">${optHtml(months, pickedOr('mrMonth', months, months[0][0]))}</select></label>${scopes.length > 1 ? `<label>Machines<select id="mrScope">${optHtml(scopes, pickedOr('mrScope', scopes, 'all'))}</select></label>` : ''}</div>
      <div class="ft"><button class="b s" data-rep="month">View report</button><button class="b g s" data-rep="monthSheet">Save as spreadsheet</button></div></section>
    ${rts.length ? `<section class="mc"><div class="hd"><h3>Route report</h3></div><div class="pf"><p class="sub">Collections at each stop, with earnings and the split.</p>
      <label>Route<select id="rrRoute">${optHtml(rts, pickedOr('rrRoute', rts, rts[0][0]))}</select></label><label>Weekly or monthly<select id="rrKind">${optHtml([['month', 'Monthly'], ['week', 'Weekly']], kind)}</select></label><label>Period<select id="rrPeriod">${optHtml(periods, pickedOr('rrPeriod', periods, periods[0][0]))}</select></label></div>
      <div class="ft"><button class="b s" data-rep="route">View report</button><button class="b g s" data-rep="routeSheet">Save as spreadsheet</button></div></section>` : ''}
    <section class="mc"><div class="hd"><h3>Restock list</h3></div><div class="pf"><p class="sub">What's running low, and which machines and locker boxes need filling.</p>${scopes.length > 1 ? `<label>Machines<select id="rlScope">${optHtml(scopes, pickedOr('rlScope', scopes, 'all'))}</select></label>` : ''}</div>
      <div class="ft"><button class="b s" data-rep="restock">View list</button></div></section>
    <section class="mc"><div class="hd"><h3>Upload a spreadsheet</h3></div><div class="pf"><p class="sub">Bring in plays and money from an Excel or CSV file. You see a preview before anything is saved.</p></div>
      <div class="ft"><button class="b s" data-rep="upload">Choose a file</button><button class="b g s" data-rep="template">Get a blank template</button>${imports.length ? `<button class="b g s" data-rep="uploads">Past uploads (${imports.length})</button>` : ''}</div></section></div>`;
  $('reports').innerHTML = html;
}
$('reports').addEventListener('change', e => { if (e.target.id === 'rrKind') renderReports(); });
function openRouteReport(rid) { importing = null; renderReports(); $('rrRoute').value = rid; show('reports'); routeReport(); }

// ---------- monthly ----------
// Counts everything in the month, including from before a machine was reset and machines deleted since.
function monthRows(ym, scope) {
  const [a, b] = monthRange(ym), rows = {}, within = x => x.t >= a && x.t < b;
  const row = mid => {
    if (rows[mid]) return rows[mid];
    const m = machines[mid], old = removed[mid];
    if (m ? !inScope(m, scope) : scope !== 'all') return null;
    return rows[mid] = { name: m ? m.name : `${old?.name || 'Deleted machine'} (deleted)`, type: typeName((m || old)?.type), place: m ? placeName(m) : old?.place || '', serial: (m || old)?.serial || '', ...emptyTotals() };
  };
  for (const mid of Object.keys(machines)) row(mid);
  for (const p of plays) if (within(p)) { const r = row(p.mid); if (r) { r.plays += num(p.plays); r.money += Number(p.amount) || 0; r.owner += Number(p.owner) || 0; } }
  for (const w of wins) if (within(w)) { const r = row(w.mid); if (r) { r.wins += num(w.q); if (w.c == null) r.noCost.add(w.pid); else r.cost += num(w.q) * Number(w.c); } }
  for (const u of partUses) if (within(u)) { const r = row(u.mid); if (r) { if (u.c == null) r.noPart.add(u.name); else r.parts += num(u.q) * Number(u.c); } }
  const list = Object.values(rows).sort((x, y) => byText(x.place, y.place) || byText(x.name, y.name));
  // Costs entered for a whole stop, and what they took off the owner's share.
  const cols = collections.filter(c => within(c) && (scope === 'all' || (scope.startsWith('r:') ? c.routeId === scope.slice(2) : false)));
  const other = cents(cols.reduce((s, c) => s + c.costs, 0)), less = cents(cols.reduce((s, c) => s + c.ownerShare - c.entries.reduce((x, e) => x + (plays.find(p => p.col === c.id && p.mid === e.mid)?.owner || 0), 0), 0));
  const sum = k => list.reduce((s, r) => s + r[k], 0), missing = list.some(costsMissing);
  const total = { plays: sum('plays'), money: sum('money'), wins: sum('wins'), cost: sum('cost'), parts: sum('parts'), owner: sum('owner') + less, other };
  total.profit = missing ? null : total.money - total.owner - total.cost - other - (settings.partCosts ? total.parts : 0);
  return { list, total, other, less, missing };
}
const monthTitle = (ym, scope) => `Monthly report, ${monthText(ym)}${scope === 'all' ? '' : `, ${scopeOpts().find(([v]) => v === scope)?.[1] || ''}`}`;
const partHead = () => settings.partCosts ? 'Part costs' : 'Part costs (not in profit)';
function monthReport(ym, scope) {
  const { list, total, other, less, missing } = monthRows(ym, scope), hasOwner = list.some(r => r.owner) || less, hasParts = list.some(r => r.parts || r.noPart.size);
  const cells = r => `<td class="n">${r.plays}</td><td class="n">${money(r.money)}</td><td class="n">${r.wins}</td><td class="n">${money(r.cost)}</td>${hasOwner ? `<td class="n">${money(r.owner)}</td>` : ''}${hasParts ? `<td class="n">${money(r.parts)}</td>` : ''}`;
  showPaper(monthTitle(ym, scope), `<h2>${esc(monthTitle(ym, scope))}</h2><table><thead><tr><th>Machine</th><th>Where</th><th class="n">Plays</th><th class="n">Money made</th><th class="n">Wins</th><th class="n">Prize cost</th>${hasOwner ? "<th class=\"n\">Owner's share</th>" : ''}${hasParts ? `<th class="n">${partHead()}</th>` : ''}<th class="n">Profit</th></tr></thead>
    <tbody>${list.map(r => `<tr><td>${esc(r.name)}<div class="sub">${esc(r.type)}${r.serial ? ` · ${esc(r.serial)}` : ''}</div></td><td>${esc(r.place)}</td>${cells(r)}<td class="n">${costsMissing(r) ? '–' : signed(profitOf(r))}</td></tr>`).join('')}
    ${other || less ? `<tr><td colspan="2">Other costs at stops</td><td></td><td></td><td></td><td class="n">${money(other)}</td>${hasOwner ? `<td class="n">${signed(less)}</td>` : ''}${hasParts ? '<td></td>' : ''}<td class="n">${signed(-other - less)}</td></tr>` : ''}</tbody>
    <tfoot><tr><th colspan="2">Total</th><th class="n">${total.plays}</th><th class="n">${money(total.money)}</th><th class="n">${total.wins}</th><th class="n">${money(total.cost + other)}</th>${hasOwner ? `<th class="n">${money(total.owner)}</th>` : ''}${hasParts ? `<th class="n">${money(total.parts)}</th>` : ''}<th class="n">${total.profit == null ? '–' : signed(total.profit)}</th></tr></tfoot></table>
    ${missing ? `<p class="sub">A dash means profit can't be worked out, because the cost is missing for: ${esc([...new Set(list.flatMap(missingCosts))].sort(byText).join(', '))}.</p>` : ''}`, () => saveMonth(ym, scope));
}
function saveMonth(ym = thisMonth(), scope = 'all') {
  const { list, total, other, less } = monthRows(ym, scope), $$ = v => ({ v: v == null ? null : cents(v), money: true }), B = v => ({ v, bold: true }), T = v => ({ v: v == null ? null : cents(v), money: true, bold: true });
  return saveSheet(monthTitle(ym, scope), [{ name: monthText(ym), widths: [26, 16, 30, 16, 10, 14, 10, 14, 14, 16, 14, 14, 44], rows: [
    [B(settings.business || 'Claw & Order')], [B(monthTitle(ym, scope))], [],
    ['Machine', 'Type', 'Where', 'Serial number', 'Plays', 'Money made', 'Wins', 'Prize cost', "Owner's share", partHead(), 'Other costs', 'Profit', 'Missing costs'].map(B),
    ...list.map(r => [r.name, r.type, r.place, r.serial, r.plays, $$(r.money), r.wins, $$(r.cost), $$(r.owner), $$(r.parts), '', $$(costsMissing(r) ? null : profitOf(r)), missingCosts(r).join(', ')]),
    ...(other || less ? [['Other costs at stops', '', '', '', '', '', '', '', $$(less), '', $$(other), $$(-other - less)]] : []),
    [B('Total'), '', '', '', B(total.plays), T(total.money), B(total.wins), T(total.cost), T(total.owner), T(total.parts), T(total.other), T(total.profit)]] }]);
}

// ---------- route ----------
function routeData() {
  const rid = $('rrRoute').value, kind = $('rrKind').value, from = $('rrPeriod').value, [y, m, d] = from.split('-').map(Number);
  const a = new Date(y, m - 1, d).getTime(), b = (kind === 'week' ? new Date(y, m - 1, d + 7) : new Date(y, m, 1)).getTime();
  const cols = collections.filter(c => c.routeId === rid && c.t >= a && c.t < b).sort((x, z) => x.t - z.t), byStop = {};
  const zero = () => ({ visits: 0, plays: 0, prizes: 0, tickets: 0, cash: 0, card: 0, cost: 0, owner: 0, costs: 0, off: 0 });
  const add = (o, e) => { o.plays += e.plays; if (e.outKind === 'tickets') o.tickets += e.gave; else o.prizes += e.gave; o.cash += e.cash; o.card += e.card; o.cost += e.cost; };
  const total = zero();
  for (const c of cols) {
    const S = byStop[c.stopId] ||= { name: stops[c.stopId]?.name || c.stop, ...zero(), machines: {} };
    S.visits++; S.owner += c.ownerShare; S.costs += c.costs; total.visits++; total.owner += c.ownerShare; total.costs += c.costs;
    for (const e of c.entries) {
      const M = S.machines[e.mid] ||= { name: machines[e.mid]?.name || e.name, ...zero() };
      M.visits++; M.owner += e.owner; if (e.off) M.off++; for (const o of [M, S, total]) add(o, e);
    }
  }
  const list = Object.values(byStop).sort((x, z) => byText(x.name, z.name)).map(S => ({ ...S, machines: Object.values(S.machines).sort((x, z) => byText(x.name, z.name)) }));
  const label = $('rrPeriod').selectedOptions[0].textContent, missed = stopList(rid).filter(([id]) => !byStop[id]).map(([, S]) => S.name);
  return { list, total, missed, title: `${routes[rid].name}, ${kind === 'week' ? 'week of ' : ''}${label}`, tickets: total.tickets > 0 };
}
function routeReport() {
  const { list, total, missed, title, tickets } = routeData(), all = o => o.cash + o.card;
  const cells = (o, tag = 'td') => `<${tag} class="n">${o.visits}</${tag}><${tag} class="n">${o.plays}</${tag}><${tag} class="n">${o.prizes}</${tag}>${tickets ? `<${tag} class="n">${o.tickets}</${tag}>` : ''}<${tag} class="n">${money(o.cash)}</${tag}><${tag} class="n">${money(o.card)}</${tag}><${tag} class="n">${money(all(o))}</${tag}><${tag} class="n">${signed(o.owner)}</${tag}><${tag} class="n">${signed(all(o) - o.owner)}</${tag}>`;
  showPaper(`Route report ${title}`, `<h2>Route report: ${esc(title)}</h2>${list.length ? `<table><thead><tr><th>Stop and machine</th><th class="n">Visits</th><th class="n">Plays</th><th class="n">Prizes out</th>${tickets ? '<th class="n">Tickets out</th>' : ''}<th class="n">Cash</th><th class="n">Card</th><th class="n">Total</th><th class="n">Owner's share</th><th class="n">You keep</th></tr></thead>
    <tbody>${list.map(S => `<tr class="grpr"><th>${esc(S.name)}</th>${cells(S, 'th')}</tr>${S.machines.map(M => `<tr><td class="in">${esc(M.name)}${M.off ? `<div class="sub low">Money didn't match the counter on ${plural(M.off, 'visit')}</div>` : ''}</td>${cells(M)}</tr>`).join('')}`).join('')}</tbody>
    <tfoot><tr><th>Whole route</th>${cells(total, 'th')}</tr></tfoot></table>
    <table class="tots"><tbody><tr><td>You keep</td><td class="n">${money(all(total) - total.owner)}</td></tr><tr><td>Cost of prizes that went out</td><td class="n">${money(total.cost)}</td></tr><tr><td>Other costs</td><td class="n">${money(total.costs)}</td></tr><tr class="big"><td>After costs</td><td class="n">${signed(all(total) - total.owner - total.cost - total.costs)}</td></tr></tbody></table>` : '<p>No collections in this period.</p>'}
    ${missed.length ? `<p class="sub">Not collected in this period: ${esc(missed.join(', '))}.</p>` : ''}`, list.length ? saveRoute : null);
}
function saveRoute() {
  const { list, total, title } = routeData(), $$ = v => ({ v: cents(v), money: true }), B = v => ({ v, bold: true }), T = v => ({ v: cents(v), money: true, bold: true });
  const line = (stop, name, o, N = v => v, M = $$) => [N(stop), N(name), N(o.visits), N(o.plays), N(o.prizes), N(o.tickets), M(o.cash), M(o.card), M(o.cash + o.card), M(o.owner), M(o.cash + o.card - o.owner), M(o.cost), M(o.costs)];
  return saveSheet(`Route report ${title}`, [{ name: 'Route report', widths: [26, 26, 9, 10, 11, 11, 13, 13, 13, 14, 13, 13, 13], rows: [
    [B(settings.business || 'Claw & Order')], [B(`Route report: ${title}`)], [], ['Stop', 'Machine', 'Visits', 'Plays', 'Prizes out', 'Tickets out', 'Cash', 'Card', 'Total', "Owner's share", 'You keep', 'Prize cost', 'Other costs'].map(B),
    ...list.flatMap(S => [...S.machines.map(M => line(S.name, M.name, M)), line(S.name, 'Whole stop', S, B, T)]), line('Whole route', '', total, B, T)] }]);
}

// ---------- restock ----------
function restockList(scope) {
  const loc = scope === 'all' ? 'all' : scope.startsWith('r:') ? routes[scope.slice(2)].locationId : scope;
  const low = sorted(products).filter(([, p]) => isLow(p, loc)), lowParts = sorted(parts).filter(([, p]) => partLow(p));
  const fill = sorted(machines).filter(([, m]) => hasPrizes(m) && inScope(m, scope)).map(([, m]) => {
    const empty = sortedBoxes(m).filter(b => !sumQty(b.items)), has = sumQty(inside(m)), n = needs(m);
    return { m, place: placeName(m), empty, has, n, show: n > 0 || empty.length > 0 || (!has && m.full == null) };
  }).filter(x => x.show).sort((a, b) => byText(a.place, b.place));
  const box = '<td class="tick"><span></span></td>';
  showPaper(`Restock list ${today()}`, `<h2>Restock list</h2><p class="sub">${esc(dayText(today()))}${scope === 'all' ? '' : ` · ${esc(scopeOpts().find(([v]) => v === scope)[1])}`}</p>
    <h3>Low in storage</h3>${low.length ? `<table><thead><tr><th></th><th>Product</th><th class="n">In storage</th><th class="n">Warn at</th></tr></thead><tbody>${low.map(([, p]) => `<tr>${box}<td>${esc(p.name)}</td><td class="n">${storageAt(p, loc)}</td><td class="n">${num(p.low)}</td></tr>`).join('')}</tbody></table>` : '<p>Nothing is low.</p>'}
    <h3>Machines to fill</h3>${fill.length ? `<table><thead><tr><th></th><th>Machine</th><th>Where</th><th>Inside now</th><th>Add</th></tr></thead><tbody>${fill.map(x => `<tr>${box}<td>${esc(x.m.name)}</td><td>${esc(x.place)}</td><td>${x.has ? esc(Object.entries(inside(x.m)).map(([id, q]) => `${q} ${products[id].name}`).join(', ')) : 'Empty'}</td><td>${[x.n ? plural(x.n, 'prize') : '', x.empty.length ? `Empty ${x.empty.length === 1 ? 'box' : 'boxes'}: ${esc(x.empty.map(b => `${b.no} (${b.size})`).join(', '))}` : ''].filter(Boolean).join('<br>') || 'Fill it'}</td></tr>`).join('')}</tbody></table>` : '<p>No machines need filling.</p>'}
    ${Object.values(machines).some(m => hasPrizes(m) && inScope(m, scope) && m.full == null && !m.boxes?.length) ? '<p class="sub">To see how many a machine needs, edit it and enter how many prizes it holds when full.</p>' : ''}
    ${lowParts.length ? `<h3>Parts to order</h3><table><thead><tr><th></th><th>Part</th><th>Part number</th><th class="n">On hand</th><th class="n">Warn at</th></tr></thead><tbody>${lowParts.map(([, p]) => `<tr>${box}<td>${esc(p.name)}</td><td>${esc(p.no || '')}</td><td class="n">${num(p.qty)}</td><td class="n">${num(p.low)}</td></tr>`).join('')}</tbody></table>` : ''}`);
}

$('reports').addEventListener('click', e => {
  const a = e.target.closest('button[data-rep]')?.dataset.rep; if (!a) return;
  const ym = () => $('mrMonth').value.slice(0, 7), scope = id => $(id)?.value || 'all';
  if (a === 'month') monthReport(ym(), scope('mrScope'));
  if (a === 'monthSheet') saveMonth(ym(), scope('mrScope'));
  if (a === 'route') routeReport();
  if (a === 'routeSheet') saveRoute();
  if (a === 'restock') restockList(scope('rlScope'));
  if (a === 'upload') pickUpload();
  if (a === 'template') saveTemplate();
  if (a === 'uploads') pastUploads();
});

// ---------- the page shown on screen and printed ----------
let paper = null;
function showPaper(name, html, sheet) {
  paper = { name, sheet };
  $('paperBody').innerHTML = `${settings.business || settings.logo ? `<div class="phead">${settings.logo ? `<img src="${esc(settings.logo)}" alt="">` : ''}${settings.business ? `<b>${esc(settings.business)}</b>` : ''}</div>` : ''}${html}<div class="pfoot">${settings.business ? 'Powered by Claw &amp; Order' : 'Claw &amp; Order'}</div>`;
  $('paperSheet').classList.toggle('hide', !sheet);
  document.body.classList.add('papering'); $('paper').classList.remove('hide'); scrollTo(0, 0); $('paperPrint').focus();
}
function closePaper() { paper = null; document.body.classList.remove('papering'); $('paper').classList.add('hide'); }
$('paperClose').addEventListener('click', closePaper);
addEventListener('keydown', e => { if (e.key === 'Escape' && paper) closePaper(); });
$('paperPrint').addEventListener('click', () => window.store.print().catch(e => note('Could not print: ' + (e?.message || e))));
$('paperPdf').addEventListener('click', () => window.store.savePdf(paper.name.replace(/[<>:"/\\|?*]/g, ' ') + '.pdf').catch(e => note('Could not save the PDF: ' + (e?.message || e))));
$('paperSheet').addEventListener('click', () => paper.sheet());
