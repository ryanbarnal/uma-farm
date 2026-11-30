// The farm tracker's report, brought over to Uma Farm: summary tiles, charts and tables for the
// Reports, Crops and Livestock pages. Plain SVG, no libraries. Colours come from the .viz-* styles.
import { esc } from '../util.js';
import { t } from '../i18n.js';
import { money, compact, monthName } from '../format.js';
import { quarterOf, classify, cropKind, isCapital, isLivestock } from '../lists.js';

const pct = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '—');
const short = (n) => (n < 0 ? '−' : '') + compact(Math.abs(n));

// ---------- Sums ----------
// Income, each crop's or animal group's own costs, shared farm costs and investments.
// Operating profit = crop profit + livestock profit − shared farm costs.
export function totals(list, lists) {
  const s = { income: 0, direct: 0, shared: 0, capital: 0, livestockIncome: 0, livestockDirect: 0, livestockCapital: 0 };
  for (const e of list) {
    const k = classify(lists, e);
    s[k] += e.amount;
    if (isLivestock(lists, e.crop)) {
      if (k === 'income') s.livestockIncome += e.amount;
      if (k === 'direct') s.livestockDirect += e.amount;
      if (k === 'capital') s.livestockCapital += e.amount;
    }
  }
  s.operating = s.direct + s.shared;
  s.livestockProfit = s.livestockIncome - s.livestockDirect;
  s.hasLivestock = list.some((e) => isLivestock(lists, e.crop));
  s.cropProfit = s.income - s.direct - s.livestockProfit;
  s.profit = s.income - s.operating;
  return s;
}

/** Each crop's income and own costs, with its cycles inside. Animals are left out. */
export function cropRows(list, lists) {
  const map = {};
  for (const e of list) {
    const k = classify(lists, e);
    if ((k !== 'income' && k !== 'direct') || isLivestock(lists, e.crop) || cropKind(lists, e.crop) === 'shared') continue;
    const blank = () => ({ cost: 0, income: 0, count: 0 });
    const c = map[e.crop] || (map[e.crop] = { crop: e.crop, ...blank(), cycles: {} });
    const cy = c.cycles[e.cycle || ''] || (c.cycles[e.cycle || ''] = blank());
    for (const x of [c, cy]) {
      x[k === 'income' ? 'income' : 'cost'] += e.amount;
      x.count++;
    }
  }
  const finish = (c) => Object.assign(c, { profit: c.income - c.cost, margin: c.income ? (c.income - c.cost) / c.income : NaN, roc: c.cost ? (c.income - c.cost) / c.cost : NaN });
  return Object.values(map)
    .map((c) => {
      Object.values(c.cycles).forEach(finish);
      return finish(c);
    })
    .sort((a, b) => b.profit - a.profit);
}

function periods(list, grain) {
  if (!list.length) return [];
  const dates = list.map((e) => e.date).sort();
  const [y0, m0] = dates[0].split('-').map(Number);
  const [y1, m1] = dates[dates.length - 1].split('-').map(Number);
  const out = [];
  if (grain === 'quarter') {
    for (let y = y0, q = Math.floor((m0 - 1) / 3); y < y1 || (y === y1 && q <= Math.floor((m1 - 1) / 3)); q++) {
      if (q > 3) {
        q = 0;
        y++;
        if (y > y1) break;
      }
      out.push({ key: `${y}-Q${q + 1}`, label: `Q${q + 1} ${y}`, tick: `Q${q + 1}${q === 0 || !out.length ? ` ${String(y).slice(2)}` : ''}`, cost: 0, income: 0 });
    }
  } else {
    for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m++) {
      if (m > 12) {
        m = 1;
        y++;
      }
      out.push({ key: `${y}-${String(m).padStart(2, '0')}`, label: `${monthName(m)} ${y}`, tick: m === 1 || !out.length ? `${monthName(m)} ${String(y).slice(2)}` : monthName(m), cost: 0, income: 0 });
    }
  }
  const idx = new Map(out.map((p, i) => [p.key, i]));
  for (const e of list) {
    const k = grain === 'quarter' ? `${e.date.slice(0, 4)}-${quarterOf(e.date)}` : e.date.slice(0, 7);
    const p = out[idx.get(k)];
    if (p) p[e.type === 'income' ? 'income' : 'cost'] += e.amount;
  }
  return out;
}
export const periodsOf = periods;

