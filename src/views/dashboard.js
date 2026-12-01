import { esc, icon, prefs } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, percent, date } from '../format.js';
import { periods, inPeriod, summarise, budgetVsActual, onHand } from '../summary.js';
import { monthChart, chartLegend, fillMonths } from './charts.js';
import { editRecord } from './record-form.js';
import { addDemoFarm } from '../demo.js';
import { helpBar, bindHelp } from './help.js';
import { totals } from './farm-report.js';

export const kpi = (label, value, sub = '', cls = '') =>
  `<div class="kpi"><div class="label">${esc(label)}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;

export function periodPicker(id, list, value) {
  return `<select id="${id}" aria-label="${esc(t('Period'))}">${list.map((p) => `<option value="${p.value}"${p.value === value ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select>`;
}

export default function dashboard(el) {
  const { farm, records, canEdit } = store.state;
  const ps = periods(records, farm.yearStart);
  const pv = ps.find((p) => p.value === prefs.get('period:home')) || ps.find((p) => p.value === 'all');
  const recs = inPeriod(records, pv);
  const s = summarise(recs, farm);
  const tt = totals(recs, farm.lists);

  if (!records.length) {
    el.innerHTML = `<div class="page-head"><div><h1>${esc(farm.name)}</h1><p>${esc(t('Welcome to Uma Farm.'))}</p></div><div class="actions">${helpBar()}</div></div>
      <div class="empty"><h2>${esc(t('Start with your first record'))}</h2>
      <p>${esc(t('Add a cost or a sale. Uma Farm sorts it into running costs, investments and income, and works out profit per crop, animal group and season.'))}</p>
      ${canEdit ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('Add record'))}</button>` : ''}
      <p class="small" style="margin-top:14px"><a href="#/records">${esc(t('Or import a spreadsheet'))}</a> · <a href="#/settings">${esc(t('Set currency and units'))}</a>${canEdit ? ` · <button type="button" class="link" data-demo>${esc(t('Try a demo farm'))}</button>` : ''}</p></div>`;
    el.querySelector('[data-add]')?.addEventListener('click', () => editRecord());
    el.querySelector('[data-demo]')?.addEventListener('click', addDemoFarm);
    bindHelp(el);
    return;
  }

  const year = (pv.value.match(/^y(\d+)/) || [])[1] || new Date().getFullYear();
  const budgets = budgetVsActual(records, farm, year);
  const over = budgets.filter((b) => b.used > 0.9);
  const low = farm.stock.filter((i) => i.low != null && i.low !== '' && onHand(i) <= Number(i.low));
  const recent = [...records].sort((a, b) => (b.date + b.updated).localeCompare(a.date + a.updated)).slice(0, 6);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(farm.name)}</h1><p>${esc(t('{n} records in this period', { n: s.count }))}</p></div>
      <div class="actions">${helpBar()}${periodPicker('dash-period', ps, pv.value)}
        ${canEdit ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('Add record'))}</button>` : ''}</div>
    </div>
    <div class="kpis">
      ${kpi(t('Income'), money(s.income))}
      ${kpi(t('Running costs'), money(s.running), esc(t('Crops and animals {a} · Farm-wide {b}', { a: money(s.direct), b: money(s.shared) })))}
      ${kpi(t('Operating profit'), money(s.profit), esc(t('Margin {m}', { m: percent(s.margin) })), s.profit < 0 ? 'neg' : '')}
      ${kpi(t('Crop profit'), money(tt.cropProfit), esc(t('before farm-wide costs')), tt.cropProfit < 0 ? 'neg' : '')}
      ${tt.hasLivestock ? kpi(t('Livestock profit'), money(tt.livestockProfit), esc(t('before farm-wide costs')), tt.livestockProfit < 0 ? 'neg' : '') : ''}
      ${kpi(t('Investments'), money(s.capital), esc(t('Land, buildings, machinery, breeding stock')))}
      ${kpi(t('Cash result'), money(s.cash), esc(t('Income minus all spending')), s.cash < 0 ? 'neg' : '')}
    </div>
    <div class="section card">
      <header><h2>${esc(t('By month'))}</h2>${chartLegend()}</header>
      ${monthChart(fillMonths(s.months, pv.from, pv.to))}
    </div>
    <div class="section cols">
      <div>
        <header class="section-h" style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>${esc(t('Profit by crop and livestock'))}</h2><a class="small muted" href="#/reports">${esc(t('Full report'))}</a></header>
        ${s.crops.length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t('Name'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Profit after shared costs'))}</th></tr></thead><tbody>
          ${[[t('Crops'), s.crops.filter((c) => c.kind !== 'livestock')], [t('Livestock'), s.crops.filter((c) => c.kind === 'livestock')]].filter(([, rows]) => rows.length).map(([label, rows]) => `<tr class="group-row"><th colspan="3">${esc(label)}</th></tr>` + rows.slice(0, 8).map((c) => `<tr class="click" data-crop="${esc(c.crop)}" data-kind="${c.kind}"><td>${esc(c.crop)}</td><td class="num">${money(c.income)}</td><td class="num ${c.profitAfter < 0 ? 'neg' : ''}">${money(c.profitAfter)}</td></tr>`).join('')).join('')}
        </tbody></table></div>` : `<p class="muted">${esc(t('No crop or animal records in this period.'))}</p>`}
      </div>
      <div>
        <header style="display:flex;justify-content:space-between;margin-bottom:10px"><h2>${esc(t('Recent records'))}</h2><a class="small muted" href="#/records">${esc(t('All records'))}</a></header>
        <div class="table-wrap"><table><tbody>
          ${recent.map((r) => `<tr class="click" data-id="${r.id}"><td>${esc(r.description || r.sub || r.category)}<span class="sub">${esc(date(r.date))} · ${esc(r.crop)}${r.cycle ? ' · ' + esc(r.cycle) : ''}</span></td><td class="num ${r.type === 'income' ? 'pos' : ''}">${r.type === 'income' ? '+' : '−'}${money(r.amount)}</td></tr>`).join('')}
        </tbody></table></div>
      </div>
    </div>
    ${over.length || low.length ? `<div class="section card"><h2 style="margin-bottom:8px">${esc(t('Needs attention'))}</h2>
      ${over.map((b) => `<p>${esc(t('{what} has used {p} of its budget', { what: [b.crop, b.cycle, b.category].filter(Boolean).join(' · ') || t('Whole farm'), p: percent(b.used) }))} · <a href="#/budget">${esc(t('Budget'))}</a></p>`).join('')}
      ${low.map((i) => `<p>${esc(t('{item} is low: {q} {u} left', { item: i.name, q: onHand(i), u: i.unit || '' }))} · <a href="#/stock">${esc(t('Inventory'))}</a></p>`).join('')}
    </div>` : ''}`;

  bindHelp(el);
  el.querySelector('#dash-period').addEventListener('change', (e) => {
    prefs.set('period:home', e.target.value);
    dashboard(el);
  });
  el.querySelector('[data-add]')?.addEventListener('click', () => editRecord());
  el.querySelectorAll('[data-id]').forEach((tr) => tr.addEventListener('click', () => editRecord(records.find((r) => r.id === tr.dataset.id))));
  el.querySelectorAll('[data-crop]').forEach((tr) => tr.addEventListener('click', () => (location.hash = (tr.dataset.kind === 'livestock' ? '#/livestock/' : '#/crops/') + encodeURIComponent(tr.dataset.crop))));
}
