// Reports: the farm tracker's report, in Uma Farm. Filters (period, quarter, crop, cycle), summary
// tiles, charts (income and costs by month or quarter, running profit, profit by crop) and tables,
// then a printable profit and loss statement. Exports to Excel and prints or saves to PDF.
import { esc, icon, prefs, saveFile, toast, today, options } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money, areaLabel, date as fmtDate } from '../format.js';
import { periods, inPeriod, summarise } from '../summary.js';
import { quarterOf, classify, isLivestock } from '../lists.js';
import { periodPicker } from './dashboard.js';
import { tableWorkbook } from '../transfer.js';
import { platform } from '../platform.js';
import {
  totals, cropRows, periodsOf, periodChart, profitLine, cropChart, cycleTable, livestockTable,
  categoryTree, rankBars, yieldTable, peopleTable, pivotTable, tiles, pct, cycleSort,
} from './farm-report.js';

const table = (head, rows, foot) =>
  `<div class="table-wrap"><table><thead><tr>${head.map((h, i) => `<th${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody>
  ${foot ? `<tfoot><tr>${foot.map((c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
const signed = (v) => `<span class="${v < 0 ? 'neg' : ''}">${money(v)}</span>`;

let resizeBound = false;

export default function reports(el) {
  const { farm, records } = store.state;
  const L = farm.lists;
  const f = prefs.get('rep', {});
  const ps = periods(records, farm.yearStart);
  const pv = ps.find((p) => p.value === f.period) || ps[0];
  const inP = inPeriod(records, pv);
  const crops = [...new Set(inP.map((r) => r.crop))].sort();
  const cycles = [...new Set(inP.filter((r) => !f.crop || r.crop === f.crop).map((r) => r.cycle).filter(Boolean))].sort(cycleSort);
  const list = inP.filter((r) => (!f.quarter || quarterOf(r.date) === f.quarter) && (!f.crop || r.crop === f.crop) && (!f.cycle || r.cycle === f.cycle));
  const sum = totals(list, L);
  const s = summarise(list, farm);
  const cropList = cropRows(list, L);
  const best = cropList.find((c) => c.income) || cropList[0];
  const opCats = {};
  for (const e of list) if (['direct', 'shared'].includes(classify(L, e))) opCats[e.category || t('Other')] = (opCats[e.category || t('Other')] || 0) + e.amount;
  const topCat = Object.entries(opCats).sort((a, b) => b[1] - a[1])[0];
  const stock = list.filter((e) => isLivestock(L, e.crop));
  const sel = [pv.label, f.quarter, f.crop, f.cycle].filter(Boolean).join(' · ');
  const grain = f.grain || 'auto';
  const unit = areaLabel();

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Reports'))}</h1><p>${esc(farm.name)} · ${esc(sel)}</p></div>
      <div class="actions">
        <button class="btn" data-xlsx>${icon('download')}<span class="hide-sm">Excel</span></button>
        <button class="btn" data-print>${icon('printer')}<span class="hide-sm">${esc(t('Print or PDF'))}</span></button></div>
    </div>
    <div class="filters">
      ${periodPicker('r-period', ps, pv.value)}
      <select id="r-quarter" aria-label="${esc(t('Quarter'))}">${options([{ value: 'Q1', label: t('Q1 · Jan–Mar') }, { value: 'Q2', label: t('Q2 · Apr–Jun') }, { value: 'Q3', label: t('Q3 · Jul–Sep') }, { value: 'Q4', label: t('Q4 · Oct–Dec') }], f.quarter, t('All quarters'))}</select>
      <select id="r-crop" aria-label="${esc(t('Crop or animal group'))}">${options(crops, f.crop, t('All crops and livestock'))}</select>
      <select id="r-cycle" aria-label="${esc(t('Cycle or batch'))}">${options(cycles, f.cycle, t('All cycles and batches'))}</select>
      ${f.quarter || f.crop || f.cycle ? `<button class="btn ghost" data-clear>${esc(t('Clear filters'))}</button>` : ''}
    </div>
    <div class="print-only"><h1>${esc(farm.name)}</h1><p>${esc(t('Farm report'))} · ${esc(sel)} · ${esc(t('Printed {d}', { d: fmtDate(today()) }))}</p></div>
    ${!list.length ? `<div class="empty"><h2>${esc(t('No records match'))}</h2><p>${esc(t('Choose another period or clear the filters.'))}</p></div>` : `
    <div class="kpis">${tiles([
      [t('Operating profit'), money(sum.profit), t('income {i} − running costs {c}', { i: money(sum.income), c: money(sum.operating) }), sum.profit < 0 ? 'neg' : ''],
      [t('Crop profit'), money(sum.cropProfit), t('before farm-wide costs'), sum.cropProfit < 0 ? 'neg' : ''],
      ...(sum.hasLivestock ? [[t('Livestock profit'), money(sum.livestockProfit), t('before farm-wide costs'), sum.livestockProfit < 0 ? 'neg' : '']] : []),
      [t('Farm-wide costs'), money(sum.shared), sum.operating ? t('{p} of running costs', { p: pct(sum.shared / sum.operating) }) : ''],
      [t('Invested in the farm'), money(sum.capital), t('kept out of profit')],
      [t('Return on running costs'), sum.operating ? pct(sum.profit / sum.operating) : '—', sum.operating ? t('{v} back for every 1 spent', { v: (sum.income / sum.operating).toFixed(2) }) : ''],
      [t('Most profitable crop'), best ? esc(best.crop) : '—', best ? t('{v} profit', { v: money(best.profit) }) : ''],
      [t('Biggest running cost'), topCat ? esc(topCat[0]) : '—', topCat ? `${money(topCat[1])} · ${pct(topCat[1] / (sum.operating || 1))}` : ''],
    ])}</div>

    <div class="section card viz-card">
      <div class="viz-head"><h2 id="rp-period-h"></h2>
        <div class="seg" role="group" aria-label="${esc(t('Group by'))}">${['auto', 'month', 'quarter'].map((g) => `<button type="button" data-grain="${g}" aria-pressed="${grain === g}">${esc(t({ auto: 'Auto', month: 'Months', quarter: 'Quarters' }[g]))}</button>`).join('')}</div></div>
      <p class="viz-legend"><span><i class="viz-key-box viz-income"></i>${esc(t('Income'))}</span><span><i class="viz-key-box viz-cost"></i>${esc(t('Running costs'))}</span></p>
      <div class="viz" id="rp-period"></div>
      <button class="link no-print" type="button" data-table-toggle aria-expanded="false">${esc(t('Show as table'))}</button>
      <div class="table-wrap" id="rp-period-table-wrap" hidden><table id="rp-period-table"></table></div>
    </div>
    <div class="section cols">
      <div class="card viz-card"><h2>${esc(t('Running profit'))}</h2><p class="small muted" id="rp-line-note"></p><div class="viz" id="rp-line"></div></div>
      <div class="card viz-card"><h2>${esc(t('Profit by crop'))}</h2><p class="small muted">${esc(t('Each crop’s income minus its own costs. Choose a crop to focus on it.'))}</p>
        <div class="viz" id="rp-crops"></div>
        <table class="bridge"><tbody>
          <tr><th>${esc(t('Crop profit'))}</th><td class="num">${signed(sum.cropProfit)}</td></tr>
          ${sum.hasLivestock ? `<tr><th>${esc(t('Livestock profit'))}</th><td class="num">${signed(sum.livestockProfit)}</td></tr>` : ''}
          <tr><th>${esc(t('Farm-wide costs'))}</th><td class="num">−${money(sum.shared)}</td></tr>
          <tr class="total"><th>${esc(t('Operating profit'))}</th><td class="num">${signed(sum.profit)}</td></tr>
          <tr><th class="muted">${esc(t('Invested in the farm (not in profit)'))}</th><td class="num muted">${money(sum.capital)}</td></tr>
        </tbody></table></div>
    </div>
    <div class="section"><header><h2>${esc(t('Crops and cycles'))}</h2></header><p class="small muted">${esc(t('Margin is profit ÷ income. Return on costs is profit ÷ costs. Farm-wide costs aren’t included here.'))}</p>
      <div class="table-wrap"><table class="stats" id="rp-crop-table"></table></div></div>
    ${stock.length ? `<div class="section"><header><h2>${esc(t('Animal groups and batches'))}</h2></header><div class="table-wrap"><table class="stats" id="rp-stock-table"></table></div></div>` : ''}
    <div class="section cols">
      <div class="card"><h2>${esc(t('Where the money goes'))}</h2><p class="small muted">${esc(t('Running costs. Open a category to see its items.'))}</p><ul class="bars cat-tree" id="rp-cats"></ul></div>
      <div class="card"><h2>${esc(t('Invested in the farm'))}</h2><p class="small muted">${esc(t('Buildings, water, power, machinery, land and breeding stock. Kept out of profit.'))}</p><ul class="bars" id="rp-capital"></ul></div>
    </div>
    <div class="section"><header><h2>${esc(t('Harvest, yield and price'))}</h2></header><p class="small muted">${esc(t('From sales with a quantity.'))}</p><div class="table-wrap"><table class="stats" id="rp-yield"></table></div></div>
    <div class="section"><header><h2>${esc(t('People'))}</h2></header><p class="small muted">${esc(t('What was paid to each person or business, and income received through them.'))}</p><div class="table-wrap"><table class="stats" id="rp-people"></table></div></div>
    <div class="section"><header><h2>${esc(t('Costs by quarter and category'))}</h2></header><div class="table-wrap"><table class="stats" id="rp-pivot"></table></div></div>

    <div class="section"><header><h2>${esc(t('Profit and loss'))}</h2></header>
      ${table([t('Line'), t('Amount')], [
        [esc(t('Income')), money(s.income)],
        ...s.incomeTypes.map((x) => [`<span class="muted">&nbsp;&nbsp;${esc(x.name)}</span>`, `<span class="muted">${money(x.amount)}</span>`]),
        [esc(t('Crop and livestock costs')), '−' + money(s.direct)],
        [esc(t('Farm-wide costs')), '−' + money(s.shared)],
        [`<b>${esc(t('Operating profit'))}</b>`, `<b>${signed(s.profit)}</b>`],
        [esc(t('Investments')), '−' + money(s.capital)],
        ...s.capitalCategories.map((x) => [`<span class="muted">&nbsp;&nbsp;${esc(x.name)}</span>`, `<span class="muted">${money(x.amount)}</span>`]),
      ], [esc(t('Cash result')), signed(s.cash)])}
    </div>
    <p class="small muted section">${esc(t('Running costs are the costs of producing: inputs, labor, fuel, upkeep. Investments are land, buildings, machinery and breeding stock, which last for years. Operating profit leaves investments out; the cash result includes them.'))}</p>`}
    <p class="small muted print-only">Uma Farm ${esc(platform.version)}<br>${esc(t('Created by Ryan Barnal'))}</p>`;

  const setF = (k, v) => {
    const next = { ...prefs.get('rep', {}), [k]: v };
    if (k === 'crop') next.cycle = '';
    prefs.set('rep', next);
    reports(el);
  };
  el.querySelector('#r-period').addEventListener('change', (e) => setF('period', e.target.value));
  el.querySelector('#r-quarter').addEventListener('change', (e) => setF('quarter', e.target.value));
  el.querySelector('#r-crop').addEventListener('change', (e) => setF('crop', e.target.value));
  el.querySelector('#r-cycle').addEventListener('change', (e) => setF('cycle', e.target.value));
  el.querySelector('[data-clear]')?.addEventListener('click', () => {
    prefs.set('rep', { period: f.period, grain: f.grain });
    reports(el);
  });
  el.querySelector('[data-print]').addEventListener('click', () => platform.print(`${farm.name} report ${sel}`));
  el.querySelector('[data-xlsx]').addEventListener('click', () => exportXlsx(farm, s, sel, unit));
  if (!list.length) return;

  // Charts need their width, so they are drawn once the page is in place, and again on resize.
  const draw = () => {
    if (!el.querySelector('#rp-period')) return;
    const operating = list.filter((e) => classify(L, e) !== 'capital');
    const months = periodsOf(operating, 'month');
    const g = grain === 'auto' ? (months.length > 24 ? 'quarter' : 'month') : grain;
    const pts = g === 'quarter' ? periodsOf(operating, 'quarter') : months;
    el.querySelector('#rp-period-h').textContent = g === 'quarter' ? t('Income and running costs by quarter') : t('Income and running costs by month');
    periodChart(el.querySelector('#rp-period'), pts);
    el.querySelector('#rp-period-table').innerHTML =
      `<thead><tr><th>${esc(g === 'quarter' ? t('Quarter') : t('Month'))}</th><th class="num">${esc(t('Running costs'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Operating profit'))}</th></tr></thead><tbody>` +
      pts.map((p) => `<tr><th scope="row">${esc(p.label)}</th><td class="num">${money(p.cost)}</td><td class="num">${money(p.income)}</td><td class="num">${signed(p.income - p.cost)}</td></tr>`).join('') +
      '</tbody>';
    const end = profitLine(el.querySelector('#rp-line'), pts);
    el.querySelector('#rp-line-note').textContent = t('Running total of income minus running costs (investments not included). Ends at {v}.', { v: money(end) });
    const cropsEl = el.querySelector('#rp-crops');
    if (cropList.length) cropChart(cropsEl, cropList, (c) => setF('crop', c));
    else cropsEl.innerHTML = `<p class="muted small">${esc(t('No crop records in this selection.'))}</p>`;
  };
  draw();
  el.querySelectorAll('[data-grain]').forEach((b) => b.addEventListener('click', () => setF('grain', b.dataset.grain)));
  const tog = el.querySelector('[data-table-toggle]');
  tog.addEventListener('click', () => {
    const w = el.querySelector('#rp-period-table-wrap');
    w.hidden = !w.hidden;
    tog.setAttribute('aria-expanded', String(!w.hidden));
    tog.textContent = w.hidden ? t('Show as table') : t('Hide table');
  });
  if (!resizeBound) {
    resizeBound = true;
    let timer;
    let w = window.innerWidth;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Math.abs(window.innerWidth - w) > 8 && location.hash.startsWith('#/reports')) {
          w = window.innerWidth;
          reports(document.getElementById('view'));
        }
      }, 200);
    });
  }

  const pick = (c) => setF('crop', c);
  cycleTable(el.querySelector('#rp-crop-table'), cropList, pick);
  if (stock.length) livestockTable(el.querySelector('#rp-stock-table'), stock, L, pick);
  categoryTree(el.querySelector('#rp-cats'), list.filter((e) => ['direct', 'shared'].includes(classify(L, e))), sum.operating);
  const caps = {};
  for (const e of list) if (classify(L, e) === 'capital') caps[e.sub || e.category] = (caps[e.sub || e.category] || 0) + e.amount;
  rankBars(el.querySelector('#rp-capital'), Object.entries(caps).sort((a, b) => b[1] - a[1]), sum.capital, t('No investments in this selection.'));
  yieldTable(el.querySelector('#rp-yield'), list.filter((e) => !isLivestock(L, e.crop)));
  peopleTable(el.querySelector('#rp-people'), list);
  pivotTable(el.querySelector('#rp-pivot'), list, L);
}

