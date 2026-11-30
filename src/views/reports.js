// Reports: a printable profit and loss for any period, by crop/animal group, cycle, category and quarter.
import { esc, icon, prefs, saveFile, toast, today } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, percent, areaLabel, date as fmtDate } from '../format.js';
import { periods, inPeriod, summarise } from '../summary.js';
import { periodPicker, kpi } from './dashboard.js';
import { monthChart, chartLegend, fillMonths } from './charts.js';
import { tableWorkbook } from '../transfer.js';
import { platform } from '../platform.js';

const table = (head, rows, foot) =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody>
  ${foot ? `<tfoot><tr>${foot.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
const signed = (v) => `<span class="${v < 0 ? 'neg' : ''}">${money(v)}</span>`;

export default function reports(el) {
  const { farm, records } = store.state;
  const ps = periods(records, farm.yearStart);
  const pv = ps.find((p) => p.value === prefs.get('period:rep')) || ps[0];
  const s = summarise(inPeriod(records, pv), farm);
  const unit = areaLabel();

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Reports'))}</h1><p>${esc(farm.name)} · ${esc(pv.label)}</p></div>
      <div class="actions">${periodPicker('r-period', ps, pv.value)}
        <button class="btn" data-xlsx>${icon('download')}<span class="hide-sm">Excel</span></button>
        <button class="btn" data-print>${icon('printer')}<span class="hide-sm">${esc(t('Print or PDF'))}</span></button></div>
    </div>
    <div class="print-only"><h1>${esc(farm.name)}</h1><p>${esc(t('Profit and loss'))} · ${esc(pv.label)} · ${esc(t('Printed {d}', { d: fmtDate(today()) }))}</p></div>
    ${s.count ? '' : `<div class="empty"><h2>${esc(t('No records in this period'))}</h2><p>${esc(t('Choose another period.'))}</p></div>`}
    <div class="kpis">
      ${kpi(t('Income'), money(s.income))}
      ${kpi(t('Running costs'), money(s.running))}
      ${kpi(t('Operating profit'), money(s.profit), esc(t('Margin {m}', { m: percent(s.margin) })), s.profit < 0 ? 'neg' : '')}
      ${kpi(t('Investments'), money(s.capital))}
      ${kpi(t('Cash result'), money(s.cash), '', s.cash < 0 ? 'neg' : '')}
    </div>

    <div class="section"><header><h2>${esc(t('Profit and loss'))}</h2></header>
      ${table([t('Line'), t('Amount')], [
        [esc(t('Income')), money(s.income)],
        ...s.incomeTypes.map((x) => [`<span class="muted">&nbsp;&nbsp;${esc(x.name)}</span>`, `<span class="muted">${money(x.amount)}</span>`]),
        [esc(t('Crop and animal costs')), '−' + money(s.direct)],
        [esc(t('Farm-wide costs')), '−' + money(s.shared)],
        [`<b>${esc(t('Operating profit'))}</b>`, `<b>${signed(s.profit)}</b>`],
        [esc(t('Investments')), '−' + money(s.capital)],
        ...s.capitalCategories.map((x) => [`<span class="muted">&nbsp;&nbsp;${esc(x.name)}</span>`, `<span class="muted">${money(x.amount)}</span>`]),
      ], [`${esc(t('Cash result'))}`, signed(s.cash)])}
    </div>

    <div class="section"><header><h2>${esc(t('By crop and animal group'))}</h2></header>
      ${s.crops.length ? table([t('Name'), t('Income'), t('Own costs'), t('Share of farm-wide'), t('Profit'), t('Per {u} or head', { u: unit })],
        s.crops.map((c) => [esc(c.crop), money(c.income), money(c.direct), money(c.sharedShare), signed(c.profitAfter), Number.isFinite(c.perArea) ? `${money(c.perArea)} / ${esc(unit)}` : Number.isFinite(c.perHead) ? `${money(c.perHead)} / ${esc(t('head'))}` : '—'])) : `<p class="muted">—</p>`}
    </div>

    <div class="section"><header><h2>${esc(t('By cycle, season or batch'))}</h2></header>
      ${s.centers.length ? table([t('Crop or animal · cycle'), t('Income'), t('Own costs'), t('Profit'), t('Margin')],
        s.centers.map((c) => [`${esc(c.crop)}${c.cycle ? ` <span class="muted">· ${esc(c.cycle)}</span>` : ''}`, money(c.income), money(c.direct), signed(c.profit), percent(c.margin)])) : `<p class="muted">—</p>`}
    </div>

    <div class="section cols">
      <div><header><h2>${esc(t('Running costs by category'))}</h2></header>
        ${table([t('Category'), t('Amount'), t('Share')], s.costCategories.map((c) => [esc(c.name), money(c.amount), percent(c.amount / (s.running || 1))]), [esc(t('Total')), money(s.running), ''])}</div>
      <div><header><h2>${esc(t('By quarter'))}</h2></header>
        ${table([t('Quarter'), t('Income'), t('Running costs'), t('Profit')], s.quarters.map((q) => [esc(q.key), money(q.income), money(q.running), signed(q.profit)]))}</div>
    </div>

    <div class="section card"><header style="display:flex;justify-content:space-between;margin-bottom:8px"><h2>${esc(t('By month'))}</h2>${chartLegend()}</header>${monthChart(fillMonths(s.months, pv.from, pv.to))}</div>
    <p class="small muted section">${esc(t('Running costs are the costs of producing: inputs, labor, fuel, upkeep. Investments are land, buildings, machinery and breeding stock, which last for years. Operating profit leaves investments out; the cash result includes them.'))}</p>
    <p class="small muted print-only">Uma Farm ${esc(platform.version)}<br>${esc(t('Created by Ryan Barnal'))}</p>`;

  el.querySelector('#r-period').addEventListener('change', (e) => {
    prefs.set('period:rep', e.target.value);
    reports(el);
  });
  el.querySelector('[data-print]').addEventListener('click', () => platform.print(`${farm.name} report ${pv.label}`));
  el.querySelector('[data-xlsx]').addEventListener('click', async () => {
    const M = 'money', T = 'text';
    const col = (header, type = M, width = 14) => ({ header, type, width });
    const bytes = await tableWorkbook([
      { name: 'Summary', columns: [col(t('Line'), T, 32), col(t('Amount'))], rows: [[t('Income'), s.income], [t('Crop and animal costs'), s.direct], [t('Farm-wide costs'), s.shared], [t('Operating profit'), s.profit], [t('Investments'), s.capital], [t('Cash result'), s.cash]] },
      { name: 'Crops and animals', columns: [col(t('Name'), T, 26), col(t('Income')), col(t('Own costs')), col(t('Share of farm-wide')), col(t('Profit')), col(`${t('Profit')} / ${unit}`), col(`${t('Profit')} / ${t('head')}`)], rows: s.crops.map((c) => [c.crop, c.income, c.direct, c.sharedShare, c.profitAfter, Number.isFinite(c.perArea) ? c.perArea : '', Number.isFinite(c.perHead) ? c.perHead : '']) },
      { name: 'Cycles', columns: [col(t('Name'), T, 24), col(t('Cycle'), T, 18), col(t('Income')), col(t('Own costs')), col(t('Profit'))], rows: s.centers.map((c) => [c.crop, c.cycle, c.income, c.direct, c.profit]) },
      { name: 'Categories', columns: [col(t('Category'), T, 28), col(t('Amount'))], rows: s.costCategories.map((c) => [c.name, c.amount]) },
      { name: 'Months', columns: [col(t('Month'), T, 10), col(t('Income')), col(t('Running costs')), col(t('Investments')), col(t('Profit'))], rows: s.months.map((m) => [m.key, m.income, m.running, m.capital, m.profit]) },
    ]);
    if (await saveFile(`${farm.name.replace(/[^\w-]+/g, '-')}-report-${pv.label.replace(/[^\w-]+/g, '-')}.xlsx`, bytes)) toast(t('Exported'));
  });
}
