// Climate-fitted planting months for any place on Earth. Ported from the ryanbarnal.com farm page.
//
// The months come from the climate at the chosen place, averaged over the last five full years
// (Open-Meteo historical data, free and keyless): rain against crop water use (FAO's growing-period
// rule: a month is moist when rain is at least half the reference evapotranspiration), plus average
// temperature against each crop's minimum and, for cool-season crops, maximum. Soil holds about
// 100 mm of water from wet months (FAO's usual figure), which carries crops into drier ones.
import { prefs } from '../util.js';

const MOIST = 0.5, HARDY = 0.35, NIGHT_FROST = 2, SOIL = 100;
const LANG = (navigator.language || 'en').slice(0, 2).toLowerCase();

/** Towns and cities anywhere, from the Open-Meteo place search. */
export async function findPlaces(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&language=${encodeURIComponent(LANG)}&format=json`);
  const j = r.ok ? await r.json() : {};
  const seen = new Set();
  return (j.results || [])
    .filter((x) => /^PPL|^ADM/.test(x.feature_code || ''))
    .map((x) => {
      const area = x.admin1 && x.admin1 !== x.name ? x.admin1 : '';
      return { label: [x.name, area].filter(Boolean).join(', '), sub: x.country || '', lat: x.latitude, lon: x.longitude, cc: x.country_code || '' };
    })
    .filter((p) => {
      const k = p.label + '|' + p.sub;
      return !seen.has(k) && seen.add(k);
    })
    .slice(0, 8);
}

export async function climate(l) {
  const key = `climate:${(+l.lat).toFixed(2)},${(+l.lon).toFixed(2)}`;
  const hit = prefs.get(key);
  if (hit && Array.isArray(hit.mm) && hit.mm.length === 12) return hit;
  const y = new Date().getFullYear() - 1;
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${l.lat}&longitude=${l.lon}&start_date=${y - 4}-01-01&end_date=${y}-12-31` +
    '&daily=precipitation_sum,et0_fao_evapotranspiration,temperature_2m_mean,temperature_2m_min&timezone=auto';
  const r = await fetch(url);
  if (!r.ok) throw new Error('climate');
  const d = (await r.json()).daily;
  const z = () => Array(12).fill(0);
  const rain = z(), et = z(), t = z(), tn = z(), days = z(), years = new Set();
  d.time.forEach((day, i) => {
    const m = +day.slice(5, 7) - 1;
    rain[m] += d.precipitation_sum[i] ?? 0;
    et[m] += d.et0_fao_evapotranspiration[i] ?? 0;
    t[m] += d.temperature_2m_mean[i] ?? 0;
    tn[m] += d.temperature_2m_min[i] ?? 0;
    days[m]++;
    years.add(day.slice(0, 4));
  });
  const n = years.size || 1;
  const out = {
    mm: rain.map((v) => Math.round(v / n)),
    et: et.map((v) => Math.round(v / n)),
    t: t.map((v, i) => +(v / (days[i] || 1)).toFixed(1)),
    tn: tn.map((v, i) => +(v / (days[i] || 1)).toFixed(1)),
    from: y - 4,
    to: y,
    south: l.lat < 0,
  };
  prefs.set(key, out);
  return out;
}

function soilStore(cl) {
  const start = Array(12).fill(0);
  let s = 0;
  for (let k = 0; k < 36; k++) {
    const m = k % 12;
    start[m] = s;
    s = Math.min(SOIL, Math.max(0, s + cl.mm[m] - cl.et[m]));
  }
  return start;
}

export const wrap = (m) => ((m - 1 + 120) % 12) + 1;
const DEFAULT_MIN = { rainfed: 15, hardy: 18, irrigated: 10, perennial: 18 };