function niceTicks(min, max, n = 4) {
  if (min === max) max = min + 1;
  const span = max - min;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => span / s <= n) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

// ---------- Tooltip ----------
function tip(wrap) {
  let el = wrap.querySelector('.viz-tip');
  if (!el) {
    el = document.createElement('div');
    el.className = 'viz-tip';
    el.setAttribute('role', 'status');
    el.hidden = true;
    wrap.appendChild(el);
  }
  return {
    show(x, y, title, rows) {
      el.replaceChildren();
      const h = document.createElement('div');
      h.className = 'viz-tip-h';
      h.textContent = title;
      el.appendChild(h);
      for (const r of rows) {
        const row = document.createElement('div');
        row.className = 'viz-tip-row';
        if (r.cls) {
          const k = document.createElement('i');
          k.className = `viz-key ${r.cls}`;
          row.appendChild(k);
        }
        const v = document.createElement('strong');
        v.textContent = r.value;
        row.appendChild(v);
        const l = document.createElement('span');
        l.textContent = r.label;
        row.appendChild(l);
        el.appendChild(row);
      }
      el.hidden = false;
      const W = wrap.clientWidth;
      const tw = el.offsetWidth;
      el.style.left = `${Math.max(4, Math.min(W - tw - 4, x - tw / 2))}px`;
      el.style.top = `${Math.max(0, y - el.offsetHeight - 10)}px`;
    },
    hide() {
      el.hidden = true;
    },
  };
}
// A bar with rounded corners on its data end, square on the baseline.
const bar = (x, y, w, h) => {
  const r = Math.min(4, w / 2, Math.abs(h));
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

// ---------- Chart: costs and income per period ----------
export function periodChart(el, ps) {
  const W = Math.max(300, el.clientWidth || 700);
  const H = 260;
  const m = { l: 52, r: 8, t: 14, b: 30 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const ticks = niceTicks(0, Math.max(1, ...ps.map((p) => Math.max(p.cost, p.income))));
  const top = ticks[ticks.length - 1];
  const y = (v) => m.t + ih - (v / top) * ih;
  const band = iw / ps.length;
  const bw = Math.max(2, Math.min(18, (band - 6) / 2));
  const every = Math.ceil(ps.length / Math.max(1, Math.floor(iw / 52)));
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(t('Costs and income by period'))}">`;
  svg += ticks.map((v) => `<line class="viz-grid${v === 0 ? ' base' : ''}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="viz-axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('');
  ps.forEach((p, i) => {
    const cx = m.l + band * i + band / 2;
    svg += `<path class="viz-cost" d="${bar(cx - bw - 1, y(p.cost), bw, y(0) - y(p.cost))}"/>`;
    svg += `<path class="viz-income" d="${bar(cx + 1, y(p.income), bw, y(0) - y(p.income))}"/>`;
    if (i % every === 0) svg += `<text class="viz-axis" x="${cx}" y="${H - 10}" text-anchor="middle">${esc(p.tick)}</text>`;
    svg += `<rect class="viz-hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" tabindex="0" aria-label="${esc(p.label)}: ${esc(t('costs'))} ${money(p.cost)}, ${esc(t('income'))} ${money(p.income)}"/>`;
  });
  el.innerHTML = svg + '</svg>';
  const tt = tip(el);
  const show = (r) => {
    const p = ps[r.dataset.i];
    el.querySelectorAll('.viz-hit.on').forEach((x) => x.classList.remove('on'));
    r.classList.add('on');
    const bx = r.getBBox();
    const sc = el.clientWidth / W;
    tt.show((bx.x + bx.width / 2) * sc, y(Math.max(p.cost, p.income)) * sc, p.label, [
      { cls: 'viz-income', value: money(p.income), label: t('Income') },
      { cls: 'viz-cost', value: money(p.cost), label: t('Costs') },
      { value: money(p.income - p.cost), label: t('Profit') },
    ]);
  };
  el.querySelectorAll('.viz-hit').forEach((r) => {
    r.addEventListener('pointerenter', () => show(r));
    r.addEventListener('focus', () => show(r));
    const off = () => {
      r.classList.remove('on');
      tt.hide();
    };
    r.addEventListener('pointerleave', off);
    r.addEventListener('blur', off);
  });
}

// ---------- Chart: running profit ----------
export function profitLine(el, ps) {
  const W = Math.max(300, el.clientWidth || 700);
  const H = 220;
  const m = { l: 52, r: 16, t: 14, b: 30 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  let run = 0;
  const pts = ps.map((p) => ({ ...p, total: (run += p.income - p.cost) }));
  const ticks = niceTicks(Math.min(0, ...pts.map((p) => p.total)), Math.max(0, ...pts.map((p) => p.total)));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const y = (v) => m.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const x = (i) => m.l + (pts.length === 1 ? iw / 2 : (i / (pts.length - 1)) * iw);
  const every = Math.ceil(pts.length / Math.max(1, Math.floor(iw / 52)));
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(t('Running profit over time'))}">`;
  svg += ticks.map((v) => `<line class="viz-grid${v === 0 ? ' base' : ''}" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text class="viz-axis" x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('');
  pts.forEach((p, i) => {
    if (i % every === 0) svg += `<text class="viz-axis" x="${x(i)}" y="${H - 10}" text-anchor="middle">${esc(p.tick)}</text>`;
  });
  svg += `<path class="viz-line" d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.total)}`).join('')}"/>`;
  const last = pts[pts.length - 1];
  svg += `<circle class="viz-dot" cx="${x(pts.length - 1)}" cy="${y(last.total)}" r="4"/>`;
  svg += `<line class="viz-cross" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" hidden/><circle class="viz-dot viz-hover" r="5" hidden/>`;
  svg += `<rect class="viz-hit wide" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" tabindex="0" aria-label="${esc(t('Running profit. Ends at {v}. Use left and right arrows to move.', { v: money(last.total) }))}"/>`;
  el.innerHTML = svg + '</svg>';
  const tt = tip(el);
  const sv = el.querySelector('svg');
  const cross = sv.querySelector('.viz-cross');
  const dot = sv.querySelector('.viz-hover');
  const hit = sv.querySelector('.viz-hit');
  let cur = pts.length - 1;
  const at = (i) => {
    cur = Math.max(0, Math.min(pts.length - 1, i));
    const p = pts[cur];
    const sc = el.clientWidth / W;
    cross.setAttribute('x1', x(cur));
    cross.setAttribute('x2', x(cur));
    cross.removeAttribute('hidden');
    dot.setAttribute('cx', x(cur));
    dot.setAttribute('cy', y(p.total));
    dot.removeAttribute('hidden');
    tt.show(x(cur) * sc, y(p.total) * sc, p.label, [
      { cls: 'viz-line-key', value: money(p.total), label: t('Running profit') },
      { value: money(p.income - p.cost), label: t('This period') },
    ]);
  };
  const off = () => {
    cross.setAttribute('hidden', '');
    dot.setAttribute('hidden', '');
    tt.hide();
  };
  hit.addEventListener('pointermove', (ev) => {
    const r = sv.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (W / r.width);
    at(pts.length === 1 ? 0 : Math.round(((px - m.l) / iw) * (pts.length - 1)));
  });
  hit.addEventListener('pointerleave', off);
  hit.addEventListener('blur', off);
  hit.addEventListener('focus', () => at(cur));
  hit.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') {
      at(cur - 1);
      ev.preventDefault();
    }
    if (ev.key === 'ArrowRight') {
      at(cur + 1);
      ev.preventDefault();
    }
  });
  return last.total;
}

