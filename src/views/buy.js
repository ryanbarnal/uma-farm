// Buy a key, inside the desktop app: the price, how to pay (GCash, Maya or bank transfer, with the
// QR codes and account details from the website), then a short form. The order reaches Ryan by
// email; he checks the payment and emails the product key, usually within a day.
// Payment details are read from ryanbarnal.com, so they can change without a new app version.
import { esc, icon, dialog, toast } from '../util.js';
import { t } from '../i18n.js';
import { publicApi } from '../sync.js';

const price = (p) => `${p.currency === 'PHP' ? '₱' : p.currency + ' '}${Number(p.price).toLocaleString('en-PH')}`;

export async function buyKey() {
  let info = null;
  let opened = 0;
  let method = '';
  const done = await dialog({
    title: t('Buy Uma Farm'),
    wide: true,
    body: `<div data-buy-body><p class="muted">${esc(t('Loading payment details…'))}</p></div>`,
    ok: t('Send order'),
    cancel: t('Cancel'),
    async onOpen(form) {
      opened = Date.now();
      const box = form.querySelector('[data-buy-body]');
      const okBtn = form.querySelector('button[value=ok]');
      okBtn.hidden = true;
      try {
        info = await publicApi('buy/info');
      } catch {
        box.innerHTML = `<p>${esc(t('Couldn’t load the payment details. Check your internet connection and try again.'))}</p>
          <p class="small muted">${esc(t('You can also email contact@ryanbarnal.com to buy a key.'))}</p>`;
        return;
      }
      if (!info.methods.length) {
        box.innerHTML = `<p>${esc(t('Keys can’t be bought in the app right now. Please email contact@ryanbarnal.com.'))}</p>`;
        return;
      }
      method = info.methods[0].id;
      const p = info.product;
      box.innerHTML = `
        <div class="buy-head"><div><div class="buy-price">${esc(price(p))}</div><div class="muted small">${esc(t('{n}. Pay once.', { n: p.name }))} ${esc(p.note)}</div></div></div>
        <h3 class="buy-step">${esc(t('1. Pay'))}</h3>
        <div class="seg buy-tabs" role="tablist">${info.methods.map((m) => `<button type="button" role="tab" data-m="${esc(m.id)}" aria-pressed="${m.id === method}">${esc(m.name)}</button>`).join('')}</div>
        <div class="buy-pay" data-pay></div>
        <h3 class="buy-step">${esc(t('2. Tell us you’ve paid'))}</h3>
        <div class="grid">
          <label class="field"><span>${esc(t('Your name, as it should appear on the key'))}</span><input name="name" required autocomplete="name"></label>
          <label class="field"><span>${esc(t('Email (your key is sent here)'))}</span><input name="email" type="email" required autocomplete="email"></label>
          <label class="field"><span>${esc(t('Reference number from your receipt'))}</span><input name="reference" required autocomplete="off"></label>
          <label class="field"><span>${esc(t('Mobile number (optional)'))}</span><input name="mobile" type="tel" autocomplete="tel"></label>
        </div>
        <input type="hidden" name="method" value="${esc(method)}">
        <label class="hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
        <p class="small muted" style="margin-top:10px">${esc(t('Your key is usually emailed within a day, after the payment is checked. Then choose Enter product key in Settings.'))}</p>`;
      const showPay = () => {
        const m = info.methods.find((x) => x.id === method);
        form.elements.method.value = method;
        form.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === method)));
        form.querySelector('[data-pay]').innerHTML = `
          ${m.qr ? `<img class="buy-qr" src="${esc(m.qr)}" alt="${esc(t('{m} QR code', { m: m.name }))}">` : ''}
          <div class="buy-details">
            <p class="buy-amount">${esc(t('Send exactly {p}', { p: price(info.product) }))}</p>
            ${m.details.split('\n').filter((l) => l.trim()).map((l) => `<p>${esc(l)}</p>`).join('')}
            ${m.note ? `<p class="small muted">${esc(m.note)}</p>` : ''}
            ${m.details.match(/\d{8,}/) ? `<button type="button" class="btn sm" data-copy="${esc(m.details.match(/\d{8,}/)[0])}">${icon('copy', 14)}${esc(t('Copy account number'))}</button>` : ''}
          </div>`;
        form.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
          try {
            await navigator.clipboard.writeText(e.currentTarget.dataset.copy);
            toast(t('Account number copied'));
          } catch {
            /* clipboard not available */
          }
        });
      };
      form.querySelectorAll('[data-m]').forEach((b) =>
        b.addEventListener('click', () => {
          method = b.dataset.m;
          showPay();
        }),
      );
      showPay();
      okBtn.hidden = false;
    },
    async onOk(form) {
      if (!info) return false;
      const d = Object.fromEntries(new FormData(form));
      if (!d.name.trim()) return t('Enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim())) return t('Enter a valid email address. Your key is sent there.');
      if (d.reference.trim().length < 4) return t('Enter the reference number from your receipt.');
      try {
        const r = await publicApi('buy/order', { ...d, elapsed: Date.now() - opened, device: window.desktop ? 'Desktop app' : 'Web app' });
        return { order: r.order, email: d.email.trim() };
      } catch (e) {
        return Object.values(e.errors || {})[0] || e.message;
      }
    },
  });
  if (!done) return;
  await dialog({
    title: t('Thank you'),
    body: `<p>${esc(t('Your order {o} has been sent.', { o: done.order }))}</p>
      <p>${esc(t('Ryan checks the payment and emails your product key to {e}, usually within a day.', { e: done.email }))}</p>
      <p class="muted">${esc(t('When it arrives, go to Settings, choose Enter product key, and paste it. Keep the email: you need the key again on a new computer.'))}</p>
      <p class="small muted">${esc(t('Questions? Email contact@ryanbarnal.com and quote {o}.', { o: done.order }))}</p>`,
    ok: null,
    cancel: t('Close'),
  });
}
