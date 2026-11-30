// Spreadsheet export and import. Reads CSV and Excel files, including workbooks exported by the
// ryanbarnal.com farm tracker (Expenses and Income sheets), and writes Excel and CSV.
import { readSpreadsheet, toIsoDate, toNumber } from './lib/sheet-reader.js';
import { writeXlsx } from './lib/xlsx-writer.js';
import { splitCostCenter } from './lists.js';
import { currencySymbol } from './format.js';
import { t } from './i18n.js';

const safe = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : v); // no formula injection

export const FIELDS = [
  { id: 'date', label: 'Date', guess: /date|day|petsa/i, required: true },
  { id: 'type', label: 'Cost or income', guess: /^type$|kind|in\s*\/\s*out/i },
  { id: 'crop', label: 'Crop or animal group', guess: /crop|cost cent|enterprise|animal|field|block|source/i, required: true },
  { id: 'cycle', label: 'Cycle or season', guess: /cycle|season|batch|planted/i },
  { id: 'category', label: 'Category', guess: /^category|income type|^type of/i },
  { id: 'sub', label: 'Item', guess: /sub.?cat|item/i },
  { id: 'description', label: 'Description', guess: /desc|particular|detail|memo/i },
  { id: 'quantity', label: 'Quantity', guess: /qty|quantity/i },
  { id: 'unit', label: 'Unit', guess: /^unit$|uom/i },
  { id: 'unitPrice', label: 'Unit price', guess: /unit price|price|rate/i },
  { id: 'amount', label: 'Amount', guess: /amount|total|cost|value|debit|credit/i, required: true },
  { id: 'payment', label: 'Payment', guess: /payment|mode|method/i },
  { id: 'source', label: 'Paid from', guess: /paid from|fund/i },
  { id: 'party', label: 'Paid to or sold to', guess: /paid to|supplier|vendor|buyer|customer|received from|party/i },
  { id: 'notes', label: 'Notes', guess: /note|remark|comment/i },
];

export async function readBook(file) {
  return readSpreadsheet(file);
}

/** Recognises the old tracker's workbook and returns records, or null. */
export function fromTrackerWorkbook(book) {
  const ex = book.sheets.find((s) => /^expenses$/i.test(s.name));
  const inc = book.sheets.find((s) => /^income$/i.test(s.name));
  if (!ex && !inc) return null;
  const out = [];
  const read = (sheet, type) => {
    if (!sheet) return;
    const h = sheet.rows[0].map((x) => String(x || '').toLowerCase().trim());
    const col = (re) => h.findIndex((x) => re.test(x));
    const c = {
      date: col(/^date/), center: col(/crop/), category: col(/category|income type/), sub: col(/sub-?category/), description: col(/description/),
      amount: col(/^amount/), payment: col(/payment/), source: col(/paid from/), party: col(/paid to|received from/), notes: col(/^notes/),
      quantity: col(/quantity/), unit: col(/^unit$/), unitPrice: col(/unit price/),
    };
    if (c.category === c.sub) c.category = col(/^category|income type/);
    for (const row of sheet.rows.slice(1)) {
      const g = (k) => (c[k] >= 0 ? row[c[k]] : '');
      const date = toIsoDate(g('date'));
      if (!date || g('amount') === '' || g('amount') == null) continue;
      const { crop, cycle } = splitCostCenter(g('center'));
      out.push({
        type, date, crop: crop || 'Farm-wide', cycle, category: String(g('category') || ''), sub: String(g('sub') || ''),
        description: String(g('description') || ''), amount: Math.abs(toNumber(g('amount'))), payment: String(g('payment') || ''),
        source: String(g('source') || ''), party: String(g('party') || ''), notes: String(g('notes') || ''),
        quantity: g('quantity') === '' ? null : toNumber(g('quantity')), unit: String(g('unit') || ''), unitPrice: g('unitPrice') === '' ? null : toNumber(g('unitPrice')),
      });
    }
  };
  read(ex, 'expense');
  read(inc, 'income');
  return out;
}

export function findHeaderRow(rows) {
  let best = 0, bestScore = -1;
  rows.slice(0, 15).forEach((r, i) => {
    const score = r.filter((c) => typeof c === 'string' && FIELDS.some((f) => f.guess.test(c))).length;
    if (score > bestScore) [best, bestScore] = [i, score];
  });
  return best;
}

export function guessMapping(header) {
  const map = {};
  const used = new Set();
  for (const f of FIELDS) {
    const i = header.findIndex((h, j) => !used.has(j) && f.guess.test(String(h || '')));
    if (i >= 0) {
      map[f.id] = i;
      used.add(i);
    }
  }
  return map;
}

