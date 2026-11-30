// Money, numbers, dates and units, following the farm's own settings so the app works anywhere.
import { t } from './i18n.js';

let farm = { currency: 'USD', units: 'metric', locale: undefined };
const cache = new Map();

export function useFarmFormat(f) {
  farm = { currency: f?.currency || guessCurrency(), units: f?.units || 'metric', locale: undefined };
  cache.clear();
}

const nf = (key, opts) => {
  if (!cache.has(key)) cache.set(key, new Intl.NumberFormat(farm.locale, opts));
  return cache.get(key);
};

/** 12,345 in the farm's currency, no decimals unless small. */
export function money(n, { decimals, sign = false } = {}) {
  const v = Number(n) || 0;
  const d = decimals ?? (Math.abs(v) < 100 && v % 1 ? 2 : 0);
  try {
    const s = nf(`m${d}`, { style: 'currency', currency: farm.currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(v));
    return (v < 0 ? '−' : sign && v > 0 ? '+' : '') + s;
  } catch {
    return (v < 0 ? '−' : '') + farm.currency + ' ' + Math.abs(v).toFixed(d);
  }
}

/** Short form for charts: 1.2k, 3.4M. */
export const compact = (n) => nf('c', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(n) || 0);
export const number = (n, d = 2) => nf(`n${d}`, { maximumFractionDigits: d }).format(Number(n) || 0);
export const percent = (n) => (Number.isFinite(n) ? nf('p', { style: 'percent', maximumFractionDigits: 0 }).format(n) : '—');

export const currencySymbol = () => {
  try {
    return nf('sym', { style: 'currency', currency: farm.currency }).formatToParts(0).find((p) => p.type === 'currency')?.value || farm.currency;
  } catch {
    return farm.currency;
  }
};

export function date(iso, style = 'medium') {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString(farm.locale, style === 'short' ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}
export const monthName = (m, style = 'short') => new Date(2000, m - 1, 1).toLocaleDateString(farm.locale, { month: style });

// ---- Units ----
const HA_PER = { ha: 1, acre: 0.40468564224, m2: 0.0001 };
export const areaUnit = () => (farm.units === 'imperial' ? 'acre' : 'ha');
export const areaLabel = (u = areaUnit()) => ({ ha: t('ha'), acre: t('acre'), m2: 'm²' })[u] || u;
/** Convert an area to the farm's display unit. */
export const toAreaUnit = (value, from = 'ha') => (Number(value) || 0) * (HA_PER[from] || 1) / HA_PER[areaUnit()];
export const weightUnit = () => (farm.units === 'imperial' ? 'lb' : 'kg');

// ---- Currency and country guesses for a brand-new farm ----
const REGION_CURRENCY = {
  US: 'USD', PH: 'PHP', GB: 'GBP', AU: 'AUD', NZ: 'NZD', CA: 'CAD', IN: 'INR', ID: 'IDR', MY: 'MYR', SG: 'SGD',
  TH: 'THB', VN: 'VND', JP: 'JPY', KR: 'KRW', CN: 'CNY', BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP',
  PE: 'PEN', ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS', EG: 'EGP', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', IE: 'EUR', PT: 'EUR', BE: 'EUR', AT: 'EUR', FI: 'EUR', GR: 'EUR',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', TR: 'TRY', AE: 'AED', SA: 'SAR', IL: 'ILS', TZ: 'TZS', UG: 'UGX', ET: 'ETB',
};
export function guessRegion() {
  try {
    const loc = new Intl.Locale(navigator.language || 'en-US');
    return (loc.maximize().region || 'US').toUpperCase();
  } catch {
    return 'US';
  }
}
export const guessCurrency = () => REGION_CURRENCY[guessRegion()] || 'USD';
export const guessUnits = () => (['US', 'LR', 'MM'].includes(guessRegion()) ? 'imperial' : 'metric');

export function currencies() {
  let list = [];
  try {
    list = Intl.supportedValuesOf('currency');
  } catch {
    list = [...new Set(Object.values(REGION_CURRENCY))];
  }
  const names = new Intl.DisplayNames(undefined, { type: 'currency' });
  return list.map((c) => ({ value: c, label: `${c} · ${names.of(c) || c}` }));
}

const REGIONS = 'AF AL DZ AO AR AM AU AT AZ BD BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CF TD CL CN CO KM CD CG CR CI HR CU CY CZ DK DJ DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GT GN GW GY HT HN HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KR KW KG LA LV LB LS LR LY LT LU MG MW MY MV ML MT MR MU MX MD MN ME MA MZ MM NA NP NL NZ NI NE NG MK NO OM PK PA PG PY PE PH PL PT QA RO RU RW SA SN RS SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM UG UA AE GB US UY UZ VU VE VN YE ZM ZW'.split(' ');
export function countries() {
  const names = new Intl.DisplayNames(undefined, { type: 'region' });
  return REGIONS.map((c) => ({ value: c, label: names.of(c) || c })).sort((a, b) => a.label.localeCompare(b.label));
}
export const countryName = (c) => {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(c) || c;
  } catch {
    return c;
  }
};
