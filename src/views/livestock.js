// The Livestock page: each animal group with its batches, head bought and sold, cost per head,
// the livestock money and investments (breeding stock, pens). Like the farm tracker's Livestock tab.
import { esc, icon, prefs } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { money } from '../format.js';
import { periods, inPeriod } from '../summary.js';
import { isLivestock, classify } from '../lists.js';
import { periodPicker } from './dashboard.js';
import { totals, livestockTable, categoryTree, rankBars, tiles } from './farm-report.js';
import cropsPage, { editCrop } from './crops.js';

export default function livestock(el, arg) {
  if (arg) return cropsPage(el, arg); // one animal group's own page
  const { farm, records, canEdit } = store.state;
  const L = farm.lists;
  const ps = periods(records, farm.yearStart);
  const pv = ps.find((p) => p.value === prefs.get('period:livestock')) || ps.find((p) => p.value === 'all');
  const mine = inPeriod(records, pv).filter((e) => isLivestock(L, e.crop));
  const sum = totals(mine, L);
  const sales = mine.filter((e) => e.type === 'income').length;
  const names = L.crops.filter((c) => c.kind === 'livestock').map((c) => c.name);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Livestock'))}</h1><p>${esc(t('Each animal group and its batches, before farm-wide costs.'))}</p></div>
      <div class="actions">${periodPicker('l-period', ps, pv.value)}${canEdit ? `<button class="btn primary" data-new>${icon('plus')}${esc(t('Add animals'))}</button>` : ''}</div>
    </div>
    ${names.length ? `<p class="chips crop-chips">${names.map((n) => `<a class="chip" href="#/livestock/${encodeURIComponent(n)}">${esc(n)}</a>`).join('')}</p>` : ''}
    ${mine.length ? `
    <div class="kpis">${tiles([
      [t('Livestock profit'), money(sum.livestockProfit), t('before farm-wide costs'), sum.livestockProfit < 0 ? 'neg' : ''],
      [t('Livestock income'), money(sum.livestockIncome), t('{n} sales', { n: sales })],
      [t('Running costs'), money(sum.livestockDirect), t('feed, health, labor and stock to fatten')],
      [t('Invested in animals'), money(sum.livestockCapital), t('breeding stock and pens, kept out of profit')],
    ])}</div>
    <div class="section"><header><h2>${esc(t('Animal groups and batches'))}</h2></header>
      <p class="small muted">${esc(t('Farm-wide costs aren’t included here. Head counts come from records with the unit “head”: bought from Animal purchase and Breeding stock, sold from sales. Cost per head is running costs ÷ whichever count is larger.'))}</p>
      <div class="table-wrap"><table class="stats" id="lv-table"></table></div></div>
    <div class="section cols">
      <div class="card"><h2>${esc(t('Where the livestock money goes'))}</h2><p class="small muted">${esc(t('Running costs. Open a category to see its items.'))}</p><ul class="bars cat-tree" id="lv-cats"></ul></div>
      <div class="card"><h2>${esc(t('Invested in animals'))}</h2><p class="small muted">${esc(t('Breeding stock, pens and other investments. Kept out of profit.'))}</p><ul class="bars" id="lv-capital"></ul></div>
    </div>`
    : `<div class="empty"><h2>${esc(names.length ? t('No livestock records in this period') : t('Add your animals'))}</h2><p>${esc(t('Add a record for an animal group, such as Pigs or Goats, to see it here with its batches.'))}</p></div>`}`;

  el.querySelector('#l-period').addEventListener('change', (e) => {
    prefs.set('period:livestock', e.target.value);
    livestock(el);
  });
  el.querySelector('[data-new]')?.addEventListener('click', () => editCrop(null, 'livestock'));
  if (!mine.length) return;
  livestockTable(el.querySelector('#lv-table'), mine, L, (n) => (location.hash = '#/livestock/' + encodeURIComponent(n)));
  categoryTree(el.querySelector('#lv-cats'), mine.filter((e) => classify(L, e) === 'direct'), sum.livestockDirect);
  const caps = {};
  for (const e of mine) if (classify(L, e) === 'capital') caps[e.sub || e.category] = (caps[e.sub || e.category] || 0) + e.amount;
  rankBars(el.querySelector('#lv-capital'), Object.entries(caps).sort((a, b) => b[1] - a[1]), sum.livestockCapital, t('No investments in this period.'));
}
