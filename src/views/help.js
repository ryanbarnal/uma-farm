// The Home button (ryanbarnal.com) and the Help menu on the dashboard.
import { esc, icon, dialog } from '../util.js';
import { t } from '../i18n.js';
import { platform } from '../platform.js';

const HOME = 'https://www.ryanbarnal.com';

// The desktop app has no Home button: it isn't part of the website.
export const helpBar = () => `
  ${platform.isDesktop ? '' : `<a class="btn" href="${HOME}" target="_blank" rel="noopener" title="ryanbarnal.com">${icon('home')}<span class="hide-sm">${esc(t('Home'))}</span></a>`}
  <details class="menu">
    <summary class="btn">${icon('help')}<span class="hide-sm">${esc(t('Help'))}</span></summary>
    <div class="menu-pop" role="menu">
      <a role="menuitem" href="manual/" target="_blank" rel="noopener">${icon('book', 16)}${esc(t('User manual'))}</a>
      <a role="menuitem" href="#/tools">${icon('calendar', 16)}${esc(t('Farm tools'))}</a>
      <a role="menuitem" href="https://www.ryanbarnal.com/contact/" target="_blank" rel="noopener">${icon('mail', 16)}${esc(t('Contact and support'))}</a>
      <a role="menuitem" href="https://github.com/ryanbarnal/uma-farm/releases" target="_blank" rel="noopener">${icon('refresh', 16)}${esc(t('What’s new'))}</a>
      <button role="menuitem" type="button" data-about>${icon('info', 16)}${esc(t('About Uma Farm'))}</button>
      <p class="menu-note">${esc(t('Tip: press N anywhere to add a record.'))}</p>
    </div>
  </details>`;

export function bindHelp(el) {
  const menu = el.querySelector('details.menu');
  if (!menu) return;
  // Close when something is chosen, or on a click elsewhere.
  menu.addEventListener('click', (e) => e.target.closest('a,button') && menu.removeAttribute('open'));
  menu.querySelector('[data-about]').addEventListener('click', about);
}
// One listener for the whole app: a click outside an open menu closes it.
document.addEventListener('click', (e) => {
  for (const m of document.querySelectorAll('details.menu[open]')) if (!m.contains(e.target)) m.removeAttribute('open');
});

function about() {
  dialog({
    title: t('About Uma Farm'),
    body: `<div class="about">
      <img src="mark.svg" alt="" width="48" height="48" class="mark">
      <p><b>Uma Farm</b><br><span class="muted">${esc(t('Farm cost and profit tracker'))}</span></p>
      <p>${esc(t('Version {v}', { v: platform.version }))}</p>
      <p>${esc(t('Created by Ryan Barnal'))}</p>
      ${platform.isDesktop ? '' : `<p class="small muted">${esc(t('Free software under the GNU General Public License, version 3 or later.'))} <a href="https://github.com/ryanbarnal/uma-farm" target="_blank" rel="noopener">${esc(t('Source code'))}</a></p>`}
    </div>`,
    ok: null,
    cancel: t('Close'),
  });
}
