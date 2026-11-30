// Settings → Sharing: the farm's owner shares it by email with partners as Viewer (can only look)
// or Editor (can add and change records). Roles are checked on the server too.
import { esc, toast, options, confirmDialog } from '../util.js';
import { t } from '../i18n.js';
import * as store from '../store.js';
import * as sync from '../sync.js';

const ROLE = { owner: 'Owner', editor: 'Editor: can add and change records', viewer: 'Viewer: can only look' };

export function sharingSection() {
  return `<div class="section card" id="share-card"><h2 style="margin-bottom:6px">${esc(t('Sharing'))}</h2><div data-share>${
    sync.status().signedIn
      ? `<p class="muted small">${esc(t('Loading who has access…'))}</p>`
      : `<p class="muted">${esc(t('Sign in to sync first. Then you can share this farm with partners by email, as viewers (can only look) or editors (can add and change records).'))}</p>`
  }</div></div>`;
}

export function bindSharing(el) {
  const box = el.querySelector('[data-share]');
  if (!box || !sync.status().signedIn) return;
  const farm = store.state.farm;
  const draw = async () => {
    let res;
    try {
      res = await sync.members(farm.id);
    } catch (e) {
      box.innerHTML = `<p class="muted">${esc(/access/i.test(e.message) ? t('This farm hasn’t reached your account yet. Choose Sync now above, then open Settings again.') : e.message)}</p>`;
      return;
    }
    if (!box.isConnected) return;
    const me = sync.status().email;
    const owner = res.role === 'owner';
    box.innerHTML = `
      <p class="muted small">${esc(owner ? t('Partners sign in at ryanbarnal.com with their own email and a one-time PIN, in the web app or the desktop app, and then see this farm.') : t('This farm is shared with you. Only its owner can change who has access.'))}</p>
      <div class="table-wrap"><table><tbody>${res.members
        .map(
          (m) => `<tr><td>${esc(m.email)}${m.email === me ? ` <span class="tag">${esc(t('You'))}</span>` : ''}</td>
        <td>${owner && m.role !== 'owner' ? `<select data-role="${esc(m.email)}" aria-label="${esc(t('Role'))}">${options([{ value: 'viewer', label: t('Viewer') }, { value: 'editor', label: t('Editor') }], m.role)}</select>` : esc(t(ROLE[m.role] || m.role))}</td>
        <td class="num">${owner && m.role !== 'owner' ? `<button class="btn sm danger" data-remove="${esc(m.email)}">${esc(t('Remove'))}</button>` : ''}</td></tr>`,
        )
        .join('')}</tbody></table></div>
      ${
        owner
          ? `<form class="add-inline share-add" data-add><input name="email" type="email" placeholder="${esc(t('partner@example.com'))}" required>
        <select name="role">${options([{ value: 'viewer', label: t('Viewer: can only look') }, { value: 'editor', label: t('Editor: can add and change records') }], 'viewer')}</select>
        <button class="btn primary sm">${esc(t('Share'))}</button></form>`
          : `<button class="btn sm" data-leave style="margin-top:10px">${esc(t('Leave this farm'))}</button>`
      }`;
    box.querySelector('[data-add]')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      try {
        await sync.share(farm.id, d.email, d.role);
        toast(t('Shared with {e}', { e: d.email }));
        draw();
      } catch (err) {
        toast(err.message, 4500);
      }
    });
    box.querySelectorAll('[data-role]').forEach((sel) =>
      sel.addEventListener('change', async () => {
        try {
          await sync.share(farm.id, sel.dataset.role, sel.value);
          toast(t('Saved'));
        } catch (err) {
          toast(err.message, 4500);
          draw();
        }
      }),
    );
    box.querySelectorAll('[data-remove]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!(await confirmDialog(t('Remove {e}?', { e: b.dataset.remove }), t('They lose access to this farm on all their devices.'), t('Remove')))) return;
        await sync.unshare(farm.id, b.dataset.remove).catch((err) => toast(err.message, 4500));
        draw();
      }),
    );
    box.querySelector('[data-leave]')?.addEventListener('click', async () => {
      if (!(await confirmDialog(t('Leave {f}?', { f: farm.name }), t('It is removed from your devices. The owner can share it with you again.'), t('Leave')))) return;
      try {
        await sync.unshare(farm.id, me);
        await sync.syncNow();
        toast(t('You left the farm'));
      } catch (err) {
        toast(err.message, 4500);
      }
    });
  };
  draw();
}
