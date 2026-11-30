import { esc, icon, options, prefs, saveFile, pickFile, dialog, toast, sum, today } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, date } from '../format.js';
import { classify } from '../lists.js';
import { periods, inPeriod } from '../summary.js';
import { editRecord } from './record-form.js';
import { periodPicker } from './dashboard.js';
import { readBook, fromTrackerWorkbook, findHeaderRow, guessMapping, rowsToRecords, recordsWorkbook, recordsCsv, FIELDS } from '../transfer.js';

const KIND_LABEL = { income: 'Income', direct: 'Crop or animal cost', shared: 'Farm-wide cost', capital: 'Investment' };
let shown = 100;

export default function records(el) {
  const { farm, records: all, canEdit } = store.state;
  const f = prefs.get('rf', {});
  const ps = periods(all, farm.yearStart);
  const pv = ps.find((p) => p.value === f.period) || ps.find((p) => p.value === 'all');
  const q = (f.q || '').toLowerCase();
  let list = inPeriod(all, pv).filter(
    (r) =>
      (!f.crop || r.crop === f.crop) &&
      (!f.kind || classify(farm.lists, r) === f.kind) &&
      (!f.cat || r.category === f.cat) &&
      (!q || [r.description, r.category, r.sub, r.crop, r.cycle, r.party, r.notes].join(' ').toLowerCase().includes(q)),
  );
  list.sort((a, b) => b.date.localeCompare(a.date) || b.updated - a.updated);
  const inc = sum(list.filter((r) => r.type === 'income'), (r) => r.amount);
  const out = sum(list.filter((r) => r.type !== 'income'), (r) => r.amount);
  const crops = [...new Set(all.map((r) => r.crop))].sort();
  const cats = [...new Set(all.map((r) => r.category))].filter(Boolean).sort();

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Records'))}</h1><p>${esc(t('Every cost and sale on {farm}.', { farm: farm.name }))}</p></div>
      <div class="actions">
        ${canEdit ? `<button class="btn" data-import>${icon('upload')}<span class="hide-sm">${esc(t('Import'))}</span></button>` : ''}
        <button class="btn" data-export>${icon('download')}<span class="hide-sm">${esc(t('Export'))}</span></button>
        ${canEdit ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('Add record'))}</button>` : ''}
      </div>
    </div>
    <div class="filters">
      <label class="search">${icon('search', 16)}<input type="search" id="rf-q" placeholder="${esc(t('Search'))}" value="${esc(f.q || '')}"></label>
      ${periodPicker('rf-period', ps, pv.value)}
      <select id="rf-crop" aria-label="${esc(t('Crop or animal group'))}">${options(crops, f.crop, t('All crops and animals'))}</select>
      <select id="rf-kind" aria-label="${esc(t('Kind'))}">${options(Object.entries(KIND_LABEL).map(([value, l]) => ({ value, label: t(l) })), f.kind, t('All kinds'))}</select>
      <select id="rf-cat" aria-label="${esc(t('Category'))}">${options(cats, f.cat, t('All categories'))}</select>
    </div>
    <p class="small muted">${esc(t('{n} records', { n: list.length }))} · ${esc(t('Income'))} <b class="pos">${money(inc)}</b> · ${esc(t('Spending'))} <b>${money(out)}</b></p>
    ${list.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${esc(t('Date'))}</th><th>${esc(t('Description'))}</th><th class="hide-sm">${esc(t('Crop or animal'))}</th><th class="hide-sm">${esc(t('Category'))}</th><th class="num">${esc(t('Amount'))}</th></tr></thead>
      <tbody>${list.slice(0, shown).map((r) => {
        const k = classify(farm.lists, r);
        return `<tr class="click" data-id="${r.id}">
          <td class="num" style="text-align:left">${esc(date(r.date))}</td>
          <td>${esc(r.description || r.sub || r.category)}${r.quantity ? `<span class="sub">${esc(r.quantity)} ${esc(r.unit)}${r.unitPrice ? ' × ' + money(r.unitPrice) : ''}</span>` : ''}</td>
          <td class="hide-sm">${esc(r.crop)}${r.cycle ? `<span class="sub">${esc(r.cycle)}</span>` : ''}</td>
          <td class="hide-sm">${esc(r.category)}${k === 'capital' ? ` <span class="tag">${esc(t('Investment'))}</span>` : ''}</td>
          <td class="num ${r.type === 'income' ? 'pos' : ''}">${r.type === 'income' ? '+' : '−'}${money(r.amount)}</td></tr>`;
      }).join('')}</tbody></table></div>
      ${list.length > shown ? `<div class="more"><button class="btn" data-more>${esc(t('Show more'))}</button></div>` : ''}`
      : `<div class="empty"><h2>${esc(all.length ? t('No records match') : t('No records yet'))}</h2><p>${esc(all.length ? t('Try another period or clear the filters.') : t('Add your first cost or sale, or import a spreadsheet.'))}</p></div>`}`;

  const setF = (k, v) => {
    prefs.set('rf', { ...prefs.get('rf', {}), [k]: v });
    shown = 100;
    records(el);
  };
  el.querySelector('#rf-period').addEventListener('change', (e) => setF('period', e.target.value));
  el.querySelector('#rf-crop').addEventListener('change', (e) => setF('crop', e.target.value));
  el.querySelector('#rf-kind').addEventListener('change', (e) => setF('kind', e.target.value));
  el.querySelector('#rf-cat').addEventListener('change', (e) => setF('cat', e.target.value));
  let timer;
  el.querySelector('#rf-q').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      setF('q', e.target.value);
      const i = el.querySelector('#rf-q');
      i.focus();
      i.setSelectionRange(i.value.length, i.value.length);
    }, 250);
  });
  el.querySelector('[data-more]')?.addEventListener('click', () => {
    shown += 200;
    records(el);
  });
  el.querySelector('[data-add]')?.addEventListener('click', () => editRecord(null, f.crop ? { crop: f.crop } : {}));
  el.querySelectorAll('[data-id]').forEach((tr) => tr.addEventListener('click', () => editRecord(all.find((r) => r.id === tr.dataset.id))));
  el.querySelector('[data-export]').addEventListener('click', () => exportDialog(list));
  el.querySelector('[data-import]')?.addEventListener('click', importFlow);
}

async function exportDialog(list) {
  const farm = store.state.farm;
  const base = `${farm.name.replace(/[^\w-]+/g, '-')}-records-${today()}`;
  await dialog({
    title: t('Export records'),
    body: `<p>${esc(t('Exports the {n} records shown with the current filters.', { n: list.length }))}</p>
      <div class="actions" style="margin-top:12px"><button type="button" class="btn" data-x="xlsx">${icon('download')}Excel (.xlsx)</button><button type="button" class="btn" data-x="csv">${icon('download')}CSV</button></div>`,
    ok: null,
    cancel: t('Close'),
    onOpen(form, dlg) {
      form.querySelector('[data-x="xlsx"]').addEventListener('click', async () => {
        if (await saveFile(base + '.xlsx', await recordsWorkbook(list))) toast(t('Exported'));
        dlg.close();
      });
      form.querySelector('[data-x="csv"]').addEventListener('click', async () => {
        if (await saveFile(base + '.csv', recordsCsv(list), 'text/csv')) toast(t('Exported'));
        dlg.close();
      });
    },
  });
}

async function importFlow() {
  const file = await pickFile('.xlsx,.xlsm,.csv,.txt');
  if (!file) return;
  let book;
  try {
    book = await readBook(file);
  } catch (e) {
    return toast(e.message, 5000);
  }
  const tracker = fromTrackerWorkbook(book);
  if (tracker) {
    const ok = await dialog({
      title: t('Import farm tracker workbook'),
      body: `<p>${esc(t('This looks like a workbook from the ryanbarnal.com farm tracker.'))}</p><p><b>${esc(t('{n} records', { n: tracker.length }))}</b> · ${esc(t('{a} costs, {b} income', { a: tracker.filter((r) => r.type === 'expense').length, b: tracker.filter((r) => r.type === 'income').length }))}</p>`,
      ok: t('Import'),
      onOk: () => true,
    });
    if (ok) toast(t('{n} records imported', { n: await store.addRecords(tracker) }));
    return;
  }

  let sheetIdx = 0;
  const render = (form) => {
    const rows = book.sheets[sheetIdx].rows;
    const hr = Number(form?.elements.header?.value ?? findHeaderRow(rows));
    const header = rows[hr] || [];
    const map = guessMapping(header);
    const cols = header.map((h, i) => ({ value: i, label: `${String.fromCharCode(65 + (i % 26))} · ${h || ''}` }));
    return `
      ${book.sheets.length > 1 ? `<label class="field"><span>${esc(t('Sheet'))}</span><select name="sheet">${options(book.sheets.map((s, i) => ({ value: i, label: `${s.name} (${s.rows.length})` })), sheetIdx)}</select></label>` : ''}
      <label class="field" style="margin-top:10px"><span>${esc(t('Header row'))}</span><input name="header" type="number" min="0" value="${hr}"></label>
      <p class="small muted" style="margin:12px 0 8px">${esc(t('Match each field to a column. Rows without a date or amount are skipped.'))}</p>
      <div class="grid">${FIELDS.map((f) => `<label class="field"><span>${esc(t(f.label))}${f.required ? ' *' : ''}</span><select name="map_${f.id}">${options(cols, map[f.id], '—')}</select></label>`).join('')}</div>
      <div class="grid" style="margin-top:12px">
        <label class="field"><span>${esc(t('When there is no Cost or income column'))}</span><select name="defType">${options([{ value: 'expense', label: t('Treat rows as costs') }, { value: 'income', label: t('Treat rows as income') }], 'expense')}</select></label>
      </div>`;
  };
  await dialog({
    title: t('Import from spreadsheet'),
    body: `<div data-mapper>${render()}</div>`,
    ok: t('Import'),
    wide: true,
    onOpen(form) {
      form.addEventListener('change', (e) => {
        if (e.target.name === 'sheet') {
          sheetIdx = Number(e.target.value);
          form.querySelector('[data-mapper]').innerHTML = render();
        } else if (e.target.name === 'header') form.querySelector('[data-mapper]').innerHTML = render(form);
      });
    },
    async onOk(form) {
      const fd = new FormData(form);
      const map = {};
      for (const f of FIELDS) map[f.id] = fd.get('map_' + f.id);
      if (map.date === '' || map.amount === '') return t('Choose the Date and Amount columns.');
      const rows = book.sheets[sheetIdx].rows.slice(Number(fd.get('header')) + 1);
      const { out, bad } = rowsToRecords(rows, map, { defaultType: fd.get('defType') });
      if (!out.length) return t('No rows could be read. Check the column choices.');
      const n = await store.addRecords(out);
      toast(t('{n} records imported', { n }) + (bad.length ? ' · ' + t('{n} skipped', { n: bad.length }) : ''), 5000);
      return true;
    },
  });
}
