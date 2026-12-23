// What differs between the free web app and the desktop app: the trial and licence, updates,
// printing to PDF, and the "Get the desktop app" links.
import { esc, icon, toast, dialog, formData, confirmDialog } from './util.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { buyKey } from './views/buy.js';

/* global __APP_VERSION__ */
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
const desk = window.desktop || null;
const PRODUCT_PAGE = 'https://ryanbarnal.com/tech/uma-farm/';

let license = { state: 'free' }; // web: free · desktop: trial | active | expired
let update = { state: 'idle' };
let webUpdate = null;

export const platform = {
  version: VERSION,
  isDesktop: !!desk,

  async init() {
    if (desk) {
      license = await desk.license.status();
      store.setWritable(license.state !== 'expired');
      desk.updates.onChange((s) => {
        update = s;
        updateBar();
      });
    } else if (import.meta.env.PROD) {
      import('virtual:pwa-register')
        .then(({ registerSW }) => {
          webUpdate = registerSW({
            onNeedRefresh() {
              update = { state: 'ready', web: true };
              updateBar();
            },
          });
        })
        .catch(() => {});
    }
  },

  footer() {
    const lic = desk
      ? license.state === 'active'
        ? esc(t('Licensed to {n}', { n: license.name }))
        : license.state === 'trial'
          ? `<a href="#/settings">${esc(t('Trial: {d} days left', { d: license.daysLeft }))}</a>`
          : `<a href="#/settings">${esc(t('Trial ended · Activate'))}</a>`
      : `<a href="${PRODUCT_PAGE}" target="_blank" rel="noopener">${icon('download', 14)} ${esc(t('Get the desktop app'))}</a>`;
    return `${lic}<span>${esc(t('Version {v}', { v: VERSION }))}</span><span>${esc(t('Created by Ryan Barnal'))}</span>`;
  },

  /** The strip above every page: trial reminders and expiry. */
  banner() {
    const b = document.getElementById('banner');
    if (!desk || license.state === 'active' || (license.state === 'trial' && license.daysLeft > 7)) {
      b.hidden = true;
      return;
    }
    b.hidden = false;
    b.innerHTML =
      license.state === 'expired'
        ? `<span><b>${esc(t('Your 30-day trial has ended.'))}</b> ${esc(t('Your records are safe and you can still view, print and export them. Enter a product key to add and change records again.'))}</span><button class="btn sm primary" data-activate>${icon('key', 14)}${esc(t('Enter product key'))}</button><button type="button" class="btn sm" data-buy>${esc(t('Buy a key'))}</button>`
        : `<span>${esc(t('{d} days left in your trial.', { d: license.daysLeft }))}</span><button class="btn sm" data-activate>${esc(t('Enter product key'))}</button>`;
    b.querySelector('[data-activate]').addEventListener('click', activate);
    b.querySelector('[data-buy]')?.addEventListener('click', buyKey);
  },

  settingsSection() {
    if (!desk) {
      return `<div class="section card"><h2 style="margin-bottom:6px">${esc(t('Desktop app'))}</h2>
        <p class="muted">${esc(t('The web app is free. The desktop app for Windows, Mac and Linux works fully offline and installs updates by itself. It comes with a 30-day free trial.'))}</p>
        <a class="btn" href="${PRODUCT_PAGE}" target="_blank" rel="noopener">${icon('download')}${esc(t('Get the desktop app'))}</a></div>`;
    }
    const status =
      license.state === 'active'
        ? `<p>${esc(t('Activated. Licensed to {n} ({e}).', { n: license.name, e: license.email }))}</p><p class="small muted">${esc(t('Key ID {id} · issued {d}', { id: license.id, d: license.since }))} · ${esc(t('works for every user account on this computer'))}</p>`
        : license.state === 'trial'
          ? `<p>${esc(t('Free trial: {d} days left (ends {e}).', { d: license.daysLeft, e: license.endsOn }))}</p>`
          : `<p class="neg">${esc(t('The trial has ended. Records can be viewed, printed and exported, but not changed.'))}</p>`;
    return `<div class="section card"><h2 style="margin-bottom:6px">${esc(t('Product key'))}</h2>${status}
        <div class="actions">${license.state === 'active' ? `<button class="btn" data-deactivate>${esc(t('Remove key from this computer'))}</button>` : `<button class="btn primary" data-activate>${icon('key')}${esc(t('Enter product key'))}</button><button type="button" class="btn" data-buy>${esc(t('Buy a key'))}</button>`}</div></div>
      <div class="section card"><h2 style="margin-bottom:6px">${esc(t('Updates'))}</h2>
        <p class="muted" id="upd-status">${esc(t('Uma Farm checks for updates by itself and installs them when you restart.'))}</p>
        <button class="btn" data-check>${icon('refresh')}${esc(t('Check for updates'))}</button></div>`;
  },

  bindSettings(el) {
    el.querySelectorAll('[data-activate]').forEach((b) => b.addEventListener('click', activate));
    el.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', buyKey));
    el.querySelector('[data-deactivate]')?.addEventListener('click', async () => {
      if (!(await confirmDialog(t('Remove the product key?'), t('Uma Farm goes back to trial mode on this computer, for every user account on it. Use this before moving your key to another computer.'), t('Remove'), true))) return;
      license = await desk.license.deactivate();
      if (license.removeFailed) toast(t('The key couldn’t be removed for every user on this computer. Ask the person who entered it, or an administrator.'), 6000);
      store.setWritable(license.state !== 'expired');
      refreshChrome();
    });
    el.querySelector('[data-check]')?.addEventListener('click', async () => {
      const s = el.querySelector('#upd-status');
      s.textContent = t('Checking…');
      const r = await desk.updates.check();
      s.textContent =
        r.state === 'none' ? t('Uma Farm is up to date ({v}).', { v: VERSION })
        : r.state === 'downloading' ? t('Downloading version {v}…', { v: r.version })
        : r.state === 'ready' ? t('Version {v} is ready. Restart to install it.', { v: r.version })
        : r.state === 'available' ? t('Version {v} is available.', { v: r.version })
        : r.message || r.reason || t('Could not check for updates.');
      if (r.state === 'ready' || r.state === 'available') {
        update = r;
        updateBar(true);
      }
    });
  },

  /** Print the current page, or on the desktop save it straight to PDF. */
  async print(name) {
    if (desk?.printToPdf) {
      if (await desk.printToPdf(`${name.replace(/[^\w -]+/g, '')}.pdf`)) toast(t('PDF saved'));
    } else window.print();
  },
};

