// Reads Excel (.xlsx) and CSV files in the browser, with no outside libraries.
// Returns { sheets: [{ name, rows: [[cell, ...], ...] }] }. Nothing is uploaded.

export async function readSpreadsheet(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type === 'text/csv') {
    return { sheets: [{ name: file.name, rows: parseCsv(await file.text()) }] };
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xlsm')) return readXlsx(await file.arrayBuffer());
  if (name.endsWith('.xls')) throw new Error('This is an old Excel (.xls) file. In Excel, choose File → Save As → Excel Workbook (.xlsx), then import again.');
  throw new Error('Choose an Excel (.xlsx) or CSV file.');
}

// ---------- CSV ----------
export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  // Blank rows are kept so row numbers match the spreadsheet.
  while (rows.length && !rows[rows.length - 1].some(c => String(c).trim() !== '')) rows.pop();
  return rows;
}

// ---------- XLSX (a zip of XML files) ----------
async function unzip(buf) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('This file is not a valid Excel workbook.');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const fname = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    const lNameLen = v.getUint16(local + 26, true), lExtra = v.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtra;
    files[fname] = { method, data: new Uint8Array(buf, start, csize) };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return async path => {
    const f = files[path];
    if (!f) return null;
    if (f.method === 0) return dec.decode(f.data);
    if (f.method !== 8) throw new Error('This workbook uses an unsupported compression.');
    const stream = new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  };
}
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const colIndex = ref => {
  const letters = (ref.match(/^[A-Z]+/) || ['A'])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function readXlsx(buf) {
  const get = await unzip(buf);
  const wb = await get('xl/workbook.xml');
  if (!wb) throw new Error('This file is not a valid Excel workbook.');
  const relsText = await get('xl/_rels/workbook.xml.rels');
  const rels = {};
  if (relsText) for (const r of xml(relsText).getElementsByTagName('Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
  const ssText = await get('xl/sharedStrings.xml');
  const shared = ssText ? [...xml(ssText).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  const sheets = [];
  for (const s of xml(wb).getElementsByTagName('sheet')) {
    const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = rels[rid] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const text = await get(target);
    if (!text) continue;
    const rows = [];
    for (const r of xml(text).getElementsByTagName('row')) {
      const out = [];
      // Keep row numbers the same as in Excel, even with blank rows between.
      const rn = Number(r.getAttribute('r')) || rows.length + 1;
      while (rows.length < rn - 1) rows.push([]);
      for (const c of r.getElementsByTagName('c')) {
        const t = c.getAttribute('t');
        const vEl = c.getElementsByTagName('v')[0];
        let val = vEl ? vEl.textContent : '';
        if (t === 's') val = shared[Number(val)] ?? '';
        else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map(x => x.textContent).join('');
        else if (t === 'b') val = val === '1' ? 'TRUE' : 'FALSE';
        else if ((!t || t === 'n') && val !== '') val = Number(val);
        out[colIndex(c.getAttribute('r') || '')] = val;
      }
      for (let i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = '';
      rows.push(out);
    }
    while (rows.length && !rows[rows.length - 1].some(x => String(x).trim() !== '')) rows.pop();
    sheets.push({ name: s.getAttribute('name') || `Sheet ${sheets.length + 1}`, rows });
  }
  if (!sheets.length) throw new Error('No sheets were found in this workbook.');
  return { sheets };
}

// ---------- Helpers for the importer ----------
// Turns Excel serial numbers and common written dates into YYYY-MM-DD.
export function toIsoDate(v, monthFirst = true) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number' || /^\d{4,5}(\.\d+)?$/.test(String(v).trim())) {
    const n = Number(v);
    if (n > 20000 && n < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
      return d.toISOString().slice(0, 10);
    }
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    let y = +m[3]; if (y < 100) y += 2000;
    return monthFirst ? iso(y, +m[1], +m[2]) : iso(y, +m[2], +m[1]);
  }
  const t = Date.parse(s);
  if (!isNaN(t)) { const d = new Date(t); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
  return '';
}
function iso(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return '';
  return dt.toISOString().slice(0, 10);
}
export function toNumber(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim();
  if (!s) return NaN;
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-');
  s = s.replace(/[^\d.,]/g, '');
  if (/,\d{1,2}$/.test(s) && !s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return isNaN(n) ? NaN : neg ? -n : n;
}