// ---------- Chart: profit by crop (gain dark, loss red, labels carry the sign) ----------
export function cropChart(el, crops, onPick) {
  const W = Math.max(300, el.clientWidth || 700);
  const row = 34;
  const lab = Math.min(150, W * 0.32);
  const valw = 64;
  const H = crops.length * row + 8;
  const min = Math.min(0, ...crops.map((c) => c.profit));
  const max = Math.max(0, ...crops.map((c) => c.profit));
  const span = max - min || 1;
  const iw = W - lab - valw * (min < 0 ? 2 : 1);
  const x0 = lab + (min < 0 ? valw : 0) + (-min / span) * iw;
  const sx = (v) => (Math.abs(v) / span) * iw;
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(t('Profit by crop'))}">`;
  svg += `<line class="viz-grid base" x1="${x0}" x2="${x0}" y1="0" y2="${H - 4}"/>`;
  crops.forEach((c, i) => {
    const yy = 4 + i * row;
    const bh = 18;
    const by = yy + (row - bh) / 2 - 2;
    const w = Math.max(c.profit ? 2 : 0, sx(c.profit));
    const pos = c.profit >= 0;
    const fit = Math.max(6, Math.floor((lab - 14) / 7));
    const name = c.crop.length > fit ? c.crop.slice(0, fit - 1).trimEnd() + '…' : c.crop;
    const r = Math.min(4, w);
    svg += `<text class="viz-label" x="${lab - 10}" y="${by + 13}" text-anchor="end">${esc(name)}</text>`;
    svg += pos
      ? `<path class="viz-gain" d="M${x0},${by}H${x0 + w - r}Q${x0 + w},${by} ${x0 + w},${by + r}V${by + bh - r}Q${x0 + w},${by + bh} ${x0 + w - r},${by + bh}H${x0}Z"/>`
      : `<path class="viz-loss" d="M${x0},${by}H${x0 - w + r}Q${x0 - w},${by} ${x0 - w},${by + r}V${by + bh - r}Q${x0 - w},${by + bh} ${x0 - w + r},${by + bh}H${x0}Z"/>`;
    svg += `<text class="viz-value" x="${pos ? x0 + w + 6 : x0 - w - 6}" y="${by + 13}" text-anchor="${pos ? 'start' : 'end'}">${pos ? '+' : ''}${short(c.profit)}</text>`;
    svg += `<rect class="viz-hit" data-i="${i}" x="0" y="${yy - 2}" width="${W}" height="${row}" tabindex="0" role="button" aria-label="${esc(c.crop)}: ${esc(t('profit'))} ${money(c.profit)}"/>`;
  });
  el.innerHTML = svg + '</svg>';
  const tt = tip(el);
  el.querySelectorAll('.viz-hit').forEach((r) => {
    const c = crops[r.dataset.i];
    const show = () => {
      el.querySelectorAll('.viz-hit.on').forEach((x) => x.classList.remove('on'));
      r.classList.add('on');
      const sc = el.clientWidth / W;
      tt.show((x0 + (c.profit >= 0 ? sx(c.profit) / 2 : -sx(c.profit) / 2)) * sc, (Number(r.getAttribute('y')) + 6) * sc, c.crop, [
        { value: money(c.profit), label: t('Profit') },
        { cls: 'viz-income', value: money(c.income), label: t('Income') },
        { cls: 'viz-cost', value: money(c.cost), label: t('Costs') },
      ]);
    };
    const hide = () => {
      r.classList.remove('on');
      tt.hide();
    };
    r.addEventListener('pointerenter', show);
    r.addEventListener('focus', show);
    r.addEventListener('pointerleave', hide);
    r.addEventListener('blur', hide);
    if (onPick) {
      r.addEventListener('click', () => onPick(c.crop));
      r.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          onPick(c.crop);
        }
      });
    }
  });
}

