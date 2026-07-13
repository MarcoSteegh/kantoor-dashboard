import { API_BASE } from './config.ts';
import { apiRequest } from './api.ts';
import { store } from './store.ts';
import { maxLength, validate, password as validatePassword } from './validate.ts';
import { closeUsersModal } from './modal.ts';
import { askConfirm } from './confirm.ts';
import { showNotice, apiCall } from './render.ts';

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export async function addUserFromModule(): Promise<void> {
  const name = (byId<HTMLInputElement>('new-user-name')?.value || '').trim();
  const password = byId<HTMLInputElement>('new-user-password')?.value || '';
  const role = byId<HTMLSelectElement>('new-user-role')?.value || '';

  if (!name) return;
  if (!validate(showNotice,
    () => maxLength(name, 100, 'Naam'),
    () => validatePassword(password),
  )) return;

  await apiCall(async () => {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name, password, role });
    const nameEl = byId<HTMLInputElement>('new-user-name');
    if (nameEl) nameEl.value = '';
    const passEl = byId<HTMLInputElement>('new-user-password');
    if (passEl) passEl.value = '';
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    closeUsersModal();
  }, 'toevoegen medewerker', 'Medewerker toegevoegd.');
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
    closeUsersModal();
  }, 'verwijderen medewerker', 'Medewerker verwijderd.');
}