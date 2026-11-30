// Inventory: seed, feed, fertilizer and harvest in store. Each item keeps a log of what came in and went out.
import { esc, icon, options, dialog, formData, toast, uid, today, confirmDialog } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { number, date } from '../format.js';
import { onHand } from '../summary.js';

export default function stock(el) {
  const { farm, canEdit } = store.state;
  const items = [...farm.stock].sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `
    <div class="page-head">
      <div><h1>${esc(t('Inventory'))}</h1><p>${esc(t('What you have in store: seed, feed, fertilizer, chemicals, harvest.'))}</p></div>
      <div class="actions">${canEdit ? `<button class="btn primary" data-add>${icon('plus')}${esc(t('Add item'))}</button>` : ''}</div>
    </div>
    ${items.length ? `<div class="table-wrap"><table>
      <thead><tr><th>${esc(t('Item'))}</th><th class="num">${esc(t('On hand'))}</th><th class="num hide-sm">${esc(t('Low at'))}</th><th class="hide-sm">${esc(t('Last change'))}</th><th></th></tr></thead>
      <tbody>${items.map((i) => {
        const q = onHand(i);
        const last = [...(i.moves || [])].sort((a, b) => b.date.localeCompare(a.date))[0];
        const low = i.low !== '' && i.low != null && q <= Number(i.low);
        return `<tr><td class="click" data-edit="${i.id}">${esc(i.name)}${i.note ? `<span class="sub">${esc(i.note)}</span>` : ''}</td>
          <td class="num ${low ? 'neg' : ''}">${esc(number(q))} ${esc(i.unit || '')}${low ? ` <span class="tag">${esc(t('Low'))}</span>` : ''}</td>
          <td class="num hide-sm">${i.low !== '' && i.low != null ? esc(number(i.low)) : '—'}</td>
          <td class="hide-sm muted">${last ? `${esc(date(last.date))} · ${last.qty > 0 ? '+' : ''}${esc(number(last.qty))}${last.note ? ' · ' + esc(last.note) : ''}` : '—'}</td>
          <td class="num">${canEdit ? `<button class="btn sm" data-move="${i.id}" data-dir="1">${esc(t('In'))}</button> <button class="btn sm" data-move="${i.id}" data-dir="-1">${esc(t('Out'))}</button>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : `<div class="empty"><h2>${esc(t('Nothing in store yet'))}</h2><p>${esc(t('Add the inputs and produce you want to keep count of.'))}</p></div>`}`;

  el.querySelector('[data-add]')?.addEventListener('click', () => editItem());
  el.querySelectorAll('[data-edit]').forEach((td) => td.addEventListener('click', () => editItem(farm.stock.find((i) => i.id === td.dataset.edit))));
  el.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => move(farm.stock.find((i) => i.id === b.dataset.move), Number(b.dataset.dir))));
}

async function editItem(item = null) {
  const L = store.state.farm.lists;
  const canEdit = store.state.canEdit;
  const moves = [...(item?.moves || [])].sort((a, b) => b.date.localeCompare(a.date));
  await dialog({
    title: item ? item.name : t('Add item'),
    body: `<div class="grid">
      <label class="field wide"><span>${esc(t('Name'))}</span><input name="name" required value="${esc(item?.name || '')}" placeholder="${esc(t('Urea fertilizer'))}"></label>
      <label class="field"><span>${esc(t('Unit'))}</span><input name="unit" list="dl-su" value="${esc(item?.unit || '')}" placeholder="kg"></label>
      <label class="field"><span>${esc(t('Warn when at or below'))}</span><input name="low" inputmode="decimal" value="${item?.low ?? ''}"></label>
      ${item ? '' : `<label class="field"><span>${esc(t('Amount on hand now'))}</span><input name="start" inputmode="decimal"></label>`}
      <label class="field wide"><span>${esc(t('Note'))}</span><input name="note" value="${esc(item?.note || '')}"></label></div>
      <datalist id="dl-su">${L.units.map((u) => `<option value="${esc(u)}">`).join('')}</datalist>
      ${moves.length ? `<h3 style="margin:16px 0 6px">${esc(t('History'))}</h3><table><tbody>${moves.slice(0, 30).map((m) => `<tr><td>${esc(date(m.date))}</td><td>${esc(m.note || '')}</td><td class="num">${m.qty > 0 ? '+' : ''}${esc(number(m.qty))}</td></tr>`).join('')}</tbody></table>` : ''}
      ${item && canEdit ? `<button type="button" class="btn danger sm" data-del style="margin-top:12px">${esc(t('Delete item'))}</button>` : ''}`,
    ok: canEdit ? t('Save') : null,
    onOpen(form, dlg) {
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!(await confirmDialog(t('Delete {x}?', { x: item.name }), t('Its history is deleted too.')))) return;
        await store.updateFarm((f) => (f.stock = f.stock.filter((i) => i.id !== item.id)));
        dlg.close();
        dlg.remove();
      });
    },
    async onOk(form) {
      const d = formData(form);
      if (!d.name.trim()) return t('Enter a name.');
      await store.updateFarm((f) => {
        const base = item ? f.stock.find((i) => i.id === item.id) : { id: uid(), moves: [] };
        Object.assign(base, { name: d.name.trim(), unit: d.unit.trim(), low: d.low === '' ? '' : Number(d.low), note: d.note.trim() });
        if (!item) {
          if (Number(d.start)) base.moves.push({ id: uid(), date: today(), qty: Number(d.start), note: t('Starting amount') });
          f.stock.push(base);
        }
      });
      return true;
    },
  });
}

async function move(item, dir) {
  await dialog({
    title: dir > 0 ? t('{x}: in', { x: item.name }) : t('{x}: out', { x: item.name }),
    body: `<div class="grid">
      <label class="field"><span>${esc(t('Date'))}</span><input type="date" name="date" value="${today()}" required></label>
      <label class="field"><span>${esc(t('Quantity'))} (${esc(item.unit || '')})</span><input name="qty" inputmode="decimal" required></label>
      <label class="field wide"><span>${esc(t('Note'))}</span><input name="note" placeholder="${esc(dir > 0 ? t('Bought, harvested…') : t('Used on, sold…'))}"></label></div>`,
    async onOk(form) {
      const d = formData(form);
      const q = Number(d.qty);
      if (!(q > 0)) return t('Enter a quantity above 0.');
      await store.updateFarm((f) => f.stock.find((i) => i.id === item.id).moves.push({ id: uid(), date: d.date, qty: q * dir, note: d.note.trim() }));
      toast(t('Saved'));
      return true;
    },
  });
}
