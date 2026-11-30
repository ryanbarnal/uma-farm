// Settings → Sync: sign in, sync status, sign out; and the farm tracker import.
import { esc, icon, dialog, toast, options, confirmDialog } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { withDefaults } from '../lists.js';

const ago = (ms) => {
  if (!ms) return t('not yet');
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return t('just now');
  if (s < 3600) return t('{n} min ago', { n: Math.round(s / 60) });
  return new Date(ms).toLocaleString();
};

export function syncSection() {
  return `<div class="section card" id="sync-card">${cardBody()}</div>`;
}

function cardBody() {
  const s = sync.status();
  if (!s.signedIn) {
    return `<h2 style="margin-bottom:6px">${esc(t('Sync'))}</h2>
      <p class="muted">${esc(t('Sign in with your ryanbarnal.com email to keep your farms the same on the web app, your computers and your phone. Without signing in, records stay only on this device.'))}</p>
      <div class="actions"><button class="btn primary" data-signin>${icon('cloud')}${esc(t('Sign in to sync'))}</button>
      <button class="btn" data-tracker>${icon('download')}${esc(t('Import from the farm tracker'))}</button></div>`;
  }
  return `<h2 style="margin-bottom:6px">${esc(t(s.web ? 'Account and sync' : 'Sync'))}</h2>
    ${s.web ? `<p class="muted small">${esc(t('Your farms are kept in your account and on this browser. Sign in on the desktop app or another device with the same email to see them there.'))}</p>` : ''}
    <p>${esc(t('Signed in as {e}.', { e: s.email }))} ${s.busy ? esc(t('Syncing…')) : esc(t('Last synced {w}.', { w: ago(s.last) }))}${s.pending && !s.busy ? ' ' + esc(t('{n} changes waiting to send.', { n: s.pending })) : ''}</p>
    ${s.error ? `<p class="neg small">${esc(s.error)}</p>` : ''}
    <div class="actions"><button class="btn" data-syncnow ${s.busy ? 'disabled' : ''}>${icon('refresh')}${esc(t('Sync now'))}</button>
      <button class="btn" data-tracker>${icon('download')}${esc(t('Import from the farm tracker'))}</button>
      <button class="btn ghost" data-signout>${esc(t('Sign out'))}</button></div>`;
}

export function bindSync(el) {
  const card = el.querySelector('#sync-card');
  if (!card) return;
  const bind = () => {
    card.querySelector('[data-signin]')?.addEventListener('click', signInDialog);
    card.querySelector('[data-syncnow]')?.addEventListener('click', () => sync.syncNow());
    card.querySelector('[data-tracker]')?.addEventListener('click', trackerImport);
    card.querySelector('[data-signout]')?.addEventListener('click', async () => {
      if (sync.status().web) {
        // On the web, signing out also clears this browser, so check nothing unsent would be lost.
        await sync.syncNow();
        const left = sync.status().pending;
        const ok = await confirmDialog(
          t('Sign out?'),
          left
            ? t('{n} changes haven’t reached your account yet (no internet?). Signing out now loses them. Your other farms are safe in your account.', { n: left })
            : t('Your farms are safe in your account. This browser’s copy is cleared, so the next person on this computer can’t see them.'),
          t('Sign out'),
          !!left,
        );
        if (ok) await sync.webSignOut();
        return;
      }
      await sync.signOut();
      toast(t('Signed out. Your records stay on this device.'));
    });
  };
  bind();
  sync.onSyncChange(() => {
    if (!card.isConnected) return;
    card.innerHTML = cardBody();
    bind();
  });
}

export async function signInDialog() {
  const s = sync.startSignIn();
  let failed = '';
  const done = dialog({
    title: t('Sign in to sync'),
    body: `<ol class="steps">
        <li>${esc(t('Choose Open sign-in page. Sign in there with your email; a code is emailed to you.'))}</li>
        <li>${esc(t('Check that the page shows this code, then choose Sign Uma Farm in:'))}</li>
      </ol>
      <p class="pair">${esc(s.pairing)}</p>
      <p class="small muted" data-wait>${esc(t('Waiting for you to finish in the browser…'))}</p>`,
    ok: null,
    cancel: t('Cancel'),
    onOpen(form, dlg) {
      const open = document.createElement('a');
      open.className = 'btn primary';
      open.href = s.url;
      open.target = '_blank';
      open.rel = 'noopener';
      open.innerHTML = `${icon('cloud')}${esc(t('Open sign-in page'))}`;
      form.querySelector('footer').prepend(open);
      s.wait()
        .then((email) => {
          if (!email) return;
          dlg.close();
          dlg.remove();
          toast(t('Signed in as {e}. Syncing your farms…', { e: email }), 4000);
        })
        .catch((e) => {
          failed = e.message;
          const w = form.querySelector('[data-wait]');
          if (w) {
            w.textContent = failed;
            w.className = 'small neg';
          }
        });
    },
  });
  await done;
  s.cancel();
}

