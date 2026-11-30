// A plain SVG bar chart: income (dark) beside running costs (light), one pair per month.
import { esc } from '../util.js';
import { compact, monthName } from '../format.js';
import { t } from '../i18n.js';

export function monthChart(months) {
  if (!months.length) return '';
  const W = 720, H = 220, L = 44, B = 24, T = 10;
  const max = Math.max(1, ...months.map((m) => Math.max(m.income, m.running)));
  const step = (W - L) / months.length;
  const bw = Math.max(3, Math.min(16, step / 3));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.5, 1].map((f) => max * f);
  const every = Math.ceil(months.length / 12);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(t('Income and running costs by month'))}">`;
  for (const v of ticks) s += `<line class="grid-line" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${esc(compact(v))}</text>`;
  months.forEach((m, i) => {
    const cx = L + step * i + step / 2;
    s += `<rect class="inc" x="${cx - bw - 1}" y="${y(m.income)}" width="${bw}" height="${H - B - y(m.income)}" rx="2"><title>${esc(m.key)} · ${esc(t('Income'))} ${esc(compact(m.income))}</title></rect>`;
    s += `<rect class="cost" x="${cx + 1}" y="${y(m.running)}" width="${bw}" height="${H - B - y(m.running)}" rx="2"><title>${esc(m.key)} · ${esc(t('Running costs'))} ${esc(compact(m.running))}</title></rect>`;
    if (i % every === 0) s += `<text x="${cx}" y="${H - 6}" text-anchor="middle">${esc(monthName(Number(m.key.slice(5, 7))))}${months.length > 12 && m.key.endsWith('-01') ? ' ' + m.key.slice(2, 4) : ''}</text>`;
  });
  return s + '</svg>';
}

export const chartLegend = () =>
  `<div class="legend"><span><i style="background:var(--ink)"></i>${esc(t('Income'))}</span><span><i style="background:var(--line-2)"></i>${esc(t('Running costs'))}</span></div>`;

/** Fill in empty months so the chart has no gaps. */
export function fillMonths(months, from, to) {
  if (!months.length) return months;
  const start = from && from > '0000-01-01' ? from.slice(0, 7) : months[0].key;
  const end = to && to < '9999-12-31' ? (to.slice(0, 7) < new Date().toISOString().slice(0, 7) ? to.slice(0, 7) : new Date().toISOString().slice(0, 7)) : months[months.length - 1].key;
  const map = new Map(months.map((m) => [m.key, m]));
  const out = [];
  let [y, m] = start.split('-').map(Number);
  for (let guard = 0; guard < 240; guard++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(map.get(key) || { key, income: 0, running: 0, capital: 0, profit: 0 });
    if (key >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}