// ---------- Bars and trees ----------
export function rankBars(el, rows, total, empty) {
  const max = rows.length ? rows[0][1] : 1;
  el.innerHTML = rows.length
    ? rows.map(([n, v]) => `<li><span class="bar-label">${esc(n)}</span><span class="bar-track"><i data-w="${Math.max(1, Math.round((v / max) * 100))}"></i></span><span class="bar-val">${money(v)} · ${total ? Math.round((v / total) * 100) : 0}%</span></li>`).join('')
    : `<li class="muted small">${esc(empty || t('Nothing in this selection.'))}</li>`;
  el.querySelectorAll('i[data-w]').forEach((i) => (i.style.width = `${i.dataset.w}%`));
}
/** Cost categories with their items folded underneath. */
export function categoryTree(el, list, total) {
  const cats = {};
  for (const e of list) {
    const c = cats[e.category || t('Other')] || (cats[e.category || t('Other')] = { total: 0, subs: {} });
    c.total += e.amount;
    const sub = e.sub || t('(no item)');
    c.subs[sub] = (c.subs[sub] || 0) + e.amount;
  }
  const rows = Object.entries(cats).sort((a, b) => b[1].total - a[1].total);
  const max = rows.length ? rows[0][1].total : 1;
  el.innerHTML = rows.length
    ? rows
        .map(
          ([n, c]) => `<li class="tree-item"><details>
      <summary><span class="bar-label">${esc(n)}</span><span class="bar-track"><i data-w="${Math.max(1, Math.round((c.total / max) * 100))}"></i></span><span class="bar-val">${money(c.total)} · ${total ? Math.round((c.total / total) * 100) : 0}%</span></summary>
      <ul class="sub-list">${Object.entries(c.subs).sort((a, b) => b[1] - a[1]).map(([sn, v]) => `<li><span>${esc(sn)}</span><span class="num">${money(v)}</span></li>`).join('')}</ul>
    </details></li>`,
        )
        .join('')
    : `<li class="muted small">${esc(t('No running costs in this selection.'))}</li>`;
  el.querySelectorAll('i[data-w]').forEach((i) => (i.style.width = `${i.dataset.w}%`));
}

