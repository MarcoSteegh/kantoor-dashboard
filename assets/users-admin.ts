import { API_BASE } from './config.ts';
import { apiRequest } from './api.ts';
import { store } from './store.ts';
import { maxLength, validate, password as validatePassword, email as validateEmail } from './validate.ts';
import { closeUsersModal, clearModalGuard } from './modal.ts';
import { logout } from './auth.ts';
import { askConfirm } from './confirm.ts';
import { showNotice, apiCall } from './render.ts';
import { byId } from './dom.ts';
import { escapeText } from './utils.ts';

export async function addUserFromModule(): Promise<void> {
  const name = (byId<HTMLInputElement>('new-user-name')?.value || '').trim();
  const password = byId<HTMLInputElement>('new-user-password')?.value || '';
  const role = byId<HTMLSelectElement>('new-user-role')?.value || '';
  const extension = (byId<HTMLInputElement>('new-user-extension')?.value || '').trim();
  const email = (byId<HTMLInputElement>('new-user-email')?.value || '').trim();

  if (!name) return;
  if (!validate(showNotice,
    () => maxLength(name, 100, 'Naam'),
    () => validatePassword(password),
    () => email ? validateEmail(email, 'E-mail') : null,
  )) return;

  await apiCall(async () => {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name, password, role, extension, email });
    const nameEl = byId<HTMLInputElement>('new-user-name');
    if (nameEl) nameEl.value = '';
    const passEl = byId<HTMLInputElement>('new-user-password');
    if (passEl) passEl.value = '';
    const extEl = byId<HTMLInputElement>('new-user-extension');
    if (extEl) extEl.value = '';
    const emailEl = byId<HTMLInputElement>('new-user-email');
    if (emailEl) emailEl.value = '';
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    clearModalGuard('users-modal');
    closeUsersModal();
  }, 'toevoegen medewerker', 'Medewerker toegevoegd.');
}

export function populateEditUserSelect(): void {
  const sel = byId<HTMLSelectElement>('edit-user-select');
  if (!sel) return;
  sel.innerHTML = '<option value="">Kies een medewerker</option>' + store.users.map(u => `<option value="${u.id}">${escapeText(u.name)}</option>`).join('');
  populateEditUserFields();

  const reassignSel = byId<HTMLSelectElement>('reassign-user-select');
  if (reassignSel) {
    reassignSel.innerHTML = '<option value="">Kies een medewerker</option>' + store.users.map(u => `<option value="${u.id}">${escapeText(u.name)}</option>`).join('');
  }

  const resetMfaSel = byId<HTMLSelectElement>('reset-mfa-user-select');
  if (resetMfaSel) {
    resetMfaSel.innerHTML = '<option value="">Kies een medewerker</option>' + store.users.map(u => `<option value="${u.id}">${escapeText(u.name)}</option>`).join('');
  }
}

export function populateEditUserFields(): void {
  const sel = byId<HTMLSelectElement>('edit-user-select');
  const userId = Number(sel?.value);
  const user = store.users.find(u => u.id === userId);
  if (!user) return;
  const roleEl = byId<HTMLSelectElement>('edit-user-role');
  const extEl = byId<HTMLInputElement>('edit-user-extension');
  const emailEl = byId<HTMLInputElement>('edit-user-email');
  if (roleEl) roleEl.value = user.role || 'medewerker';
  if (extEl) extEl.value = user.extension || '';
  if (emailEl) emailEl.value = user.email || '';
}

export async function editUserFromModule(): Promise<void> {
  const userId = Number(byId<HTMLSelectElement>('edit-user-select')?.value);
  const role = byId<HTMLSelectElement>('edit-user-role')?.value || 'medewerker';
  const extension = (byId<HTMLInputElement>('edit-user-extension')?.value || '').trim();
  const email = (byId<HTMLInputElement>('edit-user-email')?.value || '').trim();

  if (!userId) return;

  const user = store.users.find(u => u.id === userId);
  if (!user) return;

  if (!validate(showNotice,
    () => maxLength(user.name, 100, 'Naam'),
    () => email ? validateEmail(email, 'E-mail') : null,
  )) return;

  await apiCall(async () => {
    await apiRequest('PUT', `${API_BASE}/api/users.php?id=${userId}`, { name: user.name, role, extension, email });
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    clearModalGuard('users-modal');
    closeUsersModal();
  }, 'bijwerken medewerker', 'Medewerker bijgewerkt.');
}

export async function resetUserMfaFromModule(): Promise<void> {
  const resetId = Number(byId<HTMLSelectElement>('reset-mfa-user-select')?.value);
  if (!resetId) {
    showNotice('Kies een medewerker om 2FA te resetten.', 'error');
    return;
  }

  const user = store.users.find(u => u.id === resetId);
  if (!user) return;

  const isSelf = store.currentUser?.id === user.id;
  const message = isSelf
    ? `Reset je eigen 2FA? Je huidige sessie wordt beëindigd en bij de volgende login stel je een nieuwe 2FA in.`
    : `Reset de 2FA van "${user.name}"? Actieve sessies en 2FA-login-tokens worden ingetrokken; ${user.name} stelt bij de volgende login een nieuwe 2FA in.`;
  const ok = await askConfirm(message, { okText: '2FA resetten' });
  if (!ok) return;

  await apiCall(async () => {
    await apiRequest('POST', `${API_BASE}/api/mfa.php`, { action: 'reset', user_id: user.id });
    const sel = byId<HTMLSelectElement>('reset-mfa-user-select');
    if (sel) sel.value = '';
    if (isSelf) {
      clearModalGuard('users-modal');
      closeUsersModal();
      await logout();
    }
  }, '2FA resetten', `2FA van "${user.name}" gereset.`);
}

export async function removeUserFromModule(withReassign: boolean): Promise<void> {
  const removeId = Number(byId<HTMLSelectElement>('remove-user-select')?.value);
  const reassignId = Number(byId<HTMLSelectElement>('reassign-user-select')?.value);
  if (!removeId) return;

  const removeUser = store.users.find(u => u.id === removeId);
  const reassignUser = store.users.find(u => u.id === reassignId);
  if (!removeUser) return;

  if (withReassign) {
    if (!reassignUser) {
      showNotice('Kies een medewerker om dossiers naar te herkoppelen.', 'error');
      return;
    }
    if (removeId === reassignId) {
      showNotice('Kies een andere medewerker om dossiers naar te herkoppelen.', 'error');
      return;
    }

    const ok = await askConfirm(`Verwijder "${removeUser.name}" en koppel dossiers naar "${reassignUser.name}"?`, { okText: 'Verwijderen & herkoppelen' });
    if (!ok) return;

    await apiCall(async () => {
      await apiRequest('POST', `${API_BASE}/api/reassign.php`, { from_user_id: removeUser.id, to_user_id: reassignUser.id });
      await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
      const { refreshAll } = await import('./app.ts');
      await refreshAll();
      clearModalGuard('users-modal');
      closeUsersModal();
    }, 'herkoppelen', 'Medewerker verwijderd en dossiers overgedragen.');
    return;
  }

  const hasTasks = store.tasks.some(t => t.userId === removeUser.id);
  if (hasTasks) {
    showNotice(`Verwijderen geblokkeerd: "${removeUser.name}" heeft nog dossiers.`, 'error');
    return;
  }

  const ok = await askConfirm(`Verwijder "${removeUser.name}"?`, { okText: 'Verwijderen' });
  if (!ok) return;

  await apiCall(async () => {
    await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    clearModalGuard('users-modal');
    closeUsersModal();
  }, 'verwijderen medewerker', 'Medewerker verwijderd.');
}