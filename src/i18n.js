// Interface text. Every visible string goes through t(), keyed by its English wording, so a new
// language is one file in src/locales/ that maps English → translation. Missing entries fall back
// to English. {name} placeholders are filled from the second argument.
import { prefs } from './util.js';

const LOCALES = {
  en: { name: 'English', strings: {} },
};

let current = 'en';

export function setLanguage(code) {
  current = LOCALES[code] ? code : 'en';
  prefs.set('lang', current);
  document.documentElement.lang = current;
}

export const languages = () => Object.entries(LOCALES).map(([value, l]) => ({ value, label: l.name }));
export const language = () => current;

export function t(text, vars) {
  let s = LOCALES[current]?.strings[text] ?? text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return s;
}

setLanguage(prefs.get('lang', 'en'));
