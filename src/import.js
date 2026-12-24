// Spreadsheet upload: pick a file, say which column is which, match machines, preview, then save.
// imports[] = { id, t, name, rows, plays, money, wins, taken: [{ mid, box, pid, q }], made: [ids of machines it created] }
// settings.layouts remembers the columns for each kind of file, settings.aliases which machine a name in a file means.
let importing = null; // { file, sheets, sheet, head, map, day, pick, take, again, preview }

// How to recognise each column: first by its whole name, then by a word in it.
const COLS = [
  ['machine', 'Machine', /^(machine|game|crane|claw|unit|device|asset)s?( ?(name|title|id|no\.?|number|#))?$|^name$/, /machine|game|crane/],
  ['place', 'Location or stop', /^(location|site|stop|store|venue)( name)?$/, /location|venue/],
  ['date', 'Date', /^(date|day)( collected)?$/, /date|month|week/],
  ['plays', 'Plays', /^(#|number|no\.?|total)? ?(of )?(plays|games played|play count|swipes)$/, /plays|played|play count|swipes|coin ?in/],
  ['cash', 'Cash', /^cash( (collected|income|sales|revenue|in))?$/, /cash(?!less)/],
  ['card', 'Card', /^(credit )?cards?( (income|sales|revenue))?$|^cashless$|^nayax$/, /card|cashless|nayax/],
  ['money', 'Money made', /^(total )?(money|revenue|earnings|earned|income|gross|sales|amount|made)( made)?$/, /revenue|earn|income|money|gross|sales|amount|made/],
  ['wins', 'Wins', /^(wins?|prizes? (out|won)|payouts?|vends)$/, /wins|won|payout|prizes? out/],
];
const tidy = s => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const plain = s => tidy(s).replace(/[^a-z0-9]/g, '');

function guessHead(rows) {
  let best = -1, most = 1;
  rows.slice(0, 20).forEach((r, i) => { const n = COLS.filter(([, , whole]) => r.some(c => whole.test(tidy(c)))).length * 2 + COLS.filter(([, , , part]) => r.some(c => typeof c === 'string' && c.length < 40 && part.test(tidy(c)))).length; if (n > most) { best = i; most = n; } });
  return best;
}
function guessMap(head) {
  const map = {}, used = new Set(), names = head.map(tidy);
  for (const which of [2, 3]) for (const c of COLS) {
    if (map[c[0]] != null) continue;
    const i = names.findIndex((h, x) => h && !used.has(x) && !/\bper\b|average|avg|%|cost|target/.test(h) && c[which].test(h));
    if (i >= 0) { map[c[0]] = i; used.add(i); }
  }
  return map;
}
const sheetRows = () => importing.sheets[importing.sheet].rows;
const headRow = () => importing.head < 0 ? [] : sheetRows()[importing.head] || [];
const layoutKey = () => { const h = headRow().map(tidy); while (h.length && !h.at(-1)) h.pop(); return h.length ? h.join('|') : ''; };
function setSheet(i) {
  importing.sheet = i; setHead(guessHead(sheetRows()));
}
function setHead(i) {
  importing.head = i;
  const known = settings.layouts?.[layoutKey()];
  importing.map = known ? { ...known.map } : guessMap(headRow()); importing.take = known?.take || false; importing.known = Boolean(known); importing.again = false;
}

function pickUpload() { $('sheetFile').value = ''; $('sheetFile').click(); }
$('sheetFile').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const sheets = (await readSheets(file)).filter(s => s.rows.some(r => r.some(c => c !== '')));
    if (!sheets.length) throw new Error('That file is empty.');
    importing = { file: file.name, sheets, day: today(), pick: {} };
    setSheet(0); renderReports(); show('reports'); scrollTo(0, 0);
  } catch (err) { importing = null; renderReports(); form("Couldn't open that file", [{ html: `<div>${esc(err?.message || err)}</div>` }], 'OK', () => {}); }
});
$('uploadPlays').addEventListener('click', pickUpload);

// ---------- reading cells ----------
// A number from a cell: null when blank, NaN when it isn't a number.
function cellNum(c) {
  if (typeof c === 'number') return c;
  const s = String(c ?? '').trim(); if (!s || /^[-–—]$/.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-'), t = s.replace(/[$,\s()]|^-|usd$/gi, '');
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? (neg ? -1 : 1) * Number(t) : NaN;
}
// A day from a cell as 'YYYY-MM-DD', or null. dayFirst: 24/12 instead of 12/24.
function cellDay(c, dayFirst) {
  if (typeof c === 'number') return c > 20000 && c < 80000 ? serialDay(c) : null;
  const s = String(c ?? '').trim(), year = y => Number(y) + (y.length === 2 ? 2000 : 0);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/); if (m) return isoDay(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/); if (m) return dayFirst ? isoDay(year(m[3]), +m[2], +m[1]) : isoDay(year(m[3]), +m[1], +m[2]);
  if (!/[a-z]{3}/i.test(s) || !/\d{4}/.test(s)) return null;
  const d = new Date(s); return isNaN(d) ? null : ymd(d);
}

// ---------- matching machines ----------
const machineText = r => String(r[importing.map.machine] ?? '').trim();
const placeText = r => importing.map.place == null ? '' : String(r[importing.map.place] ?? '').trim();
const nameKey = r => tidy(machineText(r)) + (placeText(r) ? ' @ ' + tidy(placeText(r)) : '');
const atPlace = (m, p) => [placeName(m), locName(m.locationId), m.stopId && stops[m.stopId]?.name, m.location].some(x => x && plain(x) === plain(p));
const placeFor = p => placeOpts().find(([v, l]) => [l, stopOf(v)?.name].some(x => x && plain(x) === plain(p)))?.[0];
function findMachine(name, place, key) {
  const known = settings.aliases?.[key]; if (known && machines[known]) return known;
  const all = Object.entries(machines), only = list => {
    const here = place ? list.filter(([, m]) => atPlace(m, place)) : list;
    // Two machines can share a name at different places. Never guess between them.
    return here.length === 1 ? here[0][0] : null;
  };
  const n = plain(name);
  return only(all.filter(([, m]) => tidy(m.name) === tidy(name))) || only(all.filter(([, m]) => plain(m.name) === n && n))
    || only(all.filter(([, m]) => m.serial && plain(m.serial) === n)) || only(all.filter(([, m]) => m.stations?.some(s => s.swiper && plain(s.swiper) === n)));
}

// Works out what each row would do: { ok: [...], skip: [{ row, why }], names: unmatched machines }.
function readImport() {
  const { map, head, day, pick } = importing, rows = sheetRows(), ok = [], skip = [], names = new Map(), at = (r, k) => map[k] == null ? null : cellNum(r[map[k]]);
  const body = rows.slice(head + 1), raw = map.date == null ? [] : body.map(r => String(r[map.date] ?? '')).map(s => s.match(/^\s*(\d{1,2})[-/.](\d{1,2})[-/.]\d/)).filter(Boolean);
  const dayFirst = raw.some(m => +m[1] > 12) && !raw.some(m => +m[2] > 12);
  const had = new Set(plays.map(p => [p.mid, ymd(new Date(p.t)), num(p.plays), cents(p.amount)].join('|')));
  let above = null;
  body.forEach((r, i) => {
    if (!r.some(c => c !== '')) return;
    const row = head + i + 2, bad = why => skip.push({ row, name: machineText(r), why });
    let on = day;
    if (map.date != null) {
      if (String(r[map.date] ?? '').trim()) { on = cellDay(r[map.date], dayFirst); if (on) above = on; } else on = above; // a date typed once for a group of rows
    }
    const name = machineText(r); if (!name) return;
    if (/^(grand |sub ?)?totals?\b|^average/i.test(name)) return bad('a totals row');
    const v = Object.fromEntries(['plays', 'money', 'cash', 'card', 'wins'].map(k => [k, at(r, k)]));
    if (Object.values(v).some(x => Number.isNaN(x))) return bad("has something that isn't a number");
    if (Object.values(v).some(x => x < 0)) return bad('has a number below 0');
    if (Object.values(v).every(x => x == null)) return bad('no plays, money or wins');
    if (!on) return bad("no date the app can read");
    if (on > today()) return bad('the date is in the future');
    const key = nameKey(r); let mid = findMachine(name, placeText(r), key);
    if (!mid || pick[key]) {
      if (!names.has(key)) names.set(key, { name, place: placeText(r), rows: 0 });
      names.get(key).rows++; mid = pick[key] || '';
      if (!mid) return bad('pick a machine for it above');
      if (mid === 'skip') return bad('you chose to skip it');
    }
    const m = machines[mid], n = Math.round(v.plays || 0), sum = v.money ?? (v.cash == null && v.card == null ? null : (v.cash || 0) + (v.card || 0));
    const amount = cents(sum ?? (m?.price > 0 ? n * m.price : 0));
    const x = { row, key, name, place: placeText(r), mid, day: on, plays: n, amount, wins: Math.round(v.wins || 0), dup: had.has([mid, on, n, amount].join('|')) };
    if (x.dup && !importing.again) return bad('already in the app for that day');
    ok.push(x);
  });
  return { ok, skip, names, dups: importing.again ? ok.filter(x => x.dup).length : skip.filter(x => x.why.startsWith('already')).length };
}

// ---------- screen ----------
function renderImport() {
  const I = importing, rows = sheetRows(), head = headRow(), width = Math.min(60, Math.max(0, ...rows.slice(0, 200).map(r => r.length)));
  const sample = x => rows.slice(I.head + 1).map(r => r[x]).find(c => c != null && c !== '');
  const cols = Array.from({ length: width }, (_, x) => [String(x), `${String(head[x] ?? '').trim() || 'Column ' + colName(x)}${sample(x) != null ? ` (${String(sample(x)).slice(0, 24)})` : ''}`]).filter(([x]) => head[x] || sample(x) != null);
  const ready = I.map.machine != null && ['plays', 'money', 'cash', 'card', 'wins'].some(k => I.map[k] != null), P = I.preview = ready ? readImport() : null;
  const sum = k => P.ok.reduce((s, x) => s + x[k], 0), before = P ? P.ok.filter(x => machines[x.mid]?.resetAt && dayTime(x.day) < machines[x.mid].resetAt).length : 0;
  const why = {}; for (const s of P?.skip || []) (why[s.why] ||= []).push(s);
  const ms = sorted(machines).map(([id, m]) => [id, m.name + (manyPlaces() ? ` · ${placeName(m)}` : '')]);
  $('reports').innerHTML = `<div class="bar"><h2>Upload ${esc(I.file)}</h2><div class="btns"><button class="b g" data-imp="cancel">Cancel</button></div></div>
    <fieldset class="cm"><legend>1. Which column is which?</legend>${I.known ? '<div class="sub">Set up the same way as the last file like this.</div>' : '<div class="sub">These are best guesses. Fix any that are wrong.</div>'}
      <div class="cin">${I.sheets.length > 1 ? `<label>Sheet<select id="impSheet">${optHtml(I.sheets.map((s, i) => [String(i), s.name]), String(I.sheet))}</select></label>` : ''}
      <label>Column names are on<select id="impHead">${optHtml([['-1', 'No row, just data'], ...rows.slice(0, 20).map((r, i) => [String(i), `Row ${i + 1}: ${r.filter(c => c !== '').slice(0, 3).join(', ').slice(0, 40)}`]).filter((_, i) => rows[i].some(c => c !== ''))], String(I.head))}</select></label>
      ${COLS.map(([k, l]) => `<label>${l}<select id="imp-${k}" data-col="${k}">${optHtml([['', 'Not in this file'], ...cols], I.map[k] == null ? '' : String(I.map[k]))}</select></label>`).join('')}
      ${I.map.date == null ? `<label>Date for the whole file<input id="impDay" type="date" max="${today()}" value="${esc(I.day)}"></label>` : ''}</div>
      ${I.map.money == null && I.map.cash == null && I.map.card == null && I.map.plays != null ? '<div class="sub">With no money column, money is plays times the price per play set on each machine.</div>' : ''}</fieldset>
    ${!ready ? '<div class="empty">Pick the machine column, and at least one of plays, money, cash, card or wins.</div>' : `
    ${P.names.size ? `<fieldset class="cm"><legend>2. Machines the app doesn't know</legend><div class="sub">The app remembers which machine you pick for next time.</div>${P.names.size > 1 ? '<div class="btns"><button class="b g s" data-imp="allNew">Create all of them</button><button class="b g s" data-imp="allSkip">Skip all of them</button></div>' : ''}
      <div class="cin">${[...P.names].map(([key, x]) => `<label>${esc(x.name)}${x.place ? ` at ${esc(x.place)}` : ''} (${plural(x.rows, 'row')})<select data-name="${esc(key)}">${optHtml([['', 'Choose…'], ['new', 'Create a new machine'], ['skip', 'Skip these rows'], ...ms], I.pick[key] || '')}</select></label>`).join('')}</div></fieldset>` : ''}
    <fieldset class="cm"><legend>${P.names.size ? 3 : 2}. Check it, then save</legend>
      <div class="sum"><div><b>${P.ok.length}</b><span>rows ready</span></div><div><b>${sum('plays')}</b><span>plays</span></div><div><b>${money(sum('amount'))}</b><span>money</span></div><div><b>${sum('wins')}</b><span>wins</span></div></div>
      ${P.skip.length ? `<details class="skips"><summary>${plural(P.skip.length, 'row')} will be left out</summary><ul>${Object.entries(why).map(([w, l]) => `<li>${esc(w[0].toUpperCase() + w.slice(1))}: ${l.slice(0, 8).map(s => `row ${s.row}${s.name ? ` (${esc(s.name)})` : ''}`).join(', ')}${l.length > 8 ? ` and ${l.length - 8} more` : ''}</li>`).join('')}</ul></details>` : ''}
      ${P.dups ? `<label class="ck"><input type="checkbox" id="impAgain"${I.again ? ' checked' : ''}> Add the ${plural(P.dups, 'row')} already in the app anyway</label>` : ''}
      ${sum('wins') ? `<label class="ck"><input type="checkbox" id="impTake"${I.take ? ' checked' : ''}> Take the wins off the prizes inside each machine</label><div class="sub">Leave this off if you already counted the machines after these wins.</div>` : ''}
      ${before ? `<div class="sub">${plural(before, 'row')} from before a machine's last reset. ${before === 1 ? 'It counts' : 'They count'} in monthly reports, not on the machine's card.</div>` : ''}
      ${P.ok.length ? `<div class="scroll"><table><thead><tr><th>Machine</th><th>Date</th><th class="n">Plays</th><th class="n">Money</th><th class="n">Wins</th></tr></thead><tbody>${P.ok.slice(0, 50).map(x => `<tr><td>${esc(machines[x.mid]?.name || x.name)}${x.mid === 'new' ? ' <span class="chip">new</span>' : ''}${machines[x.mid] && manyPlaces() ? `<div class="sub">${esc(placeName(machines[x.mid]))}</div>` : ''}</td><td>${esc(dayText(x.day))}</td><td class="n">${x.plays}</td><td class="n">${money(x.amount)}</td><td class="n">${x.wins}</td></tr>`).join('')}</tbody></table></div>${P.ok.length > 50 ? `<div class="sub">Showing the first 50 of ${P.ok.length} rows.</div>` : ''}` : ''}
      <div class="act"><button class="b" data-imp="save"${P.ok.length ? '' : ' disabled'}>Save ${plural(P.ok.length, 'row')}</button></div></fieldset>`}`;
}
$('reports').addEventListener('change', e => {
  if (!importing) return;
  const el = e.target, v = el.value;
  if (el.id === 'impSheet') setSheet(Number(v));
  else if (el.id === 'impHead') setHead(Number(v));
  else if (el.dataset.col) {
    // One column can only be one thing.
    for (const k in importing.map) if (v !== '' && importing.map[k] === Number(v)) importing.map[k] = null;
    importing.map[el.dataset.col] = v === '' ? null : Number(v);
  }
  else if (el.id === 'impDay') importing.day = v;
  else if (el.dataset.name != null) importing.pick[el.dataset.name] = v;
  else if (el.id === 'impAgain') importing.again = el.checked;
  else if (el.id === 'impTake') importing.take = el.checked;
  else return;
  const same = el.id ? '#' + CSS.escape(el.id) : `[data-name="${CSS.escape(el.dataset.name)}"]`;
  renderImport(); $('reports').querySelector(same)?.focus();
});
$('reports').addEventListener('click', async e => {
  const a = e.target.closest('[data-imp]')?.dataset.imp; if (!a) return;
  if (a === 'cancel') { importing = null; renderReports(); }
  if (a === 'allNew' || a === 'allSkip') { for (const k of importing.preview.names.keys()) importing.pick[k] = a === 'allNew' ? 'new' : 'skip'; renderImport(); }
  if (a === 'save') await saveImport();
});

// ---------- saving and undoing ----------
// Which prizes n wins were, going by what is inside. Without anything inside, the prize isn't known.
function winShares(m, n) {
  const has = Object.entries(inside(m)), all = has.reduce((s, [, q]) => s + q, 0);
  if (!all) return [{ pid: null, q: n }];
  const out = has.map(([pid, q]) => ({ pid, q: Math.floor(q * n / all), rest: q * n / all % 1 })); let left = n - out.reduce((s, x) => s + x.q, 0);
  for (const x of [...out].sort((a, b) => b.rest - a.rest)) if (left > 0) { x.q++; left--; }
  return out.filter(x => x.q);
}
async function saveImport() {
  const { ok } = readImport(), id = uid(), made = {}, taken = []; if (!ok.length) return;
  const aliases = { ...settings.aliases };
  for (const x of ok.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0)) {
    let mid = x.mid;
    if (mid === 'new') {
      mid = made[x.key];
      if (!mid) {
        mid = made[x.key] = uid(); const at = {}; setPlace(at, placeFor(x.place) || defaultLoc());
        machines[mid] = { name: x.name, type: 'single', location: '', unit: 'cash', per: null, worth: at.stopId ? 1 : null, price: null, full: null, prizeCost: null, out: 'prizes', split: null, ...at, stations: parseStations(''), serial: '', startIn: null, startOut: null, boxes: [], repairs: [], items: {}, created: Date.now() };
      }
    }
    if (importing.pick[x.key]) aliases[x.key] = mid;
    const m = machines[mid], t = dayTime(x.day); let cost = 0, won = [];
    if (x.wins && importing.take) {
      let left = x.wins;
      for (const p of autoPicks(m, x.wins)) if (p.q) { addTo(holderIn(m, p.box), p.pid, -p.q); taken.push({ mid, box: p.box, pid: p.pid, q: p.q }); won.push({ pid: p.pid, q: p.q }); left -= p.q; }
      if (left) won.push({ pid: null, q: left });
    } else if (x.wins) won = winShares(m, x.wins);
    for (const w of won) { const c = (w.pid ? products[w.pid].cost : m.prizeCost) ?? null; cost += w.q * (c || 0); wins.push({ t, mid, pid: w.pid, q: w.q, c, imp: id }); }
    if (x.plays || x.amount) plays.push({ t, mid, st: 0, plays: x.plays, amount: x.amount, owner: ownerCut(m, x.amount, cost), imp: id });
  }
  const sum = k => ok.reduce((s, x) => s + x[k], 0), key = layoutKey(), n = Object.keys(made).length;
  if (key) { const { [key]: _, ...rest } = settings.layouts || {}; settings.layouts = Object.fromEntries([...Object.entries(rest).slice(-29), [key, { map: importing.map, take: importing.take }]]); }
  settings.aliases = aliases;
  imports.push({ id, t: Date.now(), name: importing.file, rows: ok.length, plays: sum('plays'), money: cents(sum('amount')), wins: sum('wins'), taken, made: Object.values(made) });
  log(`Uploaded ${importing.file}: ${plural(ok.length, 'row')}, ${plural(sum('plays'), 'play')}, ${money(sum('amount'))}${n ? `, ${plural(n, 'new machine')}` : ''}`);
  importing = null; await commit(); scrollTo(0, 0);
  form('Upload saved', [{ html: `<div>${plural(ok.length, 'row')} added: ${plural(sum('plays'), 'play')}, ${money(sum('amount'))} and ${plural(sum('wins'), 'win')}.${n ? ` ${plural(n, 'new machine')} created as single crane${n === 1 ? '' : 's'}. Edit ${n === 1 ? 'it' : 'them'} under Machines to set the type and price.` : ''} You can undo this under Past uploads.</div>` }], 'OK', () => {});
}
function pastUploads() {
  form('Past uploads', [{ html: `<ul class="reps">${[...imports].reverse().map(x => `<li><b>${esc(x.name)}</b><div class="sub">${esc(new Date(x.t).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))} · ${plural(x.rows, 'row')} · ${plural(x.plays, 'play')} · ${money(x.money)} · ${plural(x.wins, 'win')}</div></li>`).join('')}</ul>` },
    { id: 'undo', label: 'Undo one of these?', options: [['', 'Keep them all'], ...[...imports].reverse().map(x => [x.id, `Undo ${x.name} (${plural(x.rows, 'row')})`])], value: '' }], 'Done', async v => {
    const x = imports.find(i => i.id === v.undo); if (!x) return;
    if (!await areYouSure(`Undo ${x.name}?`, 'Its plays, money and wins are removed, and any prizes it took out go back in.', 'Undo upload')) return;
    plays = plays.filter(p => p.imp !== x.id); wins = wins.filter(w => w.imp !== x.id);
    for (const k of x.taken) if (machines[k.mid] && products[k.pid]) addTo(holderIn(machines[k.mid], k.box), k.pid, k.q);
    // Machines the upload created go too, unless they've been used since.
    for (const mid of x.made) {
      const m = machines[mid], used = m && (sumQty(inside(m)) || m.repairs.length || m.boxes.length || [plays, wins, partUses].some(l => l.some(y => y.mid === mid)) || collections.some(c => c.entries.some(y => y.mid === mid)));
      if (m && !used) { delete machines[mid]; for (const k in settings.aliases) if (settings.aliases[k] === mid) delete settings.aliases[k]; }
    }
    imports = imports.filter(i => i !== x); log(`Undid the upload of ${x.name}`); await commit();
  });
}

// A blank sheet with every machine already listed.
function saveTemplate() {
  const ms = sorted(machines).sort((a, b) => byText(placeName(a[1]), placeName(b[1]))), B = v => ({ v, bold: true });
  return saveSheet('Claw & Order upload template', [{ name: 'Plays', widths: [28, 30, 14, 10, 12, 12, 10], rows: [
    ['Machine', 'Location', 'Date', 'Plays', 'Cash', 'Card', 'Wins'].map(B), ...(ms.length ? ms.map(([, m]) => [m.name, placeName(m), today()]) : [['Crane 1', '', today()]])] }]);
}
