// Spare parts: parts[id] = { name, no, cost, qty, low, kept, types: [machine types], mids: [machine ids] }.
// partUses = [{ t, mid, part, name, q, c, rep, note }], where c is the cost of one part when it was used.
const partLow = p => p.low != null && num(p.qty) <= num(p.low);
const partFits = (p, mid) => p.mids?.includes(mid) || p.types?.includes(machines[mid]?.type);
const fitsText = p => [...(p.types || []).map(t => `All ${typeName(t).toLowerCase()}s`), ...(p.mids || []).filter(id => machines[id]).map(id => machines[id].name).sort(byText)];

function renderParts() {
  const rows = sorted(parts);
  $('partFind').classList.toggle('hide', !rows.length);
  if (!rows.length) { $('parts').innerHTML = '<div class="empty">No parts yet. Add spare parts to track how many you have and which machines they fit.</div>'; return; }
  const words = $('partFind').value.toLowerCase().split(/\s+/);
  const shown = rows.filter(([, p]) => { const t = [p.name, p.no, p.kept, ...fitsText(p)].join('\n').toLowerCase(); return words.every(w => t.includes(w)); });
  $('parts').innerHTML = !shown.length ? '<div class="empty">No parts match. Try a different search.</div>' : `<table class="stack"><thead><tr><th>Part</th><th class="n">On hand</th><th>Fits</th><th>Kept</th><th></th></tr></thead><tbody>${shown.map(([id, p]) => {
    const sub = [p.no && `# ${p.no}`, p.cost != null && `${money(p.cost)} each`].filter(Boolean).join(' · '), fits = fitsText(p), at = `data-part="${esc(id)}"`;
    return `<tr><td><div class="name">${esc(p.name)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</td>
    <td class="n big"><span class="${partLow(p) ? 'low' : ''}">${num(p.qty)}</span>${partLow(p) ? '<div class="sub low">low</div>' : ''}</td>
    <td>${fits.map(f => `<span class="chip">${esc(f)}</span>`).join('') || '<span class="sub">Not set</span>'}</td><td>${esc(p.kept || '')}</td>
    <td><div class="btns"><button class="b s" data-a="partIn" ${at}>Receive</button><button class="b g s" data-a="partUse" ${at}>Use</button><button class="b g s" data-a="partEdit" ${at}>Edit</button></div></td></tr>`;
  }).join('')}</tbody></table>`;
}
$('partFind').addEventListener('input', renderParts);

const partFields = (p = {}) => [
  { id: 'name', label: 'Part name', value: p.name || '', ph: 'e.g. Claw motor' },
  { id: 'no', label: 'Part number (optional)', value: p.no || '' },
  { id: 'qty', label: 'How many on hand', type: 'number', value: num(p.qty) },
  { id: 'cost', label: 'Cost for one (optional)', type: 'number', step: '0.01', value: p.cost ?? '', hint: 'A new cost counts for parts used from now on.' },
  { id: 'low', label: 'Warn me when it drops to (optional)', type: 'number', value: p.low ?? '' },
  { id: 'kept', label: 'Where it is kept (optional)', value: p.kept || '', ph: 'e.g. Shop, shelf 2' },
  { id: 'types', type: 'checks', label: 'Fits every machine of this type', items: TYPES, value: p.types || [] },
  ...(Object.keys(machines).length ? [{ id: 'mids', type: 'checks', label: 'Fits these machines', items: sorted(machines).map(([id, m]) => [id, m.name + (manyPlaces() ? ` · ${placeName(m)}` : '')]), value: p.mids || [] }] : []),
];
const partFrom = v => ({ name: v.name, no: v.no, qty: num(v.qty), cost: priceOf(v.cost), low: v.low === '' ? null : num(v.low), kept: v.kept, types: v.types || [], mids: v.mids || [] });

$('addPart').addEventListener('click', () => form('Add part', partFields(), 'Add part', async v => {
  if (!v.name) return 'Give the part a name.';
  parts[uid()] = { ...partFrom(v), created: Date.now() };
  log(`Added part ${v.name} with ${num(v.qty)} on hand`); await commit();
}));

// Parts picked when a machine is fixed. Ones that fit the machine are listed first.
function partsField(mid) {
  const list = sorted(parts).filter(([, p]) => num(p.qty) > 0);
  if (!list.length) return [];
  const label = ([id, p]) => [id, `${p.name}${p.no ? ` # ${p.no}` : ''} (${num(p.qty)} on hand)${partFits(p, mid) ? '' : ' · not listed for this machine'}`];
  return [{ id: 'used', type: 'qtys', label: 'Parts used (optional)', items: [...list.filter(([, p]) => partFits(p, mid)), ...list.filter(([, p]) => !partFits(p, mid))].map(label) }];
}
function partsShort(used) {
  for (const [id, q] of Object.entries(used || {})) if (q > num(parts[id]?.qty)) return `There ${num(parts[id].qty) === 1 ? 'is' : 'are'} only ${num(parts[id].qty)} ${parts[id].name} on hand.`;
}
function useParts(mid, used, rep, t = Date.now(), note = '') {
  for (const [id, q] of Object.entries(used || {})) {
    const p = parts[id];
    p.qty = num(p.qty) - q;
    if (rep) rep.id ||= uid(); // repairs from before 1.5.0 have no id
    partUses.push({ t, mid, part: id, name: p.name, q, c: p.cost ?? null, rep: rep?.id || null, note });
    log(`Used ${q} × ${p.name} on ${machines[mid].name}`, machines[mid].locationId);
  }
}
const usedOn = rep => rep.id ? partUses.filter(u => u.rep === rep.id) : [];
const usedText = rep => usedOn(rep).map(u => `${u.q} × ${u.name}`).join(', ');
function returnParts(rep) {
  const back = new Set(usedOn(rep));
  for (const u of back) if (parts[u.part]) parts[u.part].qty = num(parts[u.part].qty) + u.q;
  partUses = partUses.filter(u => !back.has(u));
}

document.addEventListener('click', e => {
  const b = e.target.closest('button[data-part]'); if (!b) return;
  const id = b.dataset.part, p = parts[id], a = b.dataset.a;
  if (a === 'partIn') form(`Receive ${p.name}`, [{ id: 'q', label: 'How many arrived?', type: 'number' }], 'Add', async v => {
    const q = num(v.q); if (!q) return 'Enter a quantity above 0.';
    p.qty = num(p.qty) + q; log(`Received ${q} × ${p.name} (part)`); await commit();
  });
  if (a === 'partUse') {
    const ms = sorted(machines), opts = [...ms.filter(([mid]) => partFits(p, mid)), ...ms.filter(([mid]) => !partFits(p, mid))].map(([mid, m]) => [mid, m.name + (partFits(p, mid) ? '' : ' (not listed as a fit)')]);
    if (!opts.length) { form('Add a machine first', [], 'OK', () => {}); return; }
    form(`Use ${p.name}`, [{ id: 'mid', label: 'On which machine?', options: opts }, { id: 'q', label: `How many? (${num(p.qty)} on hand)`, type: 'number', value: 1 },
      { id: 'note', label: 'Note (optional)', ph: 'e.g. Replaced during a check' }], 'Use', async v => {
      const q = num(v.q); if (!q) return 'Enter a quantity above 0.';
      const short = partsShort({ [id]: q }); if (short) return short;
      // Goes in the repair log too: on the repair that's open, or as one that's already fixed.
      const m = machines[v.mid]; let rep = openRepair(m);
      if (!rep) { rep = { id: uid(), out: today(), note: v.note || 'Part replaced', fixed: today(), fixNote: '' }; m.repairs = [rep, ...(m.repairs || [])]; }
      useParts(v.mid, { [id]: q }, rep, Date.now(), v.note); await commit();
    });
  }
  if (a === 'partEdit') form(`Edit ${p.name}`, [...partFields(p),
    { id: 'del', label: 'Delete this part?', options: [['no', 'Keep it'], ['yes', 'Delete it']], value: 'no' }], 'Save', async v => {
    if (v.del === 'yes') {
      if (!await areYouSure(`Delete ${p.name}?`, 'It is removed from the parts list. Repairs that used it keep their record.', 'Delete part')) return;
      delete parts[id]; log(`Deleted part ${p.name}`); await commit(); return;
    }
    if (!v.name) return 'Give the part a name.';
    const np = { ...p, ...partFrom(v) };
    if (np.qty !== num(p.qty)) log(`Adjusted ${v.name} (part) from ${num(p.qty)} to ${np.qty}`);
    if (np.cost != null) for (const u of partUses) if (u.part === id && u.c == null) u.c = np.cost;
    parts[id] = np; await commit();
  });
});
