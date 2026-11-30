// The farm's dropdown lists: categories (with items and the investment flag), income types, units,
// payment methods, where money comes from, and people.
import { esc, icon, dialog, formData, toast, confirmDialog } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { DEFAULT_LISTS } from '../lists.js';

const SIMPLE = [
  ['incomeTypes', 'Income types', 'Kinds of sales and other money coming in.'],
  ['units', 'Units', 'Units for quantities.'],
  ['paymentModes', 'Payment methods', 'How costs are paid.'],
  ['fundSources', 'Paid from', 'Where the money for a cost comes from.'],
  ['people', 'People and businesses', 'Suppliers, buyers and workers. Added as you type them in records.'],
];

export default function listsView(el) {
  const { farm, canEdit } = store.state;
  const L = farm.lists;
  const chips = (key, items) =>
    `<div class="chips">${items.map((x, i) => `<span class="chip">${esc(x)}${canEdit ? `<button type="button" data-rm="${key}" data-i="${i}" aria-label="${esc(t('Remove {x}', { x }))}">×</button>` : ''}</span>`).join('') || `<span class="muted small">${esc(t('None yet'))}</span>`}</div>
     ${canEdit ? `<form class="add-inline" data-add="${key}"><input name="v" placeholder="${esc(t('Add…'))}"><button class="btn sm">${esc(t('Add'))}</button></form>` : ''}`;

  el.innerHTML = `
    <div class="page-head"><div><h1>${esc(t('Lists'))}</h1><p>${esc(t('The choices offered when you add a record. New ones are also added as you type them.'))}</p></div>
      <div class="actions">${canEdit ? `<button class="btn" data-reset>${esc(t('Restore missing defaults'))}</button>` : ''}</div></div>
    <div class="section"><header><h2>${esc(t('Cost categories'))}</h2>${canEdit ? `<button class="btn sm" data-newcat>${icon('plus', 14)}${esc(t('Add category'))}</button>` : ''}</header>
      <div class="table-wrap"><table><thead><tr><th>${esc(t('Category'))}</th><th>${esc(t('Items'))}</th><th>${esc(t('Counts as'))}</th></tr></thead>
      <tbody>${L.categories.map((c, i) => `<tr class="${canEdit ? 'click' : ''}" data-cat="${i}"><td>${esc(c.name)}</td><td class="muted">${esc(c.subs.join(', '))}</td><td>${c.capital ? `<span class="tag">${esc(t('Investment'))}</span>` : `<span class="muted small">${esc(t('Running cost'))}</span>`}</td></tr>`).join('')}</tbody></table></div>
    </div>
    ${SIMPLE.map(([k, title, help]) => `<div class="section"><header><h2>${esc(t(title))}</h2></header><p class="small muted">${esc(t(help))}</p>${chips(k, L[k])}</div>`).join('')}`;

  el.querySelectorAll('[data-rm]').forEach((b) =>
    b.addEventListener('click', () => store.updateFarm((f) => f.lists[b.dataset.rm].splice(Number(b.dataset.i), 1))),
  );
  el.querySelectorAll('[data-add]').forEach((form) =>
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = form.elements.v.value.trim();
      const key = form.dataset.add;
      if (!v || L[key].some((x) => x.toLowerCase() === v.toLowerCase())) return;
      await store.updateFarm((f) => f.lists[key].push(v));
    }),
  );
  el.querySelector('[data-newcat]')?.addEventListener('click', () => editCategory());
  if (canEdit) el.querySelectorAll('[data-cat]').forEach((tr) => tr.addEventListener('click', () => editCategory(Number(tr.dataset.cat))));
  el.querySelector('[data-reset]')?.addEventListener('click', async () => {
    await store.updateFarm((f) => {
      for (const c of DEFAULT_LISTS.categories) if (!f.lists.categories.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) f.lists.categories.push(structuredClone(c));
      for (const k of ['incomeTypes', 'units', 'paymentModes', 'fundSources'])
        for (const v of DEFAULT_LISTS[k]) if (!f.lists[k].some((x) => x.toLowerCase() === v.toLowerCase())) f.lists[k].push(v);
    });
    toast(t('Defaults restored'));
  });
}

async function editCategory(index = null) {
  const farm = store.state.farm;
  const c = index == null ? { name: '', capital: false, subs: [] } : farm.lists.categories[index];
  const used = store.state.records.filter((r) => r.category === c.name).length;
  await dialog({
    title: index == null ? t('Add category') : t('Edit category'),
    body: `<div class="grid">
      <label class="field wide"><span>${esc(t('Name'))}</span><input name="name" required value="${esc(c.name)}"></label>
      <label class="field wide"><span>${esc(t('Items, one per line'))}</span><textarea name="subs" rows="6">${esc(c.subs.join('\n'))}</textarea></label>
      <label class="wide" style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="capital" ${c.capital ? 'checked' : ''}> ${esc(t('Counts as an investment (lasts for years), not a running cost'))}</label>
    </div>${index != null ? `<p class="small muted" style="margin-top:10px">${esc(t('Used by {n} records. Renaming updates them too.', { n: used }))}</p><button type="button" class="btn danger sm" data-del>${esc(t('Delete category'))}</button>` : ''}`,
    onOpen(form, dlg) {
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (used) return toast(t('Records use this category. Rename it instead, or change those records first.'), 4500);
        if (!(await confirmDialog(t('Delete {x}?', { x: c.name }), t('This cannot be undone.')))) return;
        await store.updateFarm((f) => f.lists.categories.splice(index, 1));
        dlg.close();
        dlg.remove();
      });
    },
    async onOk(form) {
      const d = formData(form);
      const name = d.name.trim();
      if (!name) return t('Enter a name.');
      if (farm.lists.categories.some((x, i) => i !== index && x.name.toLowerCase() === name.toLowerCase())) return t('There is already one with that name.');
      if (index != null && name !== c.name) await store.renameEverywhere('category', c.name, name);
      await store.updateFarm((f) => {
        const entry = { name, capital: !!d.capital, subs: d.subs.split('\n').map((s) => s.trim()).filter(Boolean) };
        if (index == null) f.lists.categories.push(entry);
        else f.lists.categories[index] = entry;
      });
      return true;
    },
  });
}