// ---------- Tables ----------
export const cycleSort = (a, b) => {
  const na = Number((String(a).match(/\d+/) || [])[0]);
  const nb = Number((String(b).match(/\d+/) || [])[0]);
  return na && nb && na !== nb ? na - nb : String(a).localeCompare(String(b));
};
export function cycleTable(el, crops, onPick, perArea) {
  const row = (label, c, cls = '', extra = '') => `<tr class="${cls}"><th scope="row">${label}</th><td class="num">${money(c.cost)}</td><td class="num">${money(c.income)}</td>
    <td class="num"><span class="${c.profit < 0 ? 'neg' : ''}">${money(c.profit)}</span></td><td class="num">${pct(c.margin)}</td><td class="num">${pct(c.roc)}</td><td class="num hide-sm">${c.count}</td>${perArea ? `<td class="num hide-sm">${extra}</td>` : ''}</tr>`;
  el.innerHTML =
    `<thead><tr><th>${esc(t('Crop and cycle'))}</th><th class="num">${esc(t('Own costs'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Profit'))}</th><th class="num">${esc(t('Margin'))}</th><th class="num">${esc(t('Return on costs'))}</th><th class="num hide-sm">${esc(t('Records'))}</th>${perArea ? `<th class="num hide-sm">${esc(perArea.label)}</th>` : ''}</tr></thead><tbody>` +
    (crops.length
      ? crops
          .map((c) => {
            const cyc = Object.entries(c.cycles).filter(([k]) => k).sort((a, b) => cycleSort(a[0], b[0]));
            const showCycles = cyc.length > 1 || (cyc.length === 1 && c.cycles['']);
            return (
              row(`<button class="link crop-pick" type="button" data-crop="${esc(c.crop)}">${esc(c.crop)}</button>${cyc.length === 1 && !showCycles ? `<span class="sub">${esc(cyc[0][0])}</span>` : ''}`, c, 'crop-row', perArea ? perArea.value(c) : '') +
              (showCycles ? [...cyc, ...(c.cycles[''] ? [[t('No cycle'), c.cycles['']]] : [])].map(([k, v]) => row(`<span class="cycle-name">${esc(k)}</span>`, v, 'cycle-row')).join('') : '')
            );
          })
          .join('')
      : `<tr><td colspan="8" class="muted">${esc(t('No crop records in this selection.'))}</td></tr>`) +
    '</tbody>';
  el.querySelectorAll('.crop-pick').forEach((b) => b.addEventListener('click', () => onPick && onPick(b.dataset.crop)));
}

