// Made-up data for demos, dated so it always ends today. Route visits go through the app's own collection code, so the numbers add up.
function sampleData() {
  let seed = 7;
  const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed % (b - a + 1); };
  const D = 86400000, noon = ago => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ago, 12).getTime(); };
  // Today's entries have to be earlier than now but still today.
  const at = ago => ago ? noon(ago) : Math.max(new Date().setHours(0, 0, 0, 0), Date.now() - 3600000);
  const born = noon(75), DAYS = 60;

  locations = { main: { name: 'Main Street Arcade', created: born }, mall: { name: 'Westgate Mall', created: born } };
  const P = (name, cost, low, main, mall) => ({ name, cost, low, stock: { main, ...(mall != null ? { mall } : {}) }, created: born });
  products = {
    bear: P('Plush bear, small', 1.85, 40, 212, 64), dino: P('Plush dinosaur', 2.4, 30, 148, 52), duck: P('Rubber duck, mini', 0.45, 80, 390), squish: P('Squishy animal', 0.95, 60, 41, 88),
    jumbo: P('Jumbo plush unicorn', 11.5, 6, 14, 3), capsule: P('Capsule toy', 0.6, 100, 520), speaker: P('Bluetooth speaker', 14, 4, 9), buds: P('Wireless earbuds', 12.5, 5, 4),
  };
  const M = o => ({ location: '', unit: 'cash', per: null, worth: null, price: 1, full: null, prizeCost: null, out: 'prizes', split: null, serial: '', boxes: [], repairs: [], items: {}, stopId: null, locationId: 'main', created: born, ...o,
    stations: (o.swipers || ['']).map((swiper, i) => ({ label: 'Player ' + (i + 1), swiper })), swipers: undefined });
  const box = (no, size, items = {}) => ({ id: 'box' + no, no: String(no), size, items });
  machines = {
    c1: M({ name: 'Claw 1', type: 'single', location: 'Front entrance', swipers: ['1041'], serial: 'SN-204418', full: 60, items: { bear: 31, dino: 18 } }),
    c2: M({ name: 'Claw 2', type: 'single', location: 'By the prize counter', swipers: ['1042'], serial: 'SN-204419', full: 60, items: { squish: 22 } }),
    chibi: M({ name: '4-Player Chibi', type: 'other', location: 'Center floor', swipers: ['1050', '1051', '1052', '1053'], price: 0.75, full: 160, items: { duck: 104, capsule: 37 } }),
    giant: M({ name: 'Big One', type: 'giant', location: 'Back wall', swipers: ['1060'], price: 2, full: 12, items: { jumbo: 7 } }),
    lock: M({ name: 'Prize Locker', type: 'locker', location: 'Next to the snack bar', swipers: ['1070'], price: 2,
      boxes: [box(1, 'small', { buds: 1 }), box(2, 'small'), box(3, 'small', { speaker: 1 }), box(4, 'small', { buds: 1 }), box(5, 'medium', { bear: 2, squish: 2 }), box(6, 'medium'), box(7, 'large', { jumbo: 1, speaker: 1 }), box(8, 'large', { jumbo: 1 })] }),
    m1: M({ name: 'Mall Claw 1', type: 'single', location: 'Food court', swipers: ['2011'], full: 50, items: { bear: 24, squish: 19 }, locationId: 'mall' }),
    m2: M({ name: 'Mall Claw 2', type: 'single', location: 'By the cinema', swipers: ['2012'], full: 50, items: { dino: 33 }, locationId: 'mall' }),
    r1: M({ name: 'Pizza Claw', type: 'single', stopId: 's1', worth: 1, serial: 'SN-118302', full: 50, startIn: 4120, startOut: 512, items: { bear: 30, squish: 20 } }),
    r2: M({ name: 'Pizza Racer', type: 'video', stopId: 's1', worth: 1, out: 'tickets', startIn: 9310, startOut: 40210 }),
    r3: M({ name: 'Laundry Claw', type: 'single', stopId: 's2', worth: 1, serial: 'SN-118377', full: 50, startIn: 2204, startOut: 268, items: { dino: 50 } }),
    r4: M({ name: 'Bowling Claw A', type: 'single', stopId: 's3', worth: 1, full: 60, startIn: 7702, startOut: 871, items: { bear: 40, dino: 20 } }),
    r5: M({ name: 'Bowling Claw B', type: 'single', stopId: 's3', worth: 1, full: 60, startIn: 6675, startOut: 790, items: { duck: 60 } }),
  };
  routes = { north: { name: 'North side', locationId: 'main', overdue: 21, created: born } };
  stops = {
    s1: { routeId: 'north', name: 'Corner Pizza (sample)', address: '12 Oak Street', owner: 'Sam', contact: '555-0142', pct: 40, base: 'gross', created: born },
    s2: { routeId: 'north', name: 'Suds Laundromat (sample)', address: '88 Pine Avenue', owner: 'Alex', contact: '555-0177', pct: 30, base: 'gross', created: born },
    s3: { routeId: 'north', name: 'Lucky Lanes Bowling (sample)', address: '400 Birch Road', owner: 'Jordan', contact: '555-0119', pct: 50, base: 'net', created: born },
  };

  // Machines in the stores: a day of plays and wins each. [plays on a quiet day, plays on a busy day, plays per win, prizes]
  const busy = { c1: [22, 48, 10, ['bear', 'dino']], c2: [18, 40, 9, ['squish']], chibi: [60, 130, 6, ['duck', 'capsule']], giant: [10, 26, 24, ['jumbo']], lock: [6, 16, 13, ['buds', 'speaker']], m1: [20, 44, 11, ['bear', 'squish']], m2: [16, 36, 12, ['dino']] };
  for (let ago = DAYS; ago >= 0; ago--) for (const [mid, [a, b, per, prizes]] of Object.entries(busy)) {
    const m = machines[mid], weekend = [0, 6].includes(new Date(noon(ago)).getDay()), n = Math.round(rnd(a, b) * (weekend ? 1.5 : 1)), each = m.stations.length;
    for (let st = 0; st < each; st++) { const k = Math.max(1, Math.round(n / each) + (each > 1 ? rnd(-4, 4) : 0)); plays.push({ t: at(ago), mid, st, plays: k, amount: k * m.price, owner: 0 }); }
    const won = Math.floor(n / per) + (rnd(1, per) <= n % per ? 1 : 0), pid = prizes[rnd(0, prizes.length - 1)];
    if (won) wins.push({ t: at(ago), mid, pid, q: won, c: products[pid].cost });
  }

  // Route visits, oldest first. The bowling stop is left overdue on purpose.
  const now = {}; // counters so far
  const visits = [[52, 's1'], [51, 's2'], [50, 's3'], [38, 's1'], [37, 's2'], [32, 's3'], [24, 's1'], [23, 's2'], [10, 's1'], [9, 's2']];
  const last = visits.map(([, s]) => s).reduce((o, s, i) => ({ ...o, [s]: i }), {});
  visits.forEach(([ago, sid], i) => {
    const S = stops[sid], c = { id: 'visit' + i, stopId: sid, routeId: 'north', stop: S.name, route: 'North side', owner: S.owner, edits: [], pct: S.pct, base: S.base, t: noon(ago) + i, day: ymd(new Date(noon(ago))), costs: sid === 's3' ? 15 : 0, costNote: sid === 's3' ? 'New claw string' : '', note: '', entries: [] };
    const w = realWorld();
    for (const [mid, m] of machinesAt(sid)) {
      const n = rnd(150, 260), was = now[mid] || { in: m.startIn, out: m.startOut }, gone = m.type === 'video' ? n * rnd(4, 6) : Math.min(Math.round(n / rnd(9, 12)), sumQty(m.items));
      now[mid] = { in: was.in + n, out: was.out + gone };
      const card = Math.round(n * rnd(20, 45) / 100), short = i === 6 && mid === 'r1' ? 14 : 0;
      const e = { ...blankEntry(mid, m, S), ...now[mid], card, cash: n - card - short, note: short ? 'Bill jam, a few plays not paid' : '' };
      // Filled back up each time, except the last visit, so there is something on the restock list.
      if (hasPrizes(m) && i !== last[sid]) e.restock = autoPicks(m, gone).filter(p => p.q).map(p => ({ pid: p.pid, box: null, q: p.q }));
      applyEntry(w, c, e, null); c.entries.push(e);
    }
    finishCollection(w, c); plays = w.plays; wins = w.wins; collections.push(c);
    logRows.unshift({ t: c.t, loc: 'main', text: `Collected ${c.stop}: ${money(colTotal(c))}, ${plural(c.entries.reduce((s, e) => s + e.plays, 0), 'play')}` });
  });

  const day = ago => ymd(new Date(noon(ago)));
  machines.c2.repairs = [{ id: 'fix2', out: day(1), note: 'Claw is not closing all the way', fixed: null, fixNote: '' }];
  machines.giant.repairs = [{ id: 'fix1', out: day(26), note: 'Joystick stuck', fixed: day(24), fixNote: 'Replaced the joystick' }];
  parts = {
    joy: { name: 'Joystick', no: 'JS-8W', cost: 18.5, qty: 3, low: 1, kept: 'Shelf A2', types: ['single', 'giant'], mids: [] },
    coil: { name: 'Claw coil, 24V', no: 'CC-24', cost: 27, qty: 1, low: 2, kept: 'Shelf A3', types: ['single'], mids: [] },
    bulb: { name: 'LED light strip', no: 'LED-120', cost: 9.75, qty: 6, low: 2, kept: 'Drawer 4', types: ['single', 'giant', 'locker'], mids: [] },
    btn: { name: 'Drop button', no: 'DB-60', cost: 4.25, qty: 8, low: 3, kept: 'Drawer 1', types: [], mids: ['chibi', 'c1', 'c2'] },
  };
  partUses = [{ t: noon(24), mid: 'giant', part: 'joy', name: 'Joystick', q: 1, c: 18.5, rep: 'fix1', note: '' }];
  logRows.push(
    { t: at(0), loc: 'main', text: 'Recorded 41 plays ($41.00) on Claw 1' }, { t: noon(1), loc: 'main', text: 'Claw 2 is out of order: Claw is not closing all the way' },
    { t: noon(2), loc: 'main', text: 'Loaded 20 × Plush bear, small into Claw 1' }, { t: noon(3), loc: 'mall', text: 'Received 48 × Squishy animal into storage' },
    { t: noon(4), loc: 'mall', text: 'Moved 30 × Plush dinosaur from Main Street Arcade to Westgate Mall' }, { t: noon(24), loc: 'main', text: 'Big One is fixed: Replaced the joystick' });
  logRows.sort((a, b) => b.t - a.t);
}
