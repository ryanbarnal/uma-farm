import { esc, icon, options, prefs, dialog, formData, toast, saveFile, pickFile, confirmDialog, today } from '../util.js';
import { t, languages, language, setLanguage } from '../i18n.js';
import * as store from '../store.js';
import { currencies, countries, monthName } from '../format.js';
import { platform } from '../platform.js';
import { setTheme } from '../main.js';
import { addDemoFarm } from '../demo.js';
import { syncSection, bindSync } from './sync-ui.js';
import { sharingSection, bindSharing } from './sharing.js';

export default function settings(el) {
  const { farm, farms, canEdit } = store.state;
  const theme = prefs.get('theme', 'system');
  el.innerHTML = `
    <div class="page-head"><div><h1>${esc(t('Settings'))}</h1><p>${esc(farm.name)}</p></div></div>
    <div class="actions show-sm" style="margin-bottom:16px">
      <a class="btn" href="#/budget">${icon('target')}${esc(t('Budget'))}</a>
      <a class="btn" href="#/stock">${icon('box')}${esc(t('Inventory'))}</a>
      <a class="btn" href="#/lists">${icon('tags')}${esc(t('Lists'))}</a>
      <a class="btn" href="#/tools">${icon('calendar')}${esc(t('Farm tools'))}</a>
    </div>

    <form class="card" id="farm-form">
      <h2 style="margin-bottom:12px">${esc(t('This farm'))}</h2>
      <div class="grid">
        <label class="field"><span>${esc(t('Farm name'))}</span><input name="name" value="${esc(farm.name)}" required></label>
        <label class="field"><span>${esc(t('Country'))}</span><select name="country">${options(countries(), farm.country)}</select></label>
        <label class="field"><span>${esc(t('Currency'))}</span><select name="currency">${options(currencies(), farm.currency)}</select></label>
        <label class="field"><span>${esc(t('Units'))}</span><select name="units">${options([{ value: 'metric', label: t('Metric (hectares, kg)') }, { value: 'imperial', label: t('Imperial (acres, lb)') }], farm.units)}</select></label>
        <label class="field"><span>${esc(t('Farm year starts in'))}</span><select name="yearStart">${options(Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: monthName(i + 1, 'long') })), farm.yearStart || 1)}</select></label>
      </div>
      ${canEdit ? `<div class="actions" style="margin-top:14px"><button class="btn primary">${esc(t('Save'))}</button></div>` : ''}
    </form>

    <div class="section card">
      <h2 style="margin-bottom:12px">${esc(t('Farms'))}</h2>
      <table><tbody>${farms.map((f) => `<tr><td>${esc(f.name)}${f.id === farm.id ? ` <span class="tag">${esc(t('Open'))}</span>` : ''}</td><td class="num">${f.id !== farm.id ? `<button class="btn sm" data-open="${f.id}">${esc(t('Open'))}</button>` : ''} ${store.state.licensed && farms.length > 1 && store.state.roleOf(f.id) === 'owner' ? `<button class="btn sm danger" data-del="${f.id}">${esc(t('Delete'))}</button>` : ''}${store.state.roleOf(f.id) !== 'owner' ? ` <span class="tag">${esc(t(store.state.roleOf(f.id) === 'viewer' ? 'View only' : 'Editor'))}</span>` : ''}</td></tr>`).join('')}</tbody></table>
      ${store.state.licensed ? `<div class="actions" style="margin-top:12px"><button class="btn" data-new>${icon('plus')}${esc(t('New farm'))}</button><button class="btn" data-demo>${esc(t('Add a demo farm'))}</button></div>` : ''}
    </div>

    <div class="section card">
      <h2 style="margin-bottom:12px">${esc(t('Appearance and language'))}</h2>
      <div class="grid">
        <label class="field"><span>${esc(t('Theme'))}</span><select id="s-theme">${options([{ value: 'system', label: t('Same as device') }, { value: 'light', label: t('Light') }, { value: 'dark', label: t('Dark') }], theme)}</select></label>
        <label class="field"><span>${esc(t('Language'))}</span><select id="s-lang">${options(languages(), language())}</select></label>
      </div>
    </div>

    <div class="section card">
      <h2 style="margin-bottom:6px">${esc(t('Backup'))}</h2>
      <p class="muted">${esc(t('Your records are kept on this device (and in your account, if you sign in to sync). Save a backup file now and then, and keep it somewhere safe.'))}</p>
      <div class="actions"><button class="btn" data-backup>${icon('download')}${esc(t('Save backup'))}</button>
        ${canEdit ? `<button class="btn" data-restore>${icon('upload')}${esc(t('Restore from backup'))}</button>` : ''}</div>
    </div>

    ${syncSection()}

    ${sharingSection()}

    ${platform.settingsSection()}

    <div class="section card">
      <h2 style="margin-bottom:6px">${esc(t('About'))}</h2>
      <p><b>Uma Farm</b></p>
      <p class="muted">${esc(t('Version {v}', { v: platform.version }))}</p>
      <p>${esc(t('Created by Ryan Barnal'))}</p>
      <p class="muted small">${esc(t('Farm cost and profit tracker. Free on the web; the desktop app has a 30-day trial.'))}</p>
      <div class="actions"><a class="btn" href="manual/" target="_blank" rel="noopener">${icon('book')}${esc(t('User manual'))}</a>
        <a class="btn" href="#/tools">${icon('calendar')}${esc(t('Farm tools'))}</a></div>
    </div>`;

  el.querySelector('#farm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    if (!d.name.trim()) return toast(t('Enter a farm name.'));
    await store.updateFarm((f) => Object.assign(f, { name: d.name.trim(), country: d.country, currency: d.currency, units: d.units, yearStart: Number(d.yearStart) }));
    toast(t('Saved'));
  });
  if (!canEdit) el.querySelectorAll('#farm-form input, #farm-form select').forEach((x) => (x.disabled = true));
  el.querySelector('#s-theme').addEventListener('change', (e) => setTheme(e.target.value));
  el.querySelector('#s-lang').addEventListener('change', (e) => {
    setLanguage(e.target.value);
    location.reload();
  });
  el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => store.open(b.dataset.open)));
  el.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      const f = farms.find((x) => x.id === b.dataset.del);
      if (await confirmDialog(t('Delete {x}?', { x: f.name }), t('All its records, budgets and inventory are deleted from this device. Save a backup first if you may need them.'))) {
        await store.deleteFarm(f.id);
        toast(t('Farm deleted'));
      }
    }),
  );
  el.querySelector('[data-new]')?.addEventListener('click', newFarm);
  el.querySelector('[data-demo]')?.addEventListener('click', addDemoFarm);
  el.querySelector('[data-backup]').addEventListener('click', async () => {
    if (await saveFile(`uma-farm-backup-${today()}.json`, await store.backup(), 'application/json')) {
      prefs.set('lastBackup', today());
      toast(t('Backup saved'));
    }
  });
  el.querySelector('[data-restore]')?.addEventListener('click', async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    if (!(await confirmDialog(t('Restore this backup?'), t('Farms in the backup replace the same farms on this device. Other farms are kept.'), t('Restore'), false))) return;
    try {
      toast(t('{n} farms restored', { n: await store.restore(await file.text()) }));
    } catch (e) {
      toast(e.message, 5000);
    }
  });
  platform.bindSettings(el);
  bindSync(el);
  bindSharing(el);
}

export async function newFarm() {
  await dialog({
    title: t('New farm'),
    body: `<label class="field"><span>${esc(t('Farm name'))}</span><input name="name" required></label><p class="small muted" style="margin-top:8px">${esc(t('Each farm keeps its own records, lists, budget and inventory.'))}</p>`,
    ok: t('Create'),
    async onOk(form) {
      const name = formData(form).name.trim();
      if (!name) return t('Enter a farm name.');
      await store.addFarm(name);
      location.hash = '#/settings';
      return true;
    },
  });
}