/** Turns spreadsheet rows into records using a column map. Negative amounts count as costs when no type column. */
export function rowsToRecords(rows, map, { defaultType = 'expense', defaultCrop = 'Farm-wide' } = {}) {
  const out = [];
  const bad = [];
  rows.forEach((row, i) => {
    const g = (k) => (map[k] != null && map[k] !== '' ? row[map[k]] : '');
    if (row.every((c) => c === '' || c == null)) return;
    const date = toIsoDate(g('date'));
    let amount = toNumber(g('amount'));
    let type = defaultType;
    const tv = String(g('type') || '').toLowerCase();
    if (tv) type = /inc|sale|sold|in\b|revenue|credit/.test(tv) ? 'income' : 'expense';
    else if (amount < 0) type = 'expense';
    if (!date || isNaN(amount)) return bad.push(i + 1);
    const center = splitCostCenter(g('crop'));
    out.push({
      type, date, crop: center.crop || defaultCrop, cycle: String(g('cycle') || center.cycle || ''), category: String(g('category') || (type === 'income' ? 'Other income' : 'Uncategorised')),
      sub: String(g('sub') || ''), description: String(g('description') || ''), amount: Math.abs(amount),
      quantity: g('quantity') === '' ? null : toNumber(g('quantity')), unit: String(g('unit') || ''), unitPrice: g('unitPrice') === '' ? null : toNumber(g('unitPrice')),
      payment: String(g('payment') || ''), source: String(g('source') || ''), party: String(g('party') || ''), notes: String(g('notes') || ''),
    });
  });
  return { out, bad };
}

/** Excel workbook with Costs and Income sheets, in the same layout the old tracker used (so it imports back). */
export async function recordsWorkbook(records) {
  const cur = currencySymbol();
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const center = (r) => (r.cycle ? `${r.crop} – ${r.cycle}` : r.crop);
  const blob = writeXlsx(
    [
      {
        name: 'Expenses',
        columns: [['Date', 'date', 12], ['Crop / Cost Center', 'text', 26], ['Category', 'text', 22], ['Sub-category', 'text', 22], ['Description', 'text', 40], [`Amount (${cur})`, 'money', 13], ['Payment Mode', 'text', 14], ['Paid From', 'text', 14], ['Paid To', 'text', 18], ['Notes', 'text', 30], ['Quantity', 'number', 10], ['Unit', 'text', 9], [`Unit Price (${cur})`, 'money', 13]].map(([header, type, width]) => ({ header, type, width })),
        rows: sorted.filter((r) => r.type === 'expense').map((r) => [r.date, center(r), r.category, r.sub, r.description, r.amount, r.payment, r.source, r.party, r.notes, r.quantity, r.unit, r.unitPrice]),
      },
      {
        name: 'Income',
        columns: [['Date', 'date', 12], ['Crop / Source', 'text', 26], ['Income Type', 'text', 18], ['Description', 'text', 40], ['Quantity', 'number', 10], ['Unit', 'text', 9], [`Unit Price (${cur})`, 'money', 13], [`Amount (${cur})`, 'money', 13], ['Received From / Via', 'text', 20], ['Notes', 'text', 30]].map(([header, type, width]) => ({ header, type, width })),
        rows: sorted.filter((r) => r.type === 'income').map((r) => [r.date, center(r), r.category, r.description, r.quantity, r.unit, r.unitPrice, r.amount, r.party, r.notes]),
      },
    ].map((s) => ({ ...s, rows: s.rows.map((r) => r.map((v) => (v == null ? '' : safe(v)))) })),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

/** A simple workbook from a header row and rows (for reports). */
export async function tableWorkbook(sheets) {
  const blob = writeXlsx(sheets.map((s) => ({ name: s.name, columns: s.columns, rows: s.rows.map((r) => r.map((v) => (v == null ? '' : safe(v)))) })));
  return new Uint8Array(await blob.arrayBuffer());
}

export function recordsCsv(records) {
  const head = ['Date', 'Type', 'Crop or animal group', 'Cycle', 'Category', 'Item', 'Description', 'Quantity', 'Unit', 'Unit price', 'Amount', 'Payment', 'Paid from', 'Party', 'Notes'];
  const q = (v) => {
    const s = String(safe(v ?? ''));
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [...records].sort((a, b) => a.date.localeCompare(b.date)).map((r) => [r.date, r.type === 'income' ? t('Income') : t('Cost'), r.crop, r.cycle, r.category, r.sub, r.description, r.quantity, r.unit, r.unitPrice, r.amount, r.payment, r.source, r.party, r.notes]);
  return '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
}
