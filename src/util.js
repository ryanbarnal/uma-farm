// Small helpers shared by every view.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/** YYYY-MM-DD in the device's own time zone (toISOString would give the UTC date). */
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => isoDate();
export const num = (v) => {
  const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export const groupBy = (arr, key) => {
  const m = new Map();
  for (const x of arr) {
    const k = typeof key === 'function' ? key(x) : x[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};
export const sortBy = (arr, f, dir = 1) => [...arr].sort((a, b) => (f(a) > f(b) ? dir : f(a) < f(b) ? -dir : 0));

/** Safe localStorage for small per-device conveniences (last view, filters). */
export const prefs = {
  get(k, d = null) {
    try {
      const v = localStorage.getItem('uma:' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('uma:' + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};

/** Lucide-style line icons, drawn inline so the app works offline. */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  cow: '<path d="M8 8h8l1 6.5A5 5 0 0 1 12 20a5 5 0 0 1-5-5.5z"/><path d="M8 9C6 9 4 8 3 6c2 0 4 .3 5.2 1.3M16 9c2 0 4-1 5-3-2 0-4 .3-5.2 1.3M9 4l-.5 3M15 4l.5 3"/><path d="M9.5 16.5a2.6 2.6 0 0 0 5 0"/>',
  sprout: '<path d="M7 20h10M12 20v-9"/><path d="M12 11C12 7 9 4 4 4c0 4 3 7 8 7Z"/><path d="M12 13c0-4 3-7 8-7 0 4-3 7-8 7Z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  tags: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  printer: '<path d="M6 9V2h12v7"/><rect x="6" y="14" width="12" height="8"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M15 8l2 2"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
};
export const icon = (name, size = 18) =>
  `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/** Brief message at the bottom of the window. */
export function toast(msg, ms = 2600) {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

/**
 * A modal dialog. `body` is HTML; `onOk(form)` returns false (or a message string) to keep it open.
 * Resolves with the result of onOk, or null when cancelled.
 */
export function dialog({ title, body, ok = 'Save', cancel = 'Cancel', danger = false, wide = false, onOk, onOpen }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'dlg' + (wide ? ' wide' : '');
    d.innerHTML = `<form method="dialog" novalidate>
      <header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-x aria-label="Close">${icon('x')}</button></header>
      <div class="dlg-body">${body}</div>
      <p class="err" hidden></p>
      <footer>${cancel ? `<button type="button" class="btn" data-x>${esc(cancel)}</button>` : ''}${ok ? `<button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button>` : ''}</footer>
    </form>`;
    document.body.append(d);
    const form = d.querySelector('form');
    const err = d.querySelector('.err');
    let result = null;
    const close = () => {
      d.close();
      d.remove();
      resolve(result);
    };
    d.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', close));
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      close();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = onOk ? await onOk(form) : true;
      if (r === false) return;
      if (typeof r === 'string') {
        err.textContent = r;
        err.hidden = false;
        return;
      }
      result = r;
      close();
    });
    d.showModal();
    onOpen?.(form, d);
    const first = form.querySelector('.dlg-body input:not([type=hidden]), .dlg-body select, .dlg-body textarea');
    first?.focus();
  });
}

export const confirmDialog = (title, message, ok = 'Delete', danger = true) =>
  dialog({ title, body: `<p>${esc(message)}</p>`, ok, danger, onOk: () => true });

/** Download bytes as a file. On the desktop app this opens a Save dialog. */
export async function saveFile(name, data, type = 'application/octet-stream') {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  if (window.desktop?.saveAs) return window.desktop.saveAs(name, bytes);
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

/** Ask for a file. Resolves with a File or null. */
export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept });
    input.addEventListener('change', () => resolve(input.files[0] || null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

/** Options for a <select>. items: strings or {value,label}. */
export const options = (items, selected, placeholder) =>
  (placeholder != null ? `<option value="">${esc(placeholder)}</option>` : '') +
  items
    .map((x) => {
      const v = typeof x === 'object' ? x.value : x;
      const l = typeof x === 'object' ? x.label : x;
      return `<option value="${esc(v)}"${String(v) === String(selected ?? '') ? ' selected' : ''}>${esc(l)}</option>`;
    })
    .join('');

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

/**
 * A dropdown of suggestions under a text box (a replacement for <datalist>, which the desktop app
 * doesn't show reliably). `items()` returns strings or { value, group } objects; the box still takes
 * any text typed. Choosing an item fires 'change' on the box.
 */
export function combo(input, items) {
  const host = input.closest('dialog') || document.body;
  const ul = document.createElement('ul');
  ul.className = 'combo';
  ul.hidden = true;
  host.append(ul);
  input.setAttribute('autocomplete', 'off');
  input.classList.add('has-combo');
  let shown = [];
  let at = -1;
  const place = () => {
    const r = input.getBoundingClientRect();
    const below = innerHeight - r.bottom;
    ul.style.left = r.left + 'px';
    ul.style.width = Math.max(r.width, 200) + 'px';
    if (below < 220 && r.top > below) {
      ul.style.top = '';
      ul.style.bottom = innerHeight - r.top + 2 + 'px';
      ul.style.maxHeight = Math.min(280, r.top - 12) + 'px';
    } else {
      ul.style.bottom = '';
      ul.style.top = r.bottom + 2 + 'px';
      ul.style.maxHeight = Math.min(280, below - 12) + 'px';
    }
  };
  const open = (filter) => {
    const all = (items() || []).map((x) => (typeof x === 'string' ? { value: x } : x)).filter((x) => x.value);
    const q = filter ? input.value.trim().toLowerCase() : '';
    shown = q ? all.filter((x) => x.value.toLowerCase().includes(q)) : all;
    at = -1;
    if (!shown.length || input.disabled || input.readOnly) return close();
    let g = null;
    ul.innerHTML = shown
      .map((x, i) => {
        const head = x.group && x.group !== g ? `<li class="combo-group" role="presentation">${esc((g = x.group))}</li>` : '';
        return `${head}<li role="option" data-i="${i}" aria-selected="${x.value === input.value}">${esc(x.value)}</li>`;
      })
      .join('');
    ul.hidden = false;
    place();
    ul.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => {
    ul.hidden = true;
    at = -1;
  };
  const pick = (i) => {
    input.value = shown[i].value;
    close();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const mark = () => {
    ul.querySelectorAll('[data-i]').forEach((li) => li.classList.toggle('on', Number(li.dataset.i) === at));
    ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  input.addEventListener('focus', () => open(false));
  input.addEventListener('click', () => ul.hidden && open(false));
  input.addEventListener('input', (e) => e.isTrusted && open(true));
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (ul.hidden) return open(false);
      at = Math.max(0, Math.min(shown.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
      mark();
    } else if (e.key === 'Enter' && !ul.hidden && at >= 0) {
      e.preventDefault();
      pick(at);
    } else if (e.key === 'Escape' && !ul.hidden) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') close();
  });
  ul.addEventListener('mousedown', (e) => e.preventDefault());
  ul.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) pick(Number(li.dataset.i));
  });
  input.closest('.dlg-body')?.addEventListener('scroll', close);
  addEventListener('resize', close);
  return { open, close };
}
