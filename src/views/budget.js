// Budgets: planned spending for a year, by crop/animal group, cycle and category, against what was spent.
import { esc, icon, options, prefs, dialog, formData, toast, uid, confirmDialog, sum } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, percent, currencySymbol } from '../format.js';
import { budgetVsActual } from '../summary.js';
import { kpi } from './dashboard.js';

export default function budget(el) {
  const { farm, records, canEdit } = store.state;
  const now = new Date().getFullYear();
  const years = [...new Set([now + 1, now, ...records.map((r) => Number(r.date.slice(0, 4))), ...farm.budgets.map((b) => Number(b.year))])].sort((a, b) => b - a);
  const year = Number(prefs.get('budget:year', now));
  const rows = budgetVsActual(records, farm, year);
  const planned = sum(rows, (r) => r.amount);
  const spent = sum(rows, (r) => r.actual);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Budget'))}</h1><p>${esc(t('Plan what to spend, then see how much is used.'))}</p></div>
      <div class="actions"><select id="b-year" aria-label="${esc(t('Year'))}">${options(years, year)}</select>
        ${canEdit && rows.length === 0 && farm.budgets.some((b) => Number(b.year) === year - 1) ? `<button class="btn" data-copy>${esc(t('Copy last year'))}</button>` : ''}
        ${canEdit ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('Add budget line'))}</button>` : ''}</div>
    </div>
    ${rows.length ? `<div class="kpis">${kpi(t('Planned'), money(planned))}${kpi(t('Spent'), money(spent), esc(percent(planned ? spent / planned : NaN)))}${kpi(t('Left'), money(planned - spent), '', planned - spent < 0 ? 'neg' : '')}</div>
      <div class="section table-wrap"><table>
      <thead><tr><th>${esc(t('Budget line'))}</th><th class="num">${esc(t('Planned'))}</th><th class="num">${esc(t('Spent'))}</th><th class="num">${esc(t('Left'))}</th><th>${esc(t('Used'))}</th></tr></thead>
      <tbody>${rows.map((b) => `<tr class="click" data-id="${b.id}"><td>${esc(b.crop || t('Whole farm'))}${b.cycle ? ` · ${esc(b.cycle)}` : ''}<span class="sub">${esc(b.category || t('All categories'))}</span></td>
        <td class="num">${money(b.amount)}</td><td class="num">${money(b.actual)}</td><td class="num ${b.left < 0 ? 'neg' : ''}">${money(b.left)}</td>
        <td style="min-width:110px"><div class="bar ${b.used > 1 ? 'over' : ''}"><i style="width:${Math.min(100, (b.used || 0) * 100)}%"></i></div><span class="small muted">${percent(b.used)}</span></td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty"><h2>${esc(t('No budget for {y}', { y: year }))}</h2><p>${esc(t('Add a line for each crop, animal group or category you want to keep an eye on.'))}</p></div>`}`;

  el.querySelector('#b-year').addEventListener('change', (e) => {
    prefs.set('budget:year', e.target.value);
    budget(el);
  });
  el.querySelector('[data-add]')?.addEventListener('click', () => editLine({ year }));
  el.querySelector('[data-copy]')?.addEventListener('click', async () => {
    await store.updateFarm((f) => f.budgets.push(...f.budgets.filter((b) => Number(b.year) === year - 1).map((b) => ({ ...b, id: uid(), year }))));
    toast(t('Copied'));
  });
  el.querySelectorAll('[data-id]').forEach((tr) => tr.addEventListener('click', () => canEdit && editLine(farm.budgets.find((b) => b.id === tr.dataset.id))));
}

async function editLine(line) {
  const farm = store.state.farm;
  const isNew = !line.id;
  const crops = farm.lists.crops.map((c) => c.name);
  const cycles = [...new Set(store.state.records.filter((r) => !line.crop || r.crop === line.crop).map((r) => r.cycle))].filter(Boolean);
  await dialog({
    title: isNew ? t('Add budget line') : t('Edit budget line'),
    body: `<div class="grid">
      <label class="field"><span>${esc(t('Year'))}</span><input name="year" type="number" value="${esc(line.year)}" required></label>
      <label class="field"><span>${esc(t('Amount'))} (${esc(currencySymbol())})</span><input name="amount" inputmode="decimal" value="${line.amount ?? ''}" required></label>
      <label class="field"><span>${esc(t('Crop or animal group'))}</span><select name="crop">${options(crops, line.crop, t('Whole farm'))}</select></label>
      <label class="field"><span>${esc(t('Cycle or season'))}</span><input name="cycle" list="dl-bc" value="${esc(line.cycle || '')}" placeholder="${esc(t('Any'))}"></label>
      <label class="field wide"><span>${esc(t('Category'))}</span><select name="category">${options(farm.lists.categories.map((c) => c.name), line.category, t('All categories'))}</select></label>
    </div><datalist id="dl-bc">${cycles.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
    ${isNew ? '' : `<button type="button" class="btn danger sm" data-del style="margin-top:12px">${esc(t('Delete line'))}</button>`}`,
    onOpen(form, dlg) {
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!(await confirmDialog(t('Delete budget line?'), t('This cannot be undone.')))) return;
        await store.updateFarm((f) => (f.budgets = f.budgets.filter((b) => b.id !== line.id)));
        dlg.close();
        dlg.remove();
      });
    },
    async onOk(form) {
      const d = formData(form);
      if (!(Number(d.amount) > 0)) return t('Enter an amount above 0.');
      await store.updateFarm((f) => {
        const b = { id: line.id || uid(), year: Number(d.year), amount: Number(d.amount), crop: d.crop, cycle: d.cycle.trim(), category: d.category };
        const i = f.budgets.findIndex((x) => x.id === b.id);
        if (i >= 0) f.budgets[i] = b;
        else f.budgets.push(b);
      });
      prefs.set('budget:year', Number(d.year));
      return true;
    },
  });
}