/** Planting and harvest months for one crop in one climate: { plant, harvest, note }. */
export function fitCrop(c, cl) {
  const plantBase = (c.plant || []).map(Number);
  const harvestBase = (c.harvest || []).map(Number);
  const water = c.water || 'irrigated';
  const minT = Number(c.min_temp) > 0 ? Number(c.min_temp) : DEFAULT_MIN[water] || 10;
  const maxT = Number(c.max_temp) > 0 ? Number(c.max_temp) : 99;
  const days = Number(c.days) > 0 ? Number(c.days) : 0;
  const span = days ? Math.max(1, Math.ceil(days / 30)) : 2;
  const at = (arr, m) => arr[wrap(m) - 1];
  const soil = soilStore(cl);
  const moist = (m, f = MOIST) => at(cl.mm, m) + at(soil, m) >= f * at(cl.et, m);
  const lasts = (m, f) => {
    let p = at(soil, m), e = 0;
    for (let k = 0; k < span; k++) {
      p += at(cl.mm, m + k);
      e += at(cl.et, m + k);
    }
    return p >= f * e;
  };
  const humid = (m) => at(cl.mm, m) >= at(cl.et, m);
  const warm = (m) => at(cl.t, m) >= minT && at(cl.tn, m) >= NIGHT_FROST;
  const cool = (m) => at(cl.t, m) <= maxT;
  // Seed goes in a little cooler than the crop needs to grow: the planting month may be up to 3 °C below.
  const warmFor = (m) => {
    if (at(cl.t, m) < minT - 3 || at(cl.tn, m) < NIGHT_FROST) return false;
    for (let k = 0; k < span; k++) if (k && !warm(m + k)) return false;
    for (let k = 0; k < span; k++) if (!cool(m + k)) return false;
    return true;
  };
  const coldest = Math.min(...cl.t);
  const harvestFrom = (plant) => (days ? [...new Set(plant.map((m) => wrap(m + Math.round(days / 30))))] : plant.length ? harvestBase : []);
  let plant = plantBase, harvest = harvestBase, note = '';

  if (water === 'rainfed' || water === 'hardy') {
    const f = water === 'hardy' ? HARDY : MOIST;
    plant = [];
    for (let m = 1; m <= 12; m++) if (moist(m, f) && moist(m + 1, f * 0.7) && lasts(m, f) && warmFor(m)) plant.push(m);
    harvest = harvestFrom(plant);
    if (!plant.length) {
      const anyWarm = [...Array(12)].some((_, i) => warmFor(i + 1));
      note = anyWarm ? 'Too dry here for rain-fed planting. Plant only with irrigation.' : cl.t.every((v) => v > maxT) ? 'Too warm here: it needs months averaging under ' + maxT + ' °C. Try highlands.' : `No stretch of ${span} months here is the right temperature for it.`;
    }
  } else if (water === 'irrigated') {
    plant = [];
    for (let m = 1; m <= 12; m++) if (warmFor(m)) plant.push(m);
    harvest = days ? harvestFrom(plant) : harvestBase.filter((m) => warm(m));
    if (!plant.length) note = cl.t.every((v) => v > maxT) ? 'Too warm here: it needs months averaging under ' + maxT + ' °C. Try highlands.' : `Too cold outdoors here. Grow under cover: it needs months averaging ${minT} °C or more.`;
    else if (plant.length < 12) note = maxT <= 25 ? 'A cool-season crop: plant in the cooler months. Water in dry spells.' : 'Outdoors in the warm months. Water in dry spells.';
  } else if (water === 'perennial') {
    const chilly = (m) => at(cl.t, m) < 10 || at(cl.tn, m) < NIGHT_FROST;
    const springs = [];
    for (let m = 1; m <= 12; m++) if (chilly(m - 1) && !chilly(m)) springs.push(m);
    if (minT >= 13 && coldest < minT) {
      plant = [];
      harvest = [];
      note = `Needs a warmer climate: the coldest month here averages ${coldest} °C, and it needs about ${minT} °C.`;
    } else if ([...Array(12)].every((_, i) => chilly(i + 1))) {
      plant = [];
      harvest = [];
      note = 'Too cold here all year for this crop outdoors.';
    } else if (springs.length) {
      plant = [];
      springs.forEach((s) => {
        for (let k = 0; k < 2; k++) if (!chilly(s + k)) plant.push(wrap(s + k));
      });
      plant = [...new Set(plant)].sort((a, b) => a - b);
      harvest = shiftHarvest(harvestBase, cl).filter((m) => !chilly(m));
      note = 'Plant in spring, once frosts are over.';
    } else {
      const onsets = [];
      for (let m = 1; m <= 12; m++) if (humid(m) && !humid(m - 1)) onsets.push(m);
      if (onsets.length) {
        plant = [];
        onsets.forEach((o) => {
          for (let k = 0; k < 3; k++) if (humid(o + k)) plant.push(wrap(o + k));
        });
        plant = [...new Set(plant)].sort((a, b) => a - b);
        note = 'Plant at the start of the rains.';
      } else if ([...Array(12)].every((_, i) => humid(i + 1))) {
        plant = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        note = 'Rain all year here: plant in any month, best not in the very wettest weeks.';
      } else {
        plant = [];
        note = 'No month here has more rain than crops use. Plant only with irrigation.';
      }
      harvest = shiftHarvest(harvestBase, cl);
    }
  }
  return { plant, harvest, note };
}

// Harvest months in the crop list are for the northern hemisphere; south of the equator they move six months.
function shiftHarvest(months, cl) {
  return cl.south ? months.map((m) => wrap(m + 6)) : months;
}

export const MOIST_SHARE = MOIST;