export function yieldTable(el, list) {
  const g = {};
  for (const e of list) {
    if (e.type !== 'income' || !(Number(e.quantity) > 0)) continue;
    const k = `${e.crop}\u0000${e.cycle || ''}\u0000${e.unit || ''}`;
    const r = g[k] || (g[k] = { crop: e.crop, cycle: e.cycle || '', unit: e.unit || '', qty: 0, amount: 0, min: Infinity, max: 0, n: 0 });
    r.qty += Number(e.quantity);
    r.amount += e.amount;
    r.n++;
    const p = e.amount / Number(e.quantity);
    r.min = Math.min(r.min, p);
    r.max = Math.max(r.max, p);
  }
  const rows = Object.values(g).sort((a, b) => a.crop.localeCompare(b.crop) || cycleSort(a.cycle, b.cycle));
  const price = (v) => money(v, { decimals: 2 });
  el.innerHTML = rows.length
    ? `<thead><tr><th>${esc(t('Crop'))}</th><th>${esc(t('Cycle'))}</th><th class="num">${esc(t('Harvested'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Average price'))}</th><th class="num hide-sm">${esc(t('Price range'))}</th><th class="num hide-sm">${esc(t('Sales'))}</th></tr></thead><tbody>` +
      rows
        .map(
          (r) => `<tr><th scope="row">${esc(r.crop)}</th><td>${esc(r.cycle) || '<span class="muted">—</span>'}</td><td class="num">${r.qty.toLocaleString()} ${esc(r.unit)}</td><td class="num">${money(r.amount)}</td>
        <td class="num">${price(r.amount / r.qty)}${r.unit ? ` / ${esc(r.unit)}` : ''}</td><td class="num hide-sm">${r.n > 1 && r.max - r.min > 0.005 ? `${price(r.min)} – ${price(r.max)}` : '<span class="muted">—</span>'}</td><td class="num hide-sm">${r.n}</td></tr>`,
        )
        .join('') +
      '</tbody>'
    : `<tbody><tr><td class="muted">${esc(t('No sales with a quantity in this selection. Add the quantity and unit when you record a sale.'))}</td></tr></tbody>`;
}

