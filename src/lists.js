// A farm's dropdown lists and the rules that sort records into income, running costs and investments.
// Ported from the ryanbarnal.com farm tracker and made general enough for farms anywhere.

// Crop and animal ideas offered when adding a new one.
export const IDEAS = [
  ['Field crops', ['Maize / Corn', 'Rice', 'Wheat', 'Soybean', 'Sorghum', 'Barley', 'Cassava', 'Potato', 'Sweet potato', 'Peanut', 'Cotton', 'Sugarcane', 'Silage corn']],
  ['Vegetables', ['Tomato', 'Onion', 'Cabbage', 'Lettuce', 'Pepper', 'Eggplant', 'Okra', 'Beans', 'Squash', 'Cucumber', 'Carrot', 'Leafy greens', 'Mixed vegetables']],
  ['Tree and plantation crops', ['Coconut', 'Cacao', 'Coffee', 'Banana', 'Mango', 'Citrus', 'Avocado', 'Apple', 'Olive', 'Oil palm', 'Rubber', 'Durian', 'Grapes']],
  ['Livestock', ['Pigs', 'Cattle (beef)', 'Dairy cows', 'Goats', 'Sheep', 'Layer hens', 'Broilers', 'Native chickens', 'Ducks', 'Fish pond', 'Bees']],
];

export const KINDS = {
  cycle: 'Crop with seasons or cycles',
  perennial: 'Tree or long-term crop',
  livestock: 'Livestock (animal group)',
  shared: 'Shared farm costs',
  other: 'Other',
};

const PERENNIAL = /cacao|coconut|banana|coffee|rubber|tree|mango|durian|citrus|avocado|apple|olive|palm|grape|orchard|calamansi|lanzones|rambutan|jackfruit|pomelo/i;
const LIVESTOCK = /\b(pigs?|hogs?|swine|piglets?|goats?|sheep|cattle|cows?|bulls?|carabaos?|buffalo|chickens?|hens?|layers?|broilers?|poultry|ducks?|turkeys?|fish|tilapia|bees?|rabbits?|dairy)\b/i;

const LIVESTOCK_CATEGORIES = [
  { name: 'Feed', capital: false, subs: ['Starter', 'Grower', 'Finisher', 'Forage and silage', 'Supplements'] },
  { name: 'Health and vet', capital: false, subs: ['Vaccines', 'Deworming', 'Vet fees', 'Medicine'] },
  { name: 'Animal purchase', capital: false, subs: ['Fattening stock', 'Chicks and piglets', 'Transport'] },
  { name: 'Livestock labor', capital: false, subs: ['Caretaker wages'] },
  { name: 'Breeding stock', capital: true, subs: ['Breeding females', 'Breeding males'] },
  { name: 'Pens and housing', capital: true, subs: ['Pens', 'Fencing', 'Feeders and waterers'] },
];

export const DEFAULT_LISTS = {
  crops: [{ name: 'Farm-wide', kind: 'shared', note: 'Costs shared by the whole farm: fuel, vehicle, upkeep, buildings, water' }],
  categories: [
    { name: 'Production supplies', capital: false, subs: ['Seeds and seedlings', 'Fertilizer', 'Crop protection', 'Fuel and transport', 'Packaging', 'Farm supplies'] },
    { name: 'Labor and hired services', capital: false, subs: ['Land preparation', 'Machinery hire', 'Planting', 'Fertilizer application', 'Spraying and weeding', 'Harvesting'] },
    { name: 'Wages and shares', capital: false, subs: ['Wages', 'Harvest share', 'Commission'] },
    { name: 'Equipment and vehicles', capital: false, subs: ['Small tools', 'Repairs and maintenance'] },
    { name: 'Overheads', capital: false, subs: ['Electricity', 'Water', 'Rent and lease', 'Insurance', 'Permits and fees', 'Interest'] },
    { name: 'Farm infrastructure', capital: true, subs: ['Buildings', 'Irrigation', 'Water system', 'Fencing', 'Solar and power'] },
    { name: 'Machinery', capital: true, subs: ['Tractor', 'Implements', 'Vehicle'] },
    { name: 'Land', capital: true, subs: ['Land purchase', 'Title and taxes', 'Legal fees'] },
    ...LIVESTOCK_CATEGORIES,
  ],
  incomeTypes: ['Harvest sale', 'Animal sale', 'Egg sale', 'Milk sale', 'Meat sale', 'Breeding fee', 'Grants and subsidies', 'Other income'],
  units: ['kg', 'lb', 'tonne', 'sack', 'bag', 'crate', 'L', 'pcs', 'bundle', 'head', 'dozen', 'tray', 'ha', 'acre', 'day', 'hour', 'trip', 'lot'],
  paymentModes: ['Cash', 'Bank transfer', 'Mobile money', 'Card', 'Check', 'Credit'],
  fundSources: ['Farm income', 'Own money', 'Loan'],
  people: [],
};

