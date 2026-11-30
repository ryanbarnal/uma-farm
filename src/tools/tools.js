// Free farm tools: planting calendar, seed and plants, fertilizer, crop budget and break-even,
// feed, due dates and pasture stocking. Used inside Uma Farm (#/tools) and on the standalone
// tools page. Everything is worked out in the browser; only the calendar fetches climate data.
import { esc, icon, options, prefs, num, today, isoDate } from '../util.js';
import { t } from '../i18n.js';
import { money, number, monthName, areaUnit, date as fmtDate } from '../format.js';
import { CROPS, N_SOURCES, P_SOURCES, K_SOURCES, GESTATION, ANIMALS } from './data.js';
import { findPlaces, climate, fitCrop, MOIST_SHARE } from './climate.js';

export const TOOLS = [
  { id: 'calendar', title: 'Planting calendar', icon: 'calendar', text: 'When to plant and harvest, fitted to the climate where you farm.' },
  { id: 'seed', title: 'Seed and plants', icon: 'sprout', text: 'Seed needed for an area, and how many plants a spacing gives.' },
  { id: 'fertilizer', title: 'Fertilizer', icon: 'box', text: 'Bags of urea, DAP, potash and others to meet a crop’s N, P and K needs.' },
  { id: 'budget', title: 'Crop budget and break-even', icon: 'chart', text: 'Costs, expected sales, profit, and the price and yield you need to break even.' },
  { id: 'feed', title: 'Feed', icon: 'target', text: 'Daily and total feed for a group of animals, and what it costs.' },
  { id: 'due', title: 'Due dates', icon: 'calendar', text: 'Birth and hatching dates for cattle, pigs, goats, sheep, poultry and more.' },
  { id: 'stocking', title: 'Pasture stocking', icon: 'sprout', text: 'How many animals a pasture can carry through the year.' },
];

// ---- Units: the tools follow the farm's units (metric or imperial) ----
const imperial = () => areaUnit() === 'acre';
const HA = 0.40468564224; // ha per acre
const LB = 0.45359237; // kg per lb
const A = () => (imperial() ? t('acres') : t('hectares'));
const a1 = () => (imperial() ? t('acre') : t('ha'));
const W = () => (imperial() ? 'lb' : 'kg');
const toHa = (x) => (imperial() ? x * HA : x);
const fromKg = (kg) => (imperial() ? kg / LB : kg);
const toKg = (x) => (imperial() ? x * LB : x);
const perArea = (kgPerHa) => (imperial() ? (kgPerHa / LB) * HA : kgPerHa); // kg/ha → lb/acre
const fromPerArea = (x) => (imperial() ? (x * LB) / HA : x); // lb/acre → kg/ha
const LEN = () => (imperial() ? 'in' : 'cm');
const toCm = (x) => (imperial() ? x * 2.54 : x);
const fromCm = (cm) => (imperial() ? cm / 2.54 : cm);