async function exportXlsx(farm, s, sel, unit) {
  const M = 'money', T = 'text';
  const col = (header, type = M, width = 14) => ({ header, type, width });
  const bytes = await tableWorkbook([
    { name: 'Summary', columns: [col(t('Line'), T, 32), col(t('Amount'))], rows: [[t('Income'), s.income], [t('Crop and livestock costs'), s.direct], [t('Farm-wide costs'), s.shared], [t('Operating profit'), s.profit], [t('Investments'), s.capital], [t('Cash result'), s.cash]] },
    { name: 'Crops and livestock', columns: [col(t('Name'), T, 26), col(t('Kind'), T, 12), col(t('Income')), col(t('Own costs')), col(t('Share of farm-wide')), col(t('Profit')), col(`${t('Profit')} / ${unit}`), col(`${t('Profit')} / ${t('head')}`)], rows: s.crops.map((c) => [c.crop, c.kind === 'livestock' ? t('Livestock') : t('Crop'), c.income, c.direct, c.sharedShare, c.profitAfter, Number.isFinite(c.perArea) ? c.perArea : '', Number.isFinite(c.perHead) ? c.perHead : '']) },
    { name: 'Cycles and batches', columns: [col(t('Name'), T, 24), col(t('Cycle or batch'), T, 18), col(t('Income')), col(t('Own costs')), col(t('Profit'))], rows: s.centers.map((c) => [c.crop, c.cycle, c.income, c.direct, c.profit]) },
    { name: 'Categories', columns: [col(t('Category'), T, 28), col(t('Amount'))], rows: s.costCategories.map((c) => [c.name, c.amount]) },
    { name: 'Months', columns: [col(t('Month'), T, 10), col(t('Income')), col(t('Running costs')), col(t('Investments')), col(t('Profit'))], rows: s.months.map((m) => [m.key, m.income, m.running, m.capital, m.profit]) },
  ]);
  if (await saveFile(`${farm.name.replace(/[^\w-]+/g, '-')}-report-${sel.replace(/[^\w-]+/g, '-')}.xlsx`, bytes)) toast(t('Exported'));
}
