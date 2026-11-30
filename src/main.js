import './style.css';
import { $, esc, icon, options, prefs, toast } from './util.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { useFarmFormat } from './format.js';
import { platform } from './platform.js';
import * as sync from './sync.js';
import dashboard from './views/dashboard.js';
import records from './views/records.js';
import crops from './views/crops.js';
import livestock from './views/livestock.js';
import reports from './views/reports.js';
import budget from './views/budget.js';
import stock from './views/stock.js';
import listsView from './views/lists.js';
import settings, { newFarm } from './views/settings.js';
import tools from './views/tools.js';
import { editRecord } from './views/record-form.js';

const ROUTES = {
  dashboard: { view: dashboard, label: 'Dashboard', icon: 'home', tab: true },
  records: { view: records, label: 'Records', icon: 'list', tab: true },
  crops: { view: crops, label: 'Crops', icon: 'sprout', tab: true },
  livestock: { view: livestock, label: 'Livestock', icon: 'cow', tab: true },
  reports: { view: reports, label: 'Reports', icon: 'chart', tab: true },
  budget: { view: budget, label: 'Budget', icon: 'target' },
  stock: { view: stock, label: 'Inventory', icon: 'box' },
  lists: { view: listsView, label: 'Lists', icon: 'tags' },
  tools: { view: tools, label: 'Farm tools', icon: 'calendar' },
  settings: { view: settings, label: 'Settings', icon: 'settings', tab: true, short: 'More' },
};

let current = null;

function route() {
  const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: ROUTES[name] ? name : 'dashboard', arg: rest.join('/') };
}

// A note above every page on a farm someone shared with you.
function roleNote() {
  const n = $('#role-note');
  const role = store.state.role;
  n.hidden = role === 'owner';
  n.textContent = role === 'viewer' ? t('View only: {o} shared this farm with you. You can look, print and export, but not change it.', { o: store.state.owner || t('the owner') }) : role === 'editor' ? t('Shared farm: {o} owns it. You can add and change records.', { o: store.state.owner || t('the owner') }) : '';
}

function renderNav(active) {
  const link = (k, r, short) =>
    `<a href="#/${k}"${k === active ? ' aria-current="page"' : ''}>${icon(r.icon)}<span>${esc(t(short && r.short ? r.short : r.label))}</span></a>`;
  $('#nav').innerHTML = Object.entries(ROUTES).map(([k, r]) => link(k, r)).join('');
  $('#tabbar').innerHTML = Object.entries(ROUTES)
    .filter(([, r]) => r.tab)
    .map(([k, r]) => link(k, r, true))
    .join('');
  $('#farm-select').innerHTML =
    options(store.state.farms.map((f) => ({ value: f.id, label: f.name + ({ viewer: ' · ' + t('view only'), editor: ' · ' + t('shared') }[store.state.roleOf(f.id)] || '') })), store.state.farm.id) +
    (store.state.licensed ? `<option value="__new">${esc(t('+ New farm…'))}</option>` : '');
}

async function render() {
  const { name, arg } = route();
  current = name;
  renderNav(name);
  document.title = `${t(ROUTES[name].label)} · Uma Farm`;
  roleNote();
  const el = $('#view');
  try {
    await ROUTES[name].view(el, arg);
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty"><h2>${esc(t('Something went wrong'))}</h2><p>${esc(e.message)}</p></div>`;
  }
}

/** Re-render the current view after data changes, keeping the scroll position. */
export function refresh() {
  const y = window.scrollY;
  render().then(() => window.scrollTo(0, y));
}

function applyTheme() {
  const th = prefs.get('theme', 'system');
  if (th === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = th;
}
export function setTheme(th) {
  prefs.set('theme', th);
  applyTheme();
}

async function start() {
  applyTheme();
  await store.load();
  // The web app on ryanbarnal.com opens only after signing in.
  try {
    if (!(await sync.ensureWebSignIn())) {
      $('#view').innerHTML = `<div class="empty"><h2>${esc(t('Signing you in…'))}</h2></div>`;
      return;
    }
  } catch (e) {
    $('#view').innerHTML = `<div class="empty"><h2>${esc(t('Sign in to use Uma Farm'))}</h2><p>${esc(e.message)}</p><button class="btn primary" data-retry>${esc(t('Try again'))}</button></div>`;
    $('[data-retry]').addEventListener('click', () => location.reload());
    return;
  }
  useFarmFormat(store.state.farm);
  await platform.init();
  sync.init();
  $('#side-foot').innerHTML = platform.footer();

  $('#farm-select').addEventListener('change', async (e) => {
    const v = e.target.value;
    if (v === '__new') {
      await newFarm();
      e.target.value = store.state.farm.id;
      return;
    }
    await store.open(v);
  });

  store.onChange((what) => {
    if (what === 'local') return; // only sync listens to this
    if (what === 'farm') useFarmFormat(store.state.farm);
    if (what === 'license') platform.banner();
    refresh();
  });
  window.addEventListener('hashchange', () => {
    render();
    $('#main').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  // Quick add: "N" anywhere outside a text field.
  document.addEventListener('keydown', async (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || /input|select|textarea/i.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    if (!store.state.canEdit) return toast(store.state.licensed ? t('This farm is view only.') : t('Activate Uma Farm to add records.'));
    editRecord();
  });

  platform.banner();
  await render();
}

start();
