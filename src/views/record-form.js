// Add or edit one record: a cost or a sale.
import { esc, options, dialog, formData, today, num, toast, confirmDialog } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import { cycleSuggestions, isCapital } from '../lists.js';
import { currencySymbol } from '../format.js';

const datalist = (id, items) => `<datalist id="${id}">${items.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`;

export async function editRecord(rec = null, preset = {}) {
  const farm = store.state.farm;
  const L = farm.lists;
  const r = rec || { type: prefsType(), date: today(), ...preset };
  const isNew = !rec;
  const cropNames = L.crops.map((c) => c.name);
  const usedCycles = (crop) => store.state.records.filter((x) => x.crop === crop).map((x) => x.cycle);

  const body = `
    <div class="seg" role="group" style="margin-bottom:14px">
      <button type="button" data-type="expense" aria-pressed="${r.type !== 'income'}">${esc(t('Cost'))}</button>
      <button type="button" data-type="income" aria-pressed="${r.type === 'income'}">${esc(t('Sale or income'))}</button>
    </div>
    <input type="hidden" name="type" value="${esc(r.type)}">
    <div class="grid">
      <label class="field"><span>${esc(t('Date'))}</span><input type="date" name="date" required value="${esc(r.date)}"></label>
      <label class="field"><span>${esc(t('Crop or animal group'))}</span>
        <input name="crop" list="dl-crops" required value="${esc(r.crop || '')}" autocomplete="off" placeholder="${esc(t('Rice, Pigs or Farm-wide'))}"></label>
      <label class="field"><span data-cycle-label>${esc(t('Cycle or season'))}</span>
        <input name="cycle" list="dl-cycles" value="${esc(r.cycle || '')}" autocomplete="off"></label>
      <label class="field"><span data-cat-label>${esc(t('Category'))}</span>
        <input name="category" list="dl-cats" required value="${esc(r.category || '')}" autocomplete="off"></label>
      <label class="field" data-sub><span>${esc(t('Item'))}</span>
        <input name="sub" list="dl-subs" value="${esc(r.sub || '')}" autocomplete="off"></label>
      <label class="field span3"><span>${esc(t('Description'))}</span><input name="description" value="${esc(r.description || '')}" placeholder="${esc(t('What was bought or sold'))}"></label>
      <label class="field"><span>${esc(t('Quantity'))}</span><input name="quantity" inputmode="decimal" value="${r.quantity ?? ''}"></label>
      <label class="field"><span>${esc(t('Unit'))}</span><input name="unit" list="dl-units" value="${esc(r.unit || '')}" autocomplete="off"></label>
      <label class="field"><span>${esc(t('Unit price'))} (${esc(currencySymbol())})</span><input name="unitPrice" inputmode="decimal" value="${r.unitPrice ?? ''}"></label>
      <label class="field"><span>${esc(t('Amount'))} (${esc(currencySymbol())})</span><input name="amount" inputmode="decimal" required value="${rec ? r.amount : ''}"></label>
      <label class="field"><span>${esc(t('Payment'))}</span><select name="payment">${options(L.paymentModes, r.payment, '')}</select></label>
      <label class="field" data-source><span>${esc(t('Paid from'))}</span><select name="source">${options(L.fundSources, r.source, '')}</select></label>
      <label class="field"><span data-party-label>${esc(t('Paid to'))}</span><input name="party" list="dl-people" value="${esc(r.party || '')}" autocomplete="off"></label>
      <label class="field wide"><span>${esc(t('Notes'))}</span><textarea name="notes" rows="2">${esc(r.notes || '')}</textarea></label>
    </div>
    <p class="small muted" data-kind style="margin-top:10px"></p>
    ${datalist('dl-crops', cropNames)}${datalist('dl-units', L.units)}${datalist('dl-people', L.people)}
    <datalist id="dl-cycles"></datalist><datalist id="dl-cats"></datalist><datalist id="dl-subs"></datalist>
    ${!isNew && store.state.canEdit ? `<button type="button" class="btn danger sm" data-del style="margin-top:12px">${esc(t('Delete record'))}</button>` : ''}`;

  return dialog({
    title: isNew ? t('Add record') : store.state.canEdit ? t('Edit record') : t('Record'),
    body,
    ok: store.state.canEdit ? t('Save') : null,
    cancel: store.state.canEdit ? t('Cancel') : t('Close'),
    wide: true,
    onOpen(form, dlg) {
      const f = form.elements;
      let amountAuto = false;
      const fillLists = () => {
        const income = f.type.value === 'income';
        const cs = cycleSuggestions(L, f.crop.value, usedCycles(f.crop.value));
        form.querySelector('[data-cycle-label]').textContent = t(cs.label || 'Cycle or season');
        form.querySelector('#dl-cycles').innerHTML = cs.items.map((x) => `<option value="${esc(x)}">`).join('');
        const cats = income ? L.incomeTypes : L.categories.map((c) => c.name);
        form.querySelector('#dl-cats').innerHTML = cats.map((x) => `<option value="${esc(x)}">`).join('');
        const subs = income ? [] : L.categories.find((c) => c.name === f.category.value)?.subs || [];
        form.querySelector('#dl-subs').innerHTML = subs.map((x) => `<option value="${esc(x)}">`).join('');
        form.querySelector('[data-sub]').hidden = income;
        form.querySelector('[data-source]').hidden = income;
        form.querySelector('[data-cat-label]').textContent = income ? t('Income type') : t('Category');
        form.querySelector('[data-party-label]').textContent = income ? t('Sold to') : t('Paid to');
        const k = form.querySelector('[data-kind]');
        k.textContent = !income && f.category.value && isCapital(L, f.category.value) ? t('This category counts as an investment, not a running cost.') : '';
      };
      form.querySelectorAll('[data-type]').forEach((b) =>
        b.addEventListener('click', () => {
          f.type.value = b.dataset.type;
          form.querySelectorAll('[data-type]').forEach((x) => x.setAttribute('aria-pressed', x === b));
          if (isNew) f.category.value = '';
          fillLists();
        }),
      );
      f.crop.addEventListener('change', fillLists);
      f.category.addEventListener('change', fillLists);
      const calc = () => {
        const q = num(f.quantity.value);
        const p = num(f.unitPrice.value);
        if (q > 0 && p > 0 && (amountAuto || f.amount.value === '')) {
          f.amount.value = Math.round(q * p * 100) / 100;
          amountAuto = true;
        }
      };
      f.quantity.addEventListener('input', calc);
      f.unitPrice.addEventListener('input', calc);
      f.amount.addEventListener('input', () => (amountAuto = false));
      form.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (await confirmDialog(t('Delete record?'), t('This cannot be undone.'))) {
          await store.deleteRecord(rec.id);
          dlg.close();
          dlg.remove();
          toast(t('Record deleted'));
        }
      });
      if (!store.state.canEdit) form.querySelectorAll('input,select,textarea,.seg button').forEach((x) => (x.disabled = true));
      fillLists();
    },
    async onOk(form) {
      const d = formData(form);
      if (!d.date) return t('Enter a date.');
      if (!d.crop.trim()) return t('Choose a crop, animal group or Farm-wide.');
      if (!d.category.trim()) return d.type === 'income' ? t('Choose an income type.') : t('Choose a category.');
      if (d.amount === '' || isNaN(Number(d.amount)) || Number(d.amount) < 0) return t('Enter an amount of 0 or more.');
      try {
        await store.saveRecord({ ...rec, ...d, id: rec?.id });
      } catch (e) {
        return e.message === 'read-only' ? t('Activate Uma Farm to make changes.') : e.message;
      }
      sessionStorage.setItem('uma:lastType', d.type);
      toast(isNew ? t('Record added') : t('Record saved'));
      return true;
    },
  });
}

const prefsType = () => {
  try {
    return sessionStorage.getItem('uma:lastType') || 'expense';
  } catch {
    return 'expense';
  }
};