export function peopleTable(el, list) {
  const g = {};
  for (const e of list) {
    if (!e.party) continue;
    const r = g[e.party] || (g[e.party] = { name: e.party, paid: 0, received: 0, cats: {}, n: 0 });
    if (e.type === 'income') r.received += e.amount;
    else {
      r.paid += e.amount;
      r.cats[e.category || t('Other')] = (r.cats[e.category || t('Other')] || 0) + e.amount;
    }
    r.n++;
  }
  const rows = Object.values(g).sort((a, b) => b.paid + b.received - (a.paid + a.received));
  el.innerHTML = rows.length
    ? `<thead><tr><th>${esc(t('Person or business'))}</th><th class="num">${esc(t('Paid to them'))}</th><th class="hide-sm">${esc(t('For'))}</th><th class="num">${esc(t('Income through them'))}</th></tr></thead><tbody>` +
      rows
        .map(
          (r) => `<tr><th scope="row">${esc(r.name)}<span class="sub">${esc(t('{n} records', { n: r.n }))}</span></th><td class="num">${r.paid ? money(r.paid) : '<span class="muted">—</span>'}</td>
        <td class="small hide-sm">${Object.entries(r.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${esc(c)} <span class="muted">${money(v)}</span>`).join('<br>') || '<span class="muted">—</span>'}</td>
        <td class="num">${r.received ? money(r.received) : '<span class="muted">—</span>'}</td></tr>`,
        )
        .join('') +
      '</tbody>'
    : `<tbody><tr><td class="muted">${esc(t('Fill in “Paid to” or “Sold to” on your records to see totals for each person.'))}</td></tr></tbody>`;
}

export function pivotTable(el, list, lists) {
  const costs = list.filter((e) => e.type !== 'income');
  const qs = [...new Set(costs.map((e) => `${e.date.slice(0, 4)} ${quarterOf(e.date)}`))].sort();
  const cats = {};
  for (const e of costs) {
    const c = cats[e.category || t('Other')] || (cats[e.category || t('Other')] = { total: 0 });
    const q = `${e.date.slice(0, 4)} ${quarterOf(e.date)}`;
    c[q] = (c[q] || 0) + e.amount;
    c.total += e.amount;
  }
  const rows = Object.entries(cats).sort((a, b) => b[1].total - a[1].total);
  if (!rows.length) {
    el.innerHTML = `<tbody><tr><td class="muted">${esc(t('No costs in this selection.'))}</td></tr></tbody>`;
    return;
  }
  const colTot = (q) => rows.reduce((s, [, c]) => s + (c[q] || 0), 0);
  el.innerHTML = `<thead><tr><th>${esc(t('Category'))}</th>${qs.map((q) => `<th class="num">${q.replace(' ', '<br>')}</th>`).join('')}<th class="num">${esc(t('Total'))}</th></tr></thead>
    <tbody>${rows.map(([n, c]) => `<tr><th scope="row">${esc(n)}${isCapital(lists, n) ? ` <span class="tag">${esc(t('Investment'))}</span>` : ''}</th>${qs.map((q) => `<td class="num">${c[q] ? money(c[q]) : '<span class="muted">—</span>'}</td>`).join('')}<td class="num"><strong>${money(c.total)}</strong></td></tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">${esc(t('Total'))}</th>${qs.map((q) => `<td class="num">${money(colTot(q))}</td>`).join('')}<td class="num">${money(rows.reduce((s, [, c]) => s + c.total, 0))}</td></tr></tfoot>`;
}

// ---------- Livestock: animal groups with batches and head counts ----------
const isHead = (u) => /^head$/i.test(String(u || '').trim());
export function livestockTable(el, list, lists, onPick) {
  const blank = () => ({ cost: 0, income: 0, capital: 0, bought: 0, sold: 0, count: 0 });
  const groups = {};
  for (const e of list) {
    const g = groups[e.crop] || (groups[e.crop] = { name: e.crop, ...blank(), batches: {} });
    const b = g.batches[e.cycle || ''] || (g.batches[e.cycle || ''] = blank());
    const k = classify(lists, e);
    const qty = Number(e.quantity) || 0;
    for (const x of [g, b]) {
      x.count++;
      if (k === 'income') x.income += e.amount;
      else if (k === 'capital') x.capital += e.amount;
      else x.cost += e.amount;
      if (isHead(e.unit) && qty > 0) {
        if (e.type === 'income') x.sold += qty;
        else if (/animal purchase|breeding stock/i.test(e.category || '')) x.bought += qty;
      }
    }
  }
  const count = (n) => (n ? n.toLocaleString() : '<span class="muted">—</span>');
  const row = (label, x, cls = '') => {
    const profit = x.income - x.cost;
    const heads = Math.max(x.bought, x.sold);
    return `<tr class="${cls}"><th scope="row">${label}</th><td class="num">${money(x.cost)}</td><td class="num">${money(x.income)}</td>
      <td class="num"><span class="${profit < 0 ? 'neg' : ''}">${money(profit)}</span></td><td class="num">${x.income ? pct(profit / x.income) : '—'}</td>
      <td class="num hide-sm">${x.capital ? money(x.capital) : '<span class="muted">—</span>'}</td><td class="num hide-sm">${count(x.bought)}</td><td class="num hide-sm">${count(x.sold)}</td>
      <td class="num">${heads && x.cost ? money(x.cost / heads) : '<span class="muted">—</span>'}</td></tr>`;
  };
  el.innerHTML =
    `<thead><tr><th>${esc(t('Animal group and batch'))}</th><th class="num">${esc(t('Running costs'))}</th><th class="num">${esc(t('Income'))}</th><th class="num">${esc(t('Profit'))}</th><th class="num">${esc(t('Margin'))}</th><th class="num hide-sm">${esc(t('Invested'))}</th><th class="num hide-sm">${esc(t('Head bought'))}</th><th class="num hide-sm">${esc(t('Head sold'))}</th><th class="num">${esc(t('Cost per head'))}</th></tr></thead><tbody>` +
    Object.values(groups)
      .sort((a, b) => b.income - b.cost - (a.income - a.cost))
      .map((g) => {
        const named = Object.entries(g.batches).filter(([k]) => k).sort((a, b) => cycleSort(a[0], b[0]));
        const showBatches = named.length > 1 || (named.length === 1 && g.batches['']);
        return (
          row(`<button class="link crop-pick" type="button" data-crop="${esc(g.name)}">${esc(g.name)}</button>${named.length === 1 && !showBatches ? `<span class="sub">${esc(named[0][0])}</span>` : ''}`, g, 'crop-row') +
          (showBatches ? [...named, ...(g.batches[''] ? [[t('No batch'), g.batches['']]] : [])].map(([k, v]) => row(`<span class="cycle-name">${esc(k)}</span>`, v, 'cycle-row')).join('') : '')
        );
      })
      .join('') +
    '</tbody>';
  el.querySelectorAll('.crop-pick').forEach((b) => b.addEventListener('click', () => onPick && onPick(b.dataset.crop)));
}

export const tiles = (rows) =>
  rows.map(([l, v, s, cls]) => `<div class="kpi"><div class="label">${esc(l)}</div><div class="value ${cls || ''}">${v}</div>${s ? `<div class="sub">${esc(s)}</div>` : ''}</div>`).join('');
export { pct };