function refreshChrome() {
  document.getElementById('side-foot').innerHTML = platform.footer();
  platform.banner();
}

async function activate() {
  const res = await dialog({
    title: t('Enter product key'),
    body: `<p class="muted">${esc(t('Paste the key from your purchase email. It starts with UMA1-.'))}</p>
      <label class="field"><span>${esc(t('Product key'))}</span><textarea name="key" rows="4" spellcheck="false" style="font-family:ui-monospace,monospace;font-size:12px" required></textarea></label>
      <p class="small muted" style="margin-top:8px">${esc(t('One key covers one person on up to 3 computers.'))} <button type="button" class="link" data-buy>${esc(t('Buy a key'))}</button></p>`,
    ok: t('Activate'),
    onOpen(form) {
      form.querySelector('[data-buy]')?.addEventListener('click', buyKey);
    },
    async onOk(form) {
      const r = await desk.license.activate(formData(form).key);
      return r.ok ? r.status : r.reason;
    },
  });
  if (!res) return;
  license = res;
  store.setWritable(true);
  refreshChrome();
  toast(t('Thank you. Uma Farm is activated.'));
}

function updateBar(asked = false) {
  document.getElementById('update-bar')?.remove();
  const s = update;
  if (!(s.state === 'ready' || (s.state === 'available' && asked))) return;
  const bar = document.createElement('div');
  bar.id = 'update-bar';
  bar.className = 'card';
  bar.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:30;background:var(--bg);display:flex;gap:10px;align-items:center;box-shadow:0 8px 30px rgb(0 0 0 / .12)';
  bar.innerHTML = `${icon('refresh')}<span>${esc(s.web ? t('A new version of Uma Farm is ready.') : s.state === 'ready' ? t('Uma Farm {v} is ready to install.', { v: s.version }) : t('Uma Farm {v} is available.', { v: s.version }))}</span>
    <button class="btn sm" data-later>${esc(t('Later'))}</button><button class="btn sm primary" data-go>${esc(s.web ? t('Reload') : s.state === 'ready' ? t('Restart now') : t('Download'))}</button>`;
  document.body.append(bar);
  bar.querySelector('[data-later]').addEventListener('click', () => bar.remove());
  bar.querySelector('[data-go]').addEventListener('click', async () => {
    if (s.web) return webUpdate?.(true);
    if (s.state === 'available') return desk.updates.openDownloadPage();
    if (!(await desk.updates.install())) toast(t('The update will be installed the next time you quit Uma Farm.'));
  });
}