// ---------------- Farm tracker import ----------------
const tag = (s) => {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
};

/** Maps one farm tracker row to an Uma Farm record. Ids are stable, so importing again updates. */
export const trackerRecord = (e, owner) => ({
  id: `trk-${tag(owner)}-${e.id}`,
  type: e.type === 'income' ? 'income' : 'expense',
  date: e.date,
  crop: e.crop || 'Farm-wide',
  cycle: e.season || '',
  category: e.category || '',
  sub: e.subcategory || '',
  description: e.description || '',
  quantity: e.quantity,
  unit: e.unit || '',
  unitPrice: e.unit_price,
  amount: e.amount,
  payment: e.payment_mode || '',
  source: e.paid_from || '',
  party: e.party || '',
  notes: e.notes || '',
});

/** The tracker's own lists first (records use those names), then any defaults it doesn't have. */
export function mergeLists(tracker) {
  const base = withDefaults(null);
  if (!tracker) return base;
  const has = (arr, name) => arr.some((x) => String(x.name ?? x).toLowerCase() === String(name).toLowerCase());
  const out = {};
  for (const k of Object.keys(base)) {
    const theirs = Array.isArray(tracker[k]) ? tracker[k] : [];
    out[k] = [...theirs, ...base[k].filter((x) => !has(theirs, x.name ?? x))];
  }
  return out;
}

async function trackerImport() {
  if (!sync.status().signedIn) {
    const go = await dialog({
      title: t('Import from the farm tracker'),
      body: `<p>${esc(t('This copies your records from the ryanbarnal.com farm tracker into Uma Farm. Sign in first with the same email you use for the tracker.'))}</p>`,
      ok: t('Sign in'),
      onOk: () => true,
    });
    if (go) await signInDialog();
    if (!sync.status().signedIn) return;
  }
  let data;
  try {
    data = await sync.trackerData();
  } catch (e) {
    return toast(e.message, 5000);
  }
  const choices = [{ value: '', label: t('My farm tracker ({n} records)', { n: data.entries.length }) }, ...data.shared.map((s) => ({ value: s.owner, label: t('Shared with me by {o}', { o: s.owner }) }))];
  await dialog({
    title: t('Import from the farm tracker'),
    body: `<p>${esc(t('Copies the records and lists into a farm of their own in Uma Farm. Your farm tracker is not changed. Importing again later brings in new and changed records without doubling them.'))}</p>
      <label class="field"><span>${esc(t('Farm to import'))}</span><select name="owner">${options(choices, '')}</select></label>`,
    ok: t('Import'),
    async onOk(form) {
      const owner = form.elements.owner.value;
      const d = owner ? await sync.trackerData(owner).catch((e) => ({ error: e.message })) : data;
      if (d.error) return d.error;
      if (!d.entries.length) return t('There are no records in that farm tracker.');
      const n = await importTracker(d);
      toast(t('{n} records imported into {f}', { n, f: store.state.farm.name }), 5000);
      location.hash = '#/dashboard';
      return true;
    },
  });
}

/** Creates (or reuses) the farm for one tracker account and fills it. Returns the number of records. */
export async function importTracker(d) {
  const owner = d.owner;
  const existing = store.state.farms.find((f) => f.importedFrom === owner);
  if (existing) await store.open(existing.id);
  else {
    await store.addFarm(owner === d.email ? t('Farm tracker') : t('Farm tracker: {o}', { o: owner }));
    // The tracker worked in Philippine pesos and metric units.
    await store.updateFarm((f) => Object.assign(f, { importedFrom: owner, currency: 'PHP', country: 'PH', units: 'metric', lists: mergeLists(d.lists) }));
  }
  if (existing) await store.updateFarm((f) => (f.lists = mergeLists({ ...d.lists, ...f.lists })));
  return store.upsertRecords(d.entries.map((e) => trackerRecord(e, owner)));
}