const field = (label, input, hint = '') => `<label class="field"><span>${esc(label)}</span>${input}${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</label>`;
const numIn = (name, value, attrs = '') => `<input name="${name}" inputmode="decimal" value="${esc(value)}" ${attrs}>`;
const out = (label, value, sub = '') => `<div class="kpi"><div class="label">${esc(label)}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const cropOptions = (filter, sel) => {
  const groups = [...new Set(CROPS.filter(filter).map((c) => c.group))];
  return groups.map((g) => `<optgroup label="${esc(t(g))}">${CROPS.filter((c) => c.group === g && filter(c)).map((c) => `<option${c.crop === sel ? ' selected' : ''}>${esc(c.crop)}</option>`).join('')}</optgroup>`).join('');
};
const cropBy = (name) => CROPS.find((c) => c.crop === name) || CROPS[0];
const round = (v, d = 1) => number(v, v >= 100 ? 0 : d);

/** Draws the tools index (no id) or one tool. `link(id)` returns the href for a tool. */
export function renderTools(el, id, link) {
  const tool = TOOLS.find((x) => x.id === id);
  if (!tool) {
    el.innerHTML = `<div class="page-head"><div><h1>${esc(t('Farm tools'))}</h1><p>${esc(t('Free calculators and a planting calendar for farms anywhere.'))}</p></div></div>
      <div class="tool-grid">${TOOLS.map((x) => `<a class="card tool-card" href="${link(x.id)}">${icon(x.icon, 20)}<h2>${esc(t(x.title))}</h2><p class="muted">${esc(t(x.text))}</p></a>`).join('')}</div>
      <p class="small muted section">${esc(t('Figures are typical starting points. Check seed packets, product labels, soil tests and your local agriculture office.'))}</p>`;
    return;
  }
  el.innerHTML = `<div class="page-head"><div><p class="small"><a class="muted" href="${link('')}">${esc(t('Farm tools'))}</a></p><h1>${esc(t(tool.title))}</h1><p>${esc(t(tool.text))}</p></div></div><div id="tool"></div>`;
  ({ calendar, seed, fertilizer, budget, feed, due, stocking })[id](el.querySelector('#tool'));
}

/** Wires a form so every change recalculates, and remembers the inputs on this device. */
function live(box, key, html, calc) {
  box.innerHTML = html;
  const form = box.querySelector('form');
  const saved = prefs.get('tool:' + key, null);
  if (saved) for (const [k, v] of Object.entries(saved)) if (form.elements[k] && form.elements[k].type !== 'hidden') form.elements[k].value = v;
  const run = (e) => {
    const d = Object.fromEntries(new FormData(form).entries());
    prefs.set('tool:' + key, d);
    calc(d, form, e);
  };
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', (e) => e.preventDefault());
  run();
  return form;
}

// ---------------- Planting calendar ----------------
function calendar(box) {
  let place = prefs.get('tool:place', null);
  let group = prefs.get('tool:calgroup', '');
  const groups = [...new Set(CROPS.map((c) => c.group))];
  box.innerHTML = `
    <div class="filters">
      <div class="search" style="flex:1 1 260px"><span>${icon('search', 16)}</span><input id="cal-q" type="search" placeholder="${esc(t('Find your town or city'))}" autocomplete="off"></div>
      <button class="btn" id="cal-geo" type="button">${esc(t('Use my location'))}</button>
      <select id="cal-group" aria-label="${esc(t('Crops'))}">${options(groups.map((g) => ({ value: g, label: t(g) })), group, t('All crops'))}</select>
    </div>
    <div id="cal-results" class="card" hidden style="padding:6px;margin:-6px 0 14px"></div>
    <p class="small muted" id="cal-note"></p>
    <div class="table-wrap cal" id="cal"></div>`;
  const q = box.querySelector('#cal-q');
  const results = box.querySelector('#cal-results');
  let timer;
  q.addEventListener('input', () => {
    clearTimeout(timer);
    if (q.value.trim().length < 2) return (results.hidden = true);
    timer = setTimeout(async () => {
      let list = [];
      try {
        list = await findPlaces(q.value.trim());
      } catch {
        results.innerHTML = `<p class="muted small" style="padding:8px">${esc(t('Place search needs an internet connection.'))}</p>`;
        results.hidden = false;
        return;
      }
      results.innerHTML = list.length
        ? list.map((p, i) => `<button type="button" class="place" data-i="${i}"><b>${esc(p.label)}</b> <span class="muted small">${esc(p.sub)}</span></button>`).join('')
        : `<p class="muted small" style="padding:8px">${esc(t('No places found.'))}</p>`;
      results.hidden = false;
      results.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => choose(list[b.dataset.i])));
    }, 300);
  });
  box.querySelector('#cal-geo').addEventListener('click', () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => choose({ label: t('Your location'), sub: '', lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }),
      () => (box.querySelector('#cal-note').textContent = t('Location was not shared. Search for your town instead.')),
    );
  });
  box.querySelector('#cal-group').addEventListener('change', (e) => {
    group = e.target.value;
    prefs.set('tool:calgroup', group);
    draw();
  });
  const choose = (p) => {
    place = p;
    prefs.set('tool:place', p);
    results.hidden = true;
    q.value = '';
    draw();
  };

  async function draw() {
    const note = box.querySelector('#cal-note');
    const cal = box.querySelector('#cal');
    let cl = null;
    if (place) {
      note.textContent = t('Fitting the calendar to the climate at {p}…', { p: place.label });
      try {
        cl = await climate(place);
      } catch {
        cl = null;
      }
    }
    note.innerHTML = cl
      ? `${esc(t('Fitted to the average climate at {p}, {a}–{b}.', { p: place.label, a: cl.from, b: cl.to }))} ${esc(t('Rain-fed crops are planted when rain and soil water cover at least half of what crops use, and it stays the right temperature for the whole crop.'))} <button type="button" class="link" id="cal-clear">${esc(t('Clear place'))}</button>`
      : place
        ? esc(t('Could not load the climate for {p}, so this is the general calendar.', { p: place.label }))
        : esc(t('A general calendar. Find your town to fit the months to the rain and temperature where you farm.'));
    box.querySelector('#cal-clear')?.addEventListener('click', () => {
      place = null;
      prefs.set('tool:place', null);
      draw();
    });
    const now = new Date().getMonth() + 1;
    const dry = (i) => cl && cl.mm[i] < MOIST_SHARE * cl.et[i];
    const cold = (i) => cl && (cl.t[i] < 10 || cl.tn[i] < 2);
    const shade = (i) => (cold(i) ? ' cold' : dry(i) ? ' dry' : '');
    const months = Array.from({ length: 12 }, (_, i) => monthName(i + 1));
    const crops = CROPS.filter((c) => !group || c.group === group);
    const row = (title, sub, vals) => `<tr><th scope="row">${esc(title)}<span class="sub">${esc(sub)}</span></th>${vals.map((v, i) => `<td class="m${shade(i)}">${esc(v)}</td>`).join('')}</tr>`;
    cal.innerHTML = `<table>
      <thead><tr><th>${esc(t('Crop'))}</th>${months.map((m, i) => `<th class="m${i + 1 === now ? ' now' : ''}">${esc(m)}</th>`).join('')}</tr></thead>
      <tbody>${crops.map((c) => {
        const f = cl ? fitCrop(c, cl) : { plant: c.plant, harvest: c.harvest, note: '' };
        const n = f.note || c.note || '';
        return `<tr><th scope="row">${esc(c.crop)}${n ? `<span class="sub">${esc(t(n))}</span>` : ''}</th>${months.map((m, i) => {
          const p = f.plant.includes(i + 1), h = f.harvest.includes(i + 1);
          const cls = p && h ? 'both' : p ? 'plant' : h ? 'harvest' : '';
          const label = p && h ? t('plant and harvest') : p ? t('plant') : h ? t('harvest') : '';
          return `<td class="m${shade(i)}">${cls ? `<i class="${cls}" title="${esc(m)}: ${esc(label)}"></i><span class="sr">${esc(m)}: ${esc(label)}</span>` : ''}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody>
      ${cl ? `<tfoot>${row(t('Rain'), t('mm a month'), cl.mm)}${row(t('Crop water use'), t('mm a month'), cl.et)}${row(t('Temperature'), '°C', cl.t.map((v) => Math.round(v)))}</tfoot>` : ''}
    </table>`;
    let key = box.querySelector('.cal-key');
    if (!key) {
      key = document.createElement('p');
      key.className = 'small muted cal-key';
      cal.after(key);
    }
    key.innerHTML = `<span class="k plant"></span>${esc(t('Plant'))} <span class="k harvest"></span>${esc(t('Harvest'))} ${cl ? `<span class="k dry"></span>${esc(t('Dry month'))} <span class="k cold"></span>${esc(t('Cold month'))}` : ''}`;
  }
  draw();
}

// ---------------- Seed and plants ----------------
function seed(box) {
  const c0 = CROPS.find((c) => c.seed || c.plants);
  live(
    box,
    'seed',
    `<form class="cols">
      <div class="card"><h2 style="margin-bottom:12px">${esc(t('Seed needed'))}</h2><div class="grid">
        ${field(t('Crop'), `<select name="crop">${cropOptions((c) => c.seed || c.plants, c0.crop)}</select>`)}
        ${field(t('Area ({u})', { u: A() }), numIn('area', 1))}
        ${field(t('Seed rate ({w} per {a})', { w: W(), a: a1() }), numIn('rate', ''), t('Filled in from the crop; change it to match your seed'))}
        ${field(t('Germination (%)'), numIn('germ', 85))}
        ${field(t('Seed price per {w}', { w: W() }), numIn('price', '', `placeholder="${esc(t('Optional'))}"`))}
      </div><div class="kpis section" data-out1></div></div>
      <div class="card"><h2 style="margin-bottom:12px">${esc(t('Plants from spacing'))}</h2><div class="grid">
        ${field(t('Between rows ({l})', { l: LEN() }), numIn('row', ''))}
        ${field(t('Between plants in a row ({l})', { l: LEN() }), numIn('inrow', ''))}
        ${field(t('Layout'), `<select name="layout">${options([{ value: 'square', label: t('Rows (square or rectangle)') }, { value: 'tri', label: t('Staggered (triangle)') }], 'square')}</select>`)}
      </div><div class="kpis section" data-out2></div></div>
    </form>`,
    (d, form, e) => {
      const c = cropBy(d.crop);
      if (e?.target?.name === 'crop' || d.row === '') {
        form.elements.rate.value = c.seed ? round(perArea(c.seed), 2) : '';
        form.elements.row.value = round(fromCm(c.spacing[0]), 1);
        form.elements.inrow.value = round(fromCm(c.spacing[1]), 1);
        d = Object.fromEntries(new FormData(form).entries());
      }
      const ha = toHa(num(d.area));
      const rowM = toCm(num(d.row)) / 100;
      const inM = toCm(num(d.inrow)) / 100;
      const perM2 = rowM && inM ? (1 / (rowM * inM)) * (d.layout === 'tri' ? 1.155 : 1) : 0;
      const plants = perM2 * ha * 10000;
      const germ = Math.min(100, Math.max(1, num(d.germ) || 100)) / 100;
      const seedKg = (fromPerArea(num(d.rate)) * ha) / germ;
      const o1 = form.querySelector('[data-out1]');
      o1.innerHTML = c.seed
        ? out(t('Seed to buy'), `${round(fromKg(seedKg), 2)} ${W()}`, esc(t('Includes extra for {g}% germination', { g: Math.round(germ * 100) }))) + (num(d.price) ? out(t('Seed cost'), money(fromKg(seedKg) * num(d.price))) : '')
        : out(t('Planting material'), `${number(Math.round((c.plants * ha) / germ), 0)}`, esc(t('cuttings or transplants')));
      form.querySelector('[data-out2]').innerHTML =
        out(t('Plants'), number(Math.round(plants), 0)) + out(t('Plants per {a}', { a: a1() }), number(Math.round(perM2 * (imperial() ? 4046.86 : 10000)), 0)) + out(t('Plants per {u}', { u: imperial() ? 'ft²' : 'm²' }), round(imperial() ? perM2 / 10.764 : perM2, 2));
    },
  );
}

// ---------------- Fertilizer ----------------
function fertilizer(box) {
  const src = (list, name) => options(list.map(([n, a, b, c]) => ({ value: n, label: `${n} (${a}-${b}-${c})` })), name);
  live(
    box,
    'fert',
    `<form><div class="cols">
      <div class="card"><h2 style="margin-bottom:12px">${esc(t('What the crop needs'))}</h2><div class="grid">
        ${field(t('Crop'), `<select name="crop">${cropOptions((c) => c.npk, 'Maize / Corn')}</select>`)}
        ${field(t('Area ({u})', { u: A() }), numIn('area', 1))}
        ${field(t('N ({w}/{a})', { w: W(), a: a1() }), numIn('n', ''))}
        ${field(t('P₂O₅ ({w}/{a})', { w: W(), a: a1() }), numIn('p', ''))}
        ${field(t('K₂O ({w}/{a})', { w: W(), a: a1() }), numIn('k', ''))}
      </div><p class="small muted" style="margin-top:8px">${esc(t('Filled in from the crop. A soil test gives the best numbers.'))}</p></div>
      <div class="card"><h2 style="margin-bottom:12px">${esc(t('Products'))}</h2><div class="grid">
        ${field(t('Phosphorus from'), `<select name="ps">${src(P_SOURCES, 'DAP')}</select>`)}
        ${field(t('Potassium from'), `<select name="ks">${src(K_SOURCES, 'Muriate of potash (MOP)')}</select>`)}
        ${field(t('Nitrogen from'), `<select name="ns">${src(N_SOURCES, 'Urea')}</select>`)}
        ${field(t('Bag size ({w})', { w: W() }), numIn('bag', imperial() ? 50 : 50))}
        ${field(t('Price per bag: phosphorus'), numIn('pp', '', `placeholder="${esc(t('Optional'))}"`))}
        ${field(t('Price per bag: potassium'), numIn('kp', '', `placeholder="${esc(t('Optional'))}"`))}
        ${field(t('Price per bag: nitrogen'), numIn('np', '', `placeholder="${esc(t('Optional'))}"`))}
      </div></div></div>
      <div class="section" data-out></div></form>`,
    (d, form, e) => {
      const c = cropBy(d.crop);
      if (e?.target?.name === 'crop' || d.n === '') {
        ['n', 'p', 'k'].forEach((k, i) => (form.elements[k].value = Math.round(perArea(c.npk[i]))));
        d = Object.fromEntries(new FormData(form).entries());
      }
      const ha = toHa(num(d.area));
      const need = ['n', 'p', 'k'].map((k) => fromPerArea(num(d[k])) * ha); // kg
      const P = P_SOURCES.find((x) => x[0] === d.ps), K = K_SOURCES.find((x) => x[0] === d.ks), N = N_SOURCES.find((x) => x[0] === d.ns);
      const pKg = P[2] ? need[1] / (P[2] / 100) : 0;
      const kKg = K[3] ? need[2] / (K[3] / 100) : 0;
      const nFromOthers = (pKg * P[1] + kKg * K[1]) / 100;
      const nKg = Math.max(0, need[0] - nFromOthers) / (N[1] / 100);
      const bagKg = toKg(num(d.bag) || 50);
      const rows = [
        [P[0], pKg, num(d.pp)],
        [K[0], kKg, num(d.kp)],
        [N[0], nKg, num(d.np)],
      ].filter((r) => r[1] > 0.05);
      const total = rows.reduce((s, r) => s + (r[2] ? Math.ceil(r[1] / bagKg) * r[2] : 0), 0);
      form.querySelector('[data-out]').innerHTML = rows.length
        ? `<div class="table-wrap"><table><thead><tr><th>${esc(t('Product'))}</th><th class="num">${esc(W())}</th><th class="num">${esc(t('Bags'))}</th><th class="num">${esc(t('Per {a}', { a: a1() }))}</th><th class="num">${esc(t('Cost'))}</th></tr></thead>
          <tbody>${rows.map(([n, kg, price]) => `<tr><td>${esc(n)}</td><td class="num">${round(fromKg(kg))}</td><td class="num">${round(kg / bagKg)}</td><td class="num">${round(fromKg(kg) / (num(d.area) || 1))} ${esc(W())}</td><td class="num">${price ? money(Math.ceil(kg / bagKg) * price) : '—'}</td></tr>`).join('')}</tbody>
          ${total ? `<tfoot><tr><td>${esc(t('Total (whole bags)'))}</td><td></td><td></td><td></td><td class="num">${money(total)}</td></tr></tfoot>` : ''}</table></div>
          ${nFromOthers > need[0] ? `<p class="small muted" style="margin-top:8px">${esc(t('The phosphorus product already gives all the nitrogen needed.'))}</p>` : ''}
          <p class="small muted" style="margin-top:8px">${esc(t('Put the phosphorus and potassium in at planting. Split the nitrogen into two or three side-dressings. Always follow the product label.'))}</p>`
        : `<p class="muted">${esc(t('Nothing to apply with these numbers.'))}</p>`;
    },
  );
}

// ---------------- Crop budget and break-even ----------------
function budget(box) {
  const DEFAULT = [[t('Seed'), ''], [t('Fertilizer'), ''], [t('Crop protection'), ''], [t('Land preparation'), ''], [t('Labor'), ''], [t('Harvest and hauling'), ''], [t('Other'), '']];
  let lines = prefs.get('tool:budgetlines', DEFAULT);
  const draw = () => {
    live(
      box,
      'budget',
      `<form><div class="cols">
        <div class="card"><h2 style="margin-bottom:12px">${esc(t('The crop'))}</h2><div class="grid">
          ${field(t('Area ({u})', { u: A() }), numIn('area', 1))}
          ${field(t('Expected yield per {a}', { a: a1() }), numIn('yield', ''))}
          ${field(t('Unit'), `<input name="unit" value="${esc(W())}">`)}
          ${field(t('Price per unit'), numIn('price', ''))}
        </div></div>
        <div class="card"><h2 style="margin-bottom:12px">${esc(t('Costs for the whole area'))}</h2>
          <table class="lines"><tbody>${lines.map(([n, v], i) => `<tr><td><input name="ln${i}" value="${esc(n)}" aria-label="${esc(t('Item'))}"></td><td style="width:40%"><input name="lv${i}" inputmode="decimal" value="${esc(v)}" aria-label="${esc(t('Amount'))}"></td></tr>`).join('')}</tbody></table>
          <div class="actions" style="margin-top:8px"><button type="button" class="btn sm" data-addline>${icon('plus', 14)}${esc(t('Add line'))}</button><button type="button" class="btn sm ghost" data-reset>${esc(t('Clear'))}</button></div>
        </div></div>
        <div class="kpis section" data-out></div></form>`,
      (d, form) => {
        lines = lines.map((_, i) => [d['ln' + i] ?? '', d['lv' + i] ?? '']);
        prefs.set('tool:budgetlines', lines);
        const area = num(d.area);
        const cost = lines.reduce((s, l) => s + num(l[1]), 0);
        const qty = num(d.yield) * area;
        const revenue = qty * num(d.price);
        const profit = revenue - cost;
        const unit = d.unit || '';
        form.querySelector('[data-out]').innerHTML =
          out(t('Total cost'), money(cost), area ? esc(`${money(cost / area)} / ${a1()}`) : '') +
          out(t('Sales'), money(revenue), qty ? esc(`${number(qty, 0)} ${unit}`) : '') +
          out(t('Profit'), `<span class="${profit < 0 ? 'neg' : ''}">${money(profit)}</span>`, area ? esc(`${money(profit / area)} / ${a1()}`) : '') +
          out(t('Break-even price'), qty ? money(cost / qty, { decimals: 2 }) : '—', esc(t('per {u}', { u: unit }))) +
          out(t('Break-even yield'), num(d.price) && area ? `${number(cost / num(d.price) / area, 1)}` : '—', esc(t('{u} per {a}', { u: unit, a: a1() }))) +
          out(t('Return on costs'), cost ? `${Math.round((profit / cost) * 100)}%` : '—');
      },
    );
    box.querySelector('[data-addline]').addEventListener('click', () => {
      lines.push(['', '']);
      draw();
    });
    box.querySelector('[data-reset]').addEventListener('click', () => {
      lines = DEFAULT;
      prefs.set('tool:budgetlines', lines);
      draw();
    });
  };
  draw();
}

// ---------------- Feed ----------------
function feed(box) {
  live(
    box,
    'feed',
    `<form class="card"><div class="grid">
      ${field(t('Animal'), `<select name="animal">${options(ANIMALS.map((a) => a[0]), 'Pig (grower)')}</select>`)}
      ${field(t('Number of animals'), numIn('head', 10))}
      ${field(t('Average live weight ({w})', { w: W() }), numIn('weight', ''))}
      ${field(t('Daily intake (% of live weight, dry matter)'), numIn('pct', ''))}
      ${field(t('Feed dry matter (%)'), numIn('dm', 88), t('About 88% for grain and pellets, 20–30% for fresh grass, 35% for silage'))}
      ${field(t('Days'), numIn('days', 30))}
      ${field(t('Feed price per {w}', { w: W() }), numIn('price', '', `placeholder="${esc(t('Optional'))}"`))}
    </div><div class="kpis section" data-out></div></form>`,
    (d, form, e) => {
      const a = ANIMALS.find((x) => x[0] === d.animal) || ANIMALS[0];
      if (e?.target?.name === 'animal' || d.weight === '') {
        form.elements.weight.value = round(fromKg(a[2]), 1);
        form.elements.pct.value = a[1];
        d = Object.fromEntries(new FormData(form).entries());
      }
      const dmKg = toKg(num(d.weight)) * (num(d.pct) / 100);
      const asFed = dmKg / (Math.max(1, num(d.dm)) / 100);
      const total = asFed * num(d.head) * num(d.days);
      form.querySelector('[data-out]').innerHTML =
        out(t('Per animal a day'), `${round(fromKg(asFed), 2)} ${W()}`, esc(t('as fed'))) +
        out(t('Whole group a day'), `${round(fromKg(asFed * num(d.head)))} ${W()}`) +
        out(t('For {n} days', { n: num(d.days) }), `${round(fromKg(total))} ${W()}`) +
        (num(d.price) ? out(t('Feed cost'), money(fromKg(total) * num(d.price)), esc(`${money(fromKg(asFed) * num(d.price), { decimals: 2 })} ${t('per animal a day')}`)) : '');
    },
  );
}

// ---------------- Due dates ----------------
function due(box) {
  live(
    box,
    'due',
    `<form class="card"><div class="grid">
      ${field(t('Animal'), `<select name="sp">${options(GESTATION.map((g) => ({ value: g[0], label: `${t(g[0])} · ${g[1]} ${t('days')}` })), 'Goat')}</select>`)}
      ${field(t('Date mated, bred or eggs set'), `<input type="date" name="date" value="${today()}">`)}
    </div><div class="kpis section" data-out></div><div data-steps></div></form>`,
    (d, form) => {
      const g = GESTATION.find((x) => x[0] === d.sp) || GESTATION[0];
      if (!d.date) return;
      const add = (n) => {
        const x = new Date(d.date + 'T00:00:00');
        x.setDate(x.getDate() + n);
        return isoDate(x);
      };
      const dueDate = add(g[1]);
      const left = Math.round((new Date(dueDate + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
      const eggs = /eggs/i.test(g[0]);
      form.querySelector('[data-out]').innerHTML =
        out(eggs ? t('Hatching') : t('Due date'), esc(fmtDate(dueDate)), left >= 0 ? esc(t('in {n} days', { n: left })) : esc(t('{n} days ago', { n: -left }))) +
        out(t('Watch from'), esc(fmtDate(add(g[1] - g[2])))) +
        out(t('Until'), esc(fmtDate(add(g[1] + g[2]))));
      form.querySelector('[data-steps]').innerHTML = eggs
        ? `<p class="small muted">${esc(t('Turn eggs at least three times a day until 3 days before hatching, then stop turning and raise the humidity.'))} ${esc(t('Stop turning on {d}.', { d: fmtDate(add(g[1] - 3)) }))}</p>`
        : `<p class="small muted">${esc(t('Move her to a clean, quiet place a week or two before the due date ({d}), and have someone check on her often around the date.', { d: fmtDate(add(g[1] - 10)) }))}</p>`;
    },
  );
}

// ---------------- Pasture stocking ----------------
function stocking(box) {
  const tUnit = imperial() ? t('tons (short) per acre a year') : t('tonnes per hectare a year');
  live(
    box,
    'stock',
    `<form class="card"><div class="grid">
      ${field(t('Grazing area ({u})', { u: A() }), numIn('area', 5))}
      ${field(t('Forage grown (dry matter, {u})', { u: tUnit }), numIn('yield', imperial() ? 3.5 : 8), t('Roughly 2–5 in dry pasture, 6–15 in good tropical or irrigated grass'))}
      ${field(t('Share eaten (%)'), numIn('use', 50), t('Leave about half so the grass grows back'))}
      ${field(t('Animal'), `<select name="animal">${options(ANIMALS.filter((a) => a[1] <= 3.5 && a[2] > 20).map((a) => a[0]), 'Beef cattle')}</select>`)}
      ${field(t('Average live weight ({w})', { w: W() }), numIn('weight', ''))}
      ${field(t('Days grazed'), numIn('days', 365))}
    </div><div class="kpis section" data-out></div></form>`,
    (d, form, e) => {
      const a = ANIMALS.find((x) => x[0] === d.animal) || ANIMALS[0];
      if (e?.target?.name === 'animal' || d.weight === '') {
        form.elements.weight.value = round(fromKg(a[2]), 0);
        d = Object.fromEntries(new FormData(form).entries());
      }
      const ha = toHa(num(d.area));
      const dmKgHa = imperial() ? (num(d.yield) * 907.185) / HA : num(d.yield) * 1000;
      const available = dmKgHa * ha * (num(d.use) / 100);
      const perHeadDay = toKg(num(d.weight)) * (a[1] / 100);
      const head = perHeadDay && num(d.days) ? available / (perHeadDay * num(d.days)) : 0;
      form.querySelector('[data-out]').innerHTML =
        out(t('Animals it can carry'), number(Math.floor(head), 0), esc(t('for {n} days', { n: num(d.days) }))) +
        out(t('Per {a}', { a: a1() }), round(head / (num(d.area) || 1), 1)) +
        out(t('Forage available'), `${round(fromKg(available) / 1000)} ${imperial() ? 'klb' : 't'}`, esc(t('dry matter')));
    },
  );
}
