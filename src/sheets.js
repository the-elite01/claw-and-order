// Reading and writing spreadsheets: .xlsx (a zip of XML files, unzipped with fflate) and .csv.
const xmlEsc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

// sheets: [{ name, widths: [n], rows: [[cell]] }]. A cell is text, a number, or { v, money, bold }.
function writeXlsx(sheets) {
  const cell = (c, x, y) => {
    if (c == null || c === '') return '';
    const o = typeof c === 'object' ? c : { v: c }, at = `r="${colName(x)}${y + 1}" s="${(o.bold ? 1 : 0) + (o.money ? 2 : 0)}"`;
    if (o.v == null || o.v === '') return '';
    return typeof o.v === 'number' ? `<c ${at}><v>${o.v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(o.v)}</t></is></c>`;
  };
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006';
  const files = {
    '[Content_Types].xml': `<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${pkg}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<styleSheet xmlns="${ns}"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">${[[0, 0], [0, 1], [164, 0], [164, 1]].map(([n, f]) => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<worksheet xmlns="${ns}">${s.widths ? `<cols>${s.widths.map((w, x) => `<col min="${x + 1}" max="${x + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, x, y)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  return fflate.zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, fflate.strToU8(head + v)])));
}

const isoDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null; };
// Excel stores a day as the number of days since 1899-12-30 (or 1904-01-01 in old Mac files).
const serialDay = (n, from1904) => new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (from1904 ? 1462 : 0)) * 86400000).toISOString().slice(0, 10);

function readXlsx(bytes) {
  let zip;
  try { zip = fflate.unzipSync(bytes, { filter: f => /\.(xml|rels)$/i.test(f.name) && f.originalSize < 2e8 }); } catch { throw new Error("That Excel file couldn't be opened. It may be damaged or have a password."); }
  const xml = path => zip[path] && new DOMParser().parseFromString(fflate.strFromU8(zip[path]), 'text/xml');
  const all = (n, tag) => n ? [...n.getElementsByTagNameNS('*', tag)] : [];
  const book = xml('xl/workbook.xml'); if (!book) throw new Error("That file isn't an Excel workbook.");
  const text = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const shared = all(xml('xl/sharedStrings.xml'), 'si').map(text), from1904 = ['1', 'true'].includes(all(book, 'workbookPr')[0]?.getAttribute('date1904'));
  // Which cell styles are dates.
  const styles = xml('xl/styles.xml'), custom = Object.fromEntries(all(styles, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')]));
  const isDate = all(all(styles, 'cellXfs')[0], 'xf').map(x => {
    const id = Number(x.getAttribute('numFmtId')), code = custom[id]?.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
    return code != null ? /[dy]/i.test(code) : (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58);
  });
  const target = Object.fromEntries(all(xml('xl/_rels/workbook.xml.rels'), 'Relationship').map(x => [x.getAttribute('Id'), x.getAttribute('Target')]));
  return all(book, 'sheet').map(sh => {
    const id = [...sh.attributes].find(x => x.localName === 'id' && x.name !== 'id')?.value, to = target[id] || '';
    const doc = xml(to.startsWith('/') ? to.slice(1) : 'xl/' + to), rows = [];
    for (const row of all(doc, 'row')) {
      const y = Number(row.getAttribute('r')) - 1 || rows.length, out = [];
      for (const c of all(row, 'c')) {
        const ref = (c.getAttribute('r') || '').match(/^[A-Z]+/)?.[0], x = ref ? [...ref].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : out.length;
        const type = c.getAttribute('t'), raw = all(c, 'v')[0]?.textContent;
        if (x > 200) continue;
        out[x] = type === 's' ? shared[raw] ?? '' : type === 'inlineStr' ? text(c) : type === 'str' ? raw ?? '' : type === 'd' ? (raw || '').slice(0, 10) : type === 'e' || raw == null ? '' : type === 'b' ? (raw === '1' ? 'Yes' : 'No')
          : isDate[Number(c.getAttribute('s'))] && Number(raw) >= 1 ? serialDay(Number(raw), from1904) : Number(raw);
      }
      if (y < 100000) rows[y] = Array.from(out, v => v ?? '');
    }
    return { name: sh.getAttribute('name'), rows: Array.from(rows, r => r || []) };
  });
}

function readCsv(bytes) {
  let t;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) t = new TextDecoder('utf-16le').decode(bytes);
  else { t = new TextDecoder().decode(bytes); if (t.includes('\ufffd')) t = new TextDecoder('windows-1252').decode(bytes); }
  t = t.replace(/^\ufeff/, '');
  const line = t.split(/\r?\n/).find(x => x.trim()) || '', sep = [',', '\t', ';'].map(c => [c, line.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[]]; let v = '', quoted = false;
  const end = () => { rows.at(-1).push(v.trim()); v = ''; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') v += c; else if (t[i + 1] === '"') { v += c; i++; } else quoted = false; }
    else if (c === '"' && !v.trim()) { v = ''; quoted = true; }
    else if (c === sep) end();
    else if (c === '\n') { end(); rows.push([]); }
    else if (c !== '\r') v += c;
  }
  end();
  return [{ name: 'File', rows }];
}
async function readSheets(file) {
  if (file.size > 30e6) throw new Error('That file is over 30 MB. Save just the part you need as a new file.');
  const bytes = new Uint8Array(await readFile(file, 'readAsArrayBuffer'));
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('That is an older Excel file, or one with a password. Open it in Excel, save it as .xlsx or .csv, and upload that.');
  if (/^%PDF/.test(String.fromCharCode(...bytes.slice(0, 4)))) throw new Error('That is a PDF. Save the report as Excel or CSV and upload that.');
  return readCsv(bytes);
}

const XLSX = [{ name: 'Excel spreadsheet', extensions: ['xlsx'] }];
// Asks where to save a spreadsheet. Resolves true once it's saved, false if the person cancelled.
async function saveSheet(name, sheets) {
  try { return await window.store.saveFile(name.replace(/[<>:"/\\|?*]/g, ' ') + '.xlsx', writeXlsx(sheets), XLSX); }
  catch (e) { note('Could not save the spreadsheet: ' + (e?.message || e)); return false; }
}