/** Fills missing parts of a farm's saved lists with the defaults. */
export function withDefaults(l) {
  const out = structuredClone(DEFAULT_LISTS);
  if (l && typeof l === 'object') for (const k of Object.keys(DEFAULT_LISTS)) if (Array.isArray(l[k]) && l[k].length) out[k] = l[k];
  return out;
}

export const cropInfo = (lists, name) => (lists.crops || []).find((c) => c.name === name);
export function cropKind(lists, name) {
  const c = cropInfo(lists, name);
  if (c) return c.kind;
  if (/farm-wide|whole farm|shared|overhead/i.test(name || '')) return 'shared';
  if (LIVESTOCK.test(name || '')) return 'livestock';
  return PERENNIAL.test(name || '') ? 'perennial' : 'cycle';
}
export const guessKind = (name) => cropKind({ crops: [] }, name);
export const isLivestock = (lists, name) => cropKind(lists, name) === 'livestock';

export function isCapital(lists, category) {
  const c = (lists.categories || []).find((x) => x.name === category);
  if (c) return !!c.capital;
  return /infrastructure|machinery|land\b|titling|capital|breeding stock|housing/i.test(category || '');
}

/** income · capital (investment) · shared (farm-wide running cost) · direct (one crop or animal group). */
export function classify(lists, r) {
  if (r.type === 'income') return 'income';
  if (isCapital(lists, r.category)) return 'capital';
  if (cropKind(lists, r.crop) === 'shared') return 'shared';
  return 'direct';
}

/** Suggestions for the cycle / batch / year-planted field. */
export function cycleSuggestions(lists, crop, used = [], year = new Date().getFullYear()) {
  const kind = cropKind(lists, crop);
  if (kind === 'shared' || kind === 'other') return { label: '', items: [] };
  const mine = [...new Set(used.filter(Boolean))];
  if (kind === 'livestock') return { label: 'Batch', items: [...new Set([...mine, 'Breeding herd', `Batch ${year}-A`, `Batch ${year}-B`])] };
  if (kind === 'perennial') {
    const ys = [];
    for (let y = year; y >= year - 30; y--) ys.push(`Planted ${y}`);
    return { label: 'Year planted', items: [...new Set([...mine, ...ys])] };
  }
  const nums = mine.map((c) => Number((String(c).match(/(?:cycle|season)\s*(\d+)/i) || [])[1])).filter(Boolean);
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  const list = [];
  for (let n = 1; n <= Math.max(next, 3); n++) list.push(`Cycle ${n}`);
  return { label: 'Cycle or season', items: [...new Set([...mine, ...list, `${year} wet season`, `${year} dry season`])] };
}

export const quarterOf = (d) => `Q${Math.floor((Number(String(d).slice(5, 7)) - 1) / 3) + 1}`;

/** "Corn – Cycle 1" → { crop: 'Corn', cycle: 'Cycle 1' } (for workbooks exported by the old tracker). */
export function splitCostCenter(name) {
  const m = String(name || '').match(/^(.*?)\s*[–—-]\s*(cycle\s*\d+.*|batch\b.*|breeding herd.*|planted\s*\d{4}.*)$/i);
  return m ? { crop: m[1].trim(), cycle: m[2].replace(/^cycle/i, 'Cycle').trim() } : { crop: String(name || '').trim(), cycle: '' };
}
