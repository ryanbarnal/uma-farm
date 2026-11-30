// The numbers behind the dashboard and reports.
import { classify, cropKind, quarterOf } from './lists.js';
import { sum, groupBy } from './util.js';
import { t } from './i18n.js';
import { toAreaUnit } from './format.js';

/** Periods offered in the period pickers, newest first. */
export function periods(records, yearStart = 1) {
  const fy = (d) => {
    const y = Number(d.slice(0, 4));
    const m = Number(d.slice(5, 7));
    return yearStart > 1 && m < yearStart ? y - 1 : y;
  };
  const years = [...new Set(records.map((r) => fy(r.date)))].sort((a, b) => b - a);
  const now = new Date();
  const thisFy = fy(now.toISOString().slice(0, 10));
  if (!years.includes(thisFy)) years.unshift(thisFy);
  const label = (y) => (yearStart > 1 ? `${y}–${String(y + 1).slice(2)}` : String(y));
  const range = (y) => {
    const m = String(yearStart).padStart(2, '0');
    const from = `${y}-${m}-01`;
    const end = new Date(y + 1, yearStart - 1, 0);
    return { from, to: end.toISOString().slice(0, 10) };
  };
  const ago = new Date(now);
  ago.setFullYear(now.getFullYear() - 1);
  return [
    ...years.map((y) => ({ value: `y${y}`, label: label(y), ...range(y) })),
    { value: 'last12', label: t('Last 12 months'), from: ago.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) },
    { value: 'all', label: t('All time'), from: '0000-01-01', to: '9999-12-31' },
  ];
}

export const inPeriod = (records, p) => (p ? records.filter((r) => r.date >= p.from && r.date <= p.to) : records);

export function summarise(records, farm) {
  const lists = farm.lists;
  const tagged = records.map((r) => ({ r, k: classify(lists, r) }));
  const of = (k) => tagged.filter((x) => x.k === k).map((x) => x.r);
  const income = sum(of('income'), (r) => r.amount);
  const direct = sum(of('direct'), (r) => r.amount);
  const shared = sum(of('shared'), (r) => r.amount);
  const capital = sum(of('capital'), (r) => r.amount);
  const running = direct + shared;

  // Per crop/animal group and cycle. Farm-wide costs are shared out in proportion to each one's own costs.
  const centers = new Map();
  for (const { r, k } of tagged) {
    if (k === 'shared') continue;
    const kind = cropKind(lists, r.crop);
    if (kind === 'shared') continue;
    const key = `${r.crop}\u0000${r.cycle}`;
    if (!centers.has(key)) centers.set(key, { crop: r.crop, cycle: r.cycle, kind, income: 0, direct: 0, capital: 0, count: 0 });
    const c = centers.get(key);
    c.count++;
    if (k === 'income') c.income += r.amount;
    else if (k === 'capital') c.capital += r.amount;
    else c.direct += r.amount;
  }
  const centerList = [...centers.values()];
  const directTotal = sum(centerList, (c) => c.direct) || 1;
  for (const c of centerList) {
    c.sharedShare = shared * (c.direct / directTotal);
    c.profit = c.income - c.direct;
    c.profitAfter = c.profit - c.sharedShare;
    c.margin = c.income ? c.profit / c.income : NaN;
  }

  // Per crop/animal group across cycles, with profit per area or per head.
  const crops = [...groupBy(centerList, 'crop')].map(([crop, cs]) => {
    const a = farm.areas?.[crop] || {};
    const o = {
      crop,
      kind: cs[0].kind,
      cycles: cs.length,
      income: sum(cs, (c) => c.income),
      direct: sum(cs, (c) => c.direct),
      sharedShare: sum(cs, (c) => c.sharedShare),
      capital: sum(cs, (c) => c.capital),
      area: a.area ? toAreaUnit(a.area, a.unit || 'ha') : 0,
      head: Number(a.head) || 0,
    };
    o.profit = o.income - o.direct;
    o.profitAfter = o.profit - o.sharedShare;
    o.perArea = o.area ? o.profitAfter / o.area : NaN;
    o.perHead = o.head ? o.profitAfter / o.head : NaN;
    return o;
  });

  const catTotals = (k) =>
    [...groupBy(of(k), (r) => r.category || t('Uncategorised'))]
      .map(([name, rs]) => ({ name, amount: sum(rs, (r) => r.amount), count: rs.length }))
      .sort((a, b) => b.amount - a.amount);

  const months = new Map();
  const quarters = new Map();
  for (const { r, k } of tagged) {
    const ym = r.date.slice(0, 7);
    const yq = `${r.date.slice(0, 4)} ${quarterOf(r.date)}`;
    for (const [m, key] of [[months, ym], [quarters, yq]]) {
      if (!m.has(key)) m.set(key, { key, income: 0, running: 0, capital: 0 });
      const o = m.get(key);
      if (k === 'income') o.income += r.amount;
      else if (k === 'capital') o.capital += r.amount;
      else o.running += r.amount;
    }
  }
  const sorted = (m) => [...m.values()].sort((a, b) => a.key.localeCompare(b.key)).map((o) => ({ ...o, profit: o.income - o.running }));

  return {
    count: records.length,
    income,
    direct,
    shared,
    capital,
    running,
    profit: income - running,
    cash: income - running - capital,
    margin: income ? (income - running) / income : NaN,
    centers: centerList.sort((a, b) => b.profitAfter - a.profitAfter),
    crops: crops.sort((a, b) => b.profitAfter - a.profitAfter),
    costCategories: [...catTotals('direct'), ...catTotals('shared')].reduce((acc, c) => {
      const f = acc.find((x) => x.name === c.name);
      if (f) {
        f.amount += c.amount;
        f.count += c.count;
      } else acc.push(c);
      return acc;
    }, []).sort((a, b) => b.amount - a.amount),
    capitalCategories: catTotals('capital'),
    incomeTypes: catTotals('income'),
    months: sorted(months),
    quarters: sorted(quarters),
  };
}

/** Budget vs actual for the budgets set for a year. */
export function budgetVsActual(records, farm, year) {
  const rows = (farm.budgets || []).filter((b) => String(b.year) === String(year));
  return rows.map((b) => {
    const actual = sum(
      records.filter(
        (r) => r.type === 'expense' && r.date.startsWith(String(year)) && (!b.crop || r.crop === b.crop) && (!b.cycle || r.cycle === b.cycle) && (!b.category || r.category === b.category),
      ),
      (r) => r.amount,
    );
    return { ...b, actual, left: b.amount - actual, used: b.amount ? actual / b.amount : NaN };
  });
}

/** Stock on hand for an item. */
export const onHand = (item) => sum(item.moves || [], (m) => m.qty);
