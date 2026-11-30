// Crops and animal groups: profit per cycle or batch, per area and per head.
import { esc, icon, options, prefs, dialog, formData, toast } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, percent, number, areaLabel, areaUnit, toAreaUnit } from '../format.js';
import { periods, inPeriod, summarise } from '../summary.js';
import { KINDS, IDEAS, guessKind } from '../lists.js';
import { periodPicker, kpi } from './dashboard.js';
import { editRecord } from './record-form.js';
import { monthChart, chartLegend, fillMonths } from './charts.js';

export default function crops(el, arg) {
  if (arg) return detail(el, decodeURIComponent(arg));
  const { farm, records, canEdit } = store.state;
  const ps = periods(records, farm.yearStart);
  const pv = ps.find((p) => p.value === prefs.get('period:crops')) || ps.find((p) => p.value === 'all');
  const s = summarise(inPeriod(records, pv), farm);
  const byName = new Map(s.crops.map((c) => [c.crop, c]));
  const names = farm.lists.crops.filter((c) => c.kind !== 'shared').map((c) => c.name);
  const unit = areaLabel();

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Crops and animals'))}</h1><p>${esc(t('Profit for each crop and animal group, after its share of farm-wide costs.'))}</p></div>
      <div class="actions">${periodPicker('c-period', ps, pv.value)}${canEdit ? `<button class="btn primary" data-new>${icon('plus')}${esc(t('Add crop or animals'))}</button>` : ''}</div>
    </div>
    ${names.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${esc(t('Name'))}</th><th class="hide-sm">${esc(t('Kind'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Own costs'))}</th><th class="num hide-sm">${esc(t('Share of farm-wide'))}</th><th class="num">${esc(t('Profit'))}</th><th class="num hide-sm">${esc(t('Per {u} or head', { u: unit }))}</th></tr></thead>
      <tbody>${names.map((n) => {
        const c = byName.get(n) || { income: 0, direct: 0, sharedShare: 0, profitAfter: 0 };
        const k = farm.lists.crops.find((x) => x.name === n)?.kind;
        const per = Number.isFinite(c.perArea) ? `${money(c.perArea)} / ${unit}` : Number.isFinite(c.perHead) ? `${money(c.perHead)} / ${t('head')}` : '—';
        return `<tr class="click" data-crop="${esc(n)}"><td>${esc(n)}</td><td class="hide-sm muted">${esc(t(KINDS[k] || ''))}</td><td class="num">${money(c.income)}</td><td class="num">${money(c.direct)}</td><td class="num hide-sm">${money(c.sharedShare)}</td><td class="num ${c.profitAfter < 0 ? 'neg' : ''}">${money(c.profitAfter)}</td><td class="num hide-sm">${per}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td>${esc(t('All'))}</td><td class="hide-sm"></td><td class="num">${money(s.crops.reduce((a, c) => a + c.income, 0))}</td><td class="num">${money(s.direct)}</td><td class="num hide-sm">${money(s.shared)}</td><td class="num">${money(s.profit)}</td><td class="hide-sm"></td></tr></tfoot>
    </table></div>` : `<div class="empty"><h2>${esc(t('Add your crops and animals'))}</h2><p>${esc(t('List what you grow and raise. Records you add are grouped under them.'))}</p></div>`}
    <p class="small muted" style="margin-top:10px">${esc(t('Farm-wide costs (fuel, vehicle, buildings, water) are shared out in proportion to each one\'s own costs.'))}</p>`;

  el.querySelector('#c-period').addEventListener('change', (e) => {
    prefs.set('period:crops', e.target.value);
    crops(el);
  });
  el.querySelector('[data-new]')?.addEventListener('click', () => editCrop());
  el.querySelectorAll('[data-crop]').forEach((tr) => tr.addEventListener('click', () => (location.hash = '#/crops/' + encodeURIComponent(tr.dataset.crop))));
}

function detail(el, name) {
  const { farm, records, canEdit } = store.state;
  const info = farm.lists.crops.find((c) => c.name === name) || { name, kind: guessKind(name) };
  const a = farm.areas[name] || {};
  const mine = records.filter((r) => r.crop === name);
  const s = summarise(records, farm);
  const c = s.crops.find((x) => x.crop === name) || { income: 0, direct: 0, sharedShare: 0, profitAfter: 0, capital: 0 };
  const centers = s.centers.filter((x) => x.crop === name);
  const own = summarise(mine, farm);
  const cycleWord = info.kind === 'livestock' ? t('Batch') : info.kind === 'perennial' ? t('Year planted') : t('Cycle or season');
  const unit = areaLabel();

  el.innerHTML = `
    <div class="page-head">
      <div><p class="small"><a href="#/crops" class="muted">${esc(t('Crops and animals'))}</a></p><h1>${esc(name)}</h1>
        <p>${esc(t(KINDS[info.kind] || ''))}${a.area ? ' · ' + esc(number(toAreaUnit(a.area, a.unit || 'ha'))) + ' ' + esc(unit) : ''}${a.head ? ' · ' + esc(a.head) + ' ' + esc(t('head')) : ''}</p></div>
      <div class="actions">${canEdit ? `<button class="btn" data-edit>${icon('edit')}${esc(t('Edit'))}</button><button class="btn primary" data-add>${icon('plus')}${esc(t('Add record'))}</button>` : ''}</div>
    </div>
    <div class="kpis">
      ${kpi(t('Income'), money(c.income))}
      ${kpi(t('Own costs'), money(c.direct))}
      ${kpi(t('Share of farm-wide'), money(c.sharedShare))}
      ${kpi(t('Profit'), money(c.profitAfter), Number.isFinite(c.perArea) ? esc(`${money(c.perArea)} / ${unit}`) : Number.isFinite(c.perHead) ? esc(`${money(c.perHead)} / ${t('head')}`) : '', c.profitAfter < 0 ? 'neg' : '')}
      ${c.capital ? kpi(t('Investments'), money(c.capital)) : ''}
    </div>
    <div class="section"><header><h2>${esc(t('By {x}', { x: cycleWord.toLowerCase() }))}</h2></header>
      ${centers.length ? `<div class="table-wrap"><table><thead><tr><th>${esc(cycleWord)}</th><th class="num">${esc(t('Records'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Own costs'))}</th><th class="num">${esc(t('Profit'))}</th><th class="num hide-sm">${esc(t('Margin'))}</th></tr></thead>
      <tbody>${centers.sort((x, y) => String(y.cycle).localeCompare(String(x.cycle))).map((x) => `<tr class="click" data-cycle="${esc(x.cycle)}"><td>${esc(x.cycle || t('(none)'))}</td><td class="num">${x.count}</td><td class="num">${money(x.income)}</td><td class="num">${money(x.direct)}</td><td class="num ${x.profit < 0 ? 'neg' : ''}">${money(x.profit)}</td><td class="num hide-sm">${percent(x.margin)}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="muted">${esc(t('No records yet.'))}</p>`}
    </div>
    <div class="section cols">
      <div class="card"><header style="display:flex;justify-content:space-between;margin-bottom:8px"><h2>${esc(t('By month'))}</h2>${chartLegend()}</header>${monthChart(fillMonths(own.months)) || `<p class="muted">${esc(t('No records yet.'))}</p>`}</div>
      <div class="card"><h2 style="margin-bottom:8px">${esc(t('Where the money went'))}</h2>
        ${own.costCategories.length ? `<table><tbody>${own.costCategories.map((k) => `<tr><td>${esc(k.name)}</td><td class="num">${money(k.amount)}</td><td style="width:35%"><div class="bar"><i style="width:${(k.amount / (own.costCategories[0].amount || 1)) * 100}%"></i></div></td></tr>`).join('')}</tbody></table>` : `<p class="muted">${esc(t('No costs yet.'))}</p>`}
      </div>
    </div>`;

  el.querySelector('[data-edit]')?.addEventListener('click', () => editCrop(info));
  el.querySelector('[data-add]')?.addEventListener('click', () => editRecord(null, { crop: name }));
  el.querySelectorAll('[data-cycle]').forEach((tr) =>
    tr.addEventListener('click', () => {
      prefs.set('rf', { crop: name, q: tr.dataset.cycle, period: 'all' });
      location.hash = '#/records';
    }),
  );
}

export async function editCrop(info = null) {
  const farm = store.state.farm;
  const a = info ? farm.areas[info.name] || {} : {};
  const ideas = IDEAS.flatMap(([, xs]) => xs);
  const isNew = !info;
  await dialog({
    title: isNew ? t('Add crop or animals') : t('Edit {name}', { name: info.name }),
    body: `<div class="grid">
      <label class="field wide"><span>${esc(t('Name'))}</span><input name="name" required list="dl-ideas" value="${esc(info?.name || '')}" placeholder="${esc(t('Rice, Goats, Mango…'))}" autocomplete="off"></label>
      <label class="field wide"><span>${esc(t('Kind'))}</span><select name="kind">${options(Object.entries(KINDS).map(([value, label]) => ({ value, label: t(label) })), info?.kind || 'cycle')}</select></label>
      <label class="field"><span>${esc(t('Area'))}</span><input name="area" inputmode="decimal" value="${a.area ?? ''}"></label>
      <label class="field"><span>${esc(t('Area unit'))}</span><select name="unit">${options([{ value: 'ha', label: t('hectares') }, { value: 'acre', label: t('acres') }, { value: 'm2', label: 'm²' }], a.unit || areaUnit())}</select></label>
      <label class="field"><span>${esc(t('Number of animals'))}</span><input name="head" inputmode="numeric" value="${a.head ?? ''}"></label>
      <label class="field wide"><span>${esc(t('Note'))}</span><input name="note" value="${esc(info?.note || '')}"></label>
      </div><p class="small muted" style="margin-top:8px">${esc(t('Area or number of animals is optional. With it, reports show profit per area or per head.'))}</p>
      <datalist id="dl-ideas">${ideas.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`,
    onOpen(form) {
      if (isNew) form.elements.name.addEventListener('change', () => (form.elements.kind.value = guessKind(form.elements.name.value)));
    },
    async onOk(form) {
      const d = formData(form);
      const name = d.name.trim();
      if (!name) return t('Enter a name.');
      if ((isNew || name !== info.name) && farm.lists.crops.some((c) => c.name.toLowerCase() === name.toLowerCase())) return t('There is already one with that name.');
      if (!isNew && name !== info.name) await store.renameEverywhere('crop', info.name, name);
      await store.updateFarm((f) => {
        const entry = { name, kind: d.kind, note: d.note.trim() };
        const i = f.lists.crops.findIndex((c) => c.name === info?.name);
        if (i >= 0) f.lists.crops[i] = entry;
        else f.lists.crops.push(entry);
        if (info && info.name !== name) delete f.areas[info.name];
        f.areas[name] = { area: d.area === '' ? null : Number(d.area), unit: d.unit, head: d.head === '' ? null : Number(d.head) };
      });
      toast(t('Saved'));
      if (!isNew && name !== info.name) location.hash = '#/crops/' + encodeURIComponent(name);
      return true;
    },
  });
}
