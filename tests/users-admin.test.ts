// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  closeUsersModal: vi.fn(),
  clearModalGuard: vi.fn(),
}));

const confirmMocks = vi.hoisted(() => ({
  askConfirm: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({
  showNotice: vi.fn(),
  apiCall: vi.fn(async (fn: () => Promise<unknown>) => fn()),
}));

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

const appMocks = vi.hoisted(() => ({
  refreshAll: vi.fn(async () => undefined),
}));

const authMocks = vi.hoisted(() => ({
  logout: vi.fn(async () => undefined),
}));

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/modal.ts', () => ({
  closeUsersModal: modalMocks.closeUsersModal,
  clearModalGuard: modalMocks.clearModalGuard,
}));

vi.mock('../assets/confirm.ts', () => ({
  askConfirm: confirmMocks.askConfirm,
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: renderMocks.showNotice,
  apiCall: renderMocks.apiCall,
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: apiMocks.apiRequest,
}));

vi.mock('../assets/app.ts', () => ({
  refreshAll: appMocks.refreshAll,
}));

vi.mock('../assets/auth.ts', () => ({
  logout: authMocks.logout,
}));

import { addUserFromModule, removeUserFromModule, editUserFromModule, populateEditUserSelect, populateEditUserFields, resetUserMfaFromModule } from '../assets/users-admin.ts';
import { store } from '../assets/store.ts';

function setupDOM() {
  document.body.innerHTML = `
    <input id="new-user-name" value="Anna">
    <input id="new-user-password" value="SterkWachtwoord1">
    <select id="new-user-role"><option value="medewerker" selected>medewerker</option></select>
    <input id="new-user-extension" value="101">
    <input id="new-user-email" value="anna@bedrijf.nl">
    <select id="remove-user-select"><option value="1" selected>Marco</option></select>
    <select id="reassign-user-select"><option value="2" selected>Anna</option></select>
    <select id="edit-user-select"><option value="1" selected>Marco</option></select>
    <select id="edit-user-role"><option value="beheerder" selected>beheerder</option></select>
    <input id="edit-user-extension" value="">
    <input id="edit-user-email" value="">
    <select id="reset-mfa-user-select"><option value="">Kies een medewerker</option><option value="1">Marco</option><option value="2" selected>Anna</option></select>
  `;
}

describe('users-admin', () => {
  beforeEach(() => {
    setupDOM();
    store.users = [
      { id: 1, name: 'Marco', role: 'beheerder', email: 'marco@kantoor.nl' },
      { id: 2, name: 'Anna', role: 'medewerker', email: '' },
    ];
    store.tasks = [];
    modalMocks.closeUsersModal.mockClear();
    confirmMocks.askConfirm.mockReset();
    renderMocks.showNotice.mockClear();
    renderMocks.apiCall.mockClear();
    apiMocks.apiRequest.mockClear();
    appMocks.refreshAll.mockClear();
    authMocks.logout.mockClear();
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
  });

  it('adds a user and clears the form', async () => {
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await addUserFromModule();

    expect(apiMocks.apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/users.php', {
      name: 'Anna',
      password: 'SterkWachtwoord1',
      role: 'medewerker',
      extension: '101',
      email: 'anna@bedrijf.nl',
    });
    expect((document.getElementById('new-user-name') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-password') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-extension') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-email') as HTMLInputElement).value).toBe('');
    expect(appMocks.refreshAll).toHaveBeenCalled();
    expect(modalMocks.closeUsersModal).toHaveBeenCalled();
  });

  it('blocks removal when user still has tasks', async () => {
    store.tasks = [{ id: 10, title: 'Taak', status: 'Uitvoeren', deadline: null, userId: 1, notes: '', meta: { client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' }, user: 'Marco' }];

    await removeUserFromModule(false);

    expect(renderMocks.showNotice).toHaveBeenCalledWith('Verwijderen geblokkeerd: "Marco" heeft nog dossiers.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('reassigns tasks and deletes the user after confirmation', async () => {
    confirmMocks.askConfirm.mockResolvedValue(true);
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await removeUserFromModule(true);

    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(apiMocks.apiRequest).toHaveBeenNthCalledWith(1, 'POST', '/kantoor-dashboard/api/reassign.php', {
      from_user_id: 1,
      to_user_id: 2,
    });
    expect(apiMocks.apiRequest).toHaveBeenNthCalledWith(2, 'DELETE', '/kantoor-dashboard/api/users.php?id=1');
    expect(appMocks.refreshAll).toHaveBeenCalled();
    expect(modalMocks.closeUsersModal).toHaveBeenCalled();
  });

  it('blocks reassignment to the same user', async () => {
    (document.getElementById('reassign-user-select') as HTMLSelectElement).innerHTML = '<option value="1" selected>Marco</option>';

    await removeUserFromModule(true);

    expect(renderMocks.showNotice).toHaveBeenCalledWith('Kies een andere medewerker om dossiers naar te herkoppelen.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('does nothing without a name', async () => {
    (document.getElementById('new-user-name') as HTMLInputElement).value = '   ';

    await addUserFromModule();

    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('shows a validation error for a weak password', async () => {
    (document.getElementById('new-user-password') as HTMLInputElement).value = 'zwak';

    await addUserFromModule();

    expect(renderMocks.showNotice).toHaveBeenCalled();
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('shows a validation error for an invalid e-mail', async () => {
    (document.getElementById('new-user-email') as HTMLInputElement).value = 'geen-e-mail';

    await addUserFromModule();

    expect(renderMocks.showNotice).toHaveBeenCalledWith('E-mail is niet geldig.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('accepts an empty e-mail on add', async () => {
    apiMocks.apiRequest.mockResolvedValue({ ok: true });
    (document.getElementById('new-user-email') as HTMLInputElement).value = '';

    await addUserFromModule();

    expect(apiMocks.apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/users.php', expect.objectContaining({ email: '' }));
  });

  it('rejects reassignment when no target user is chosen', async () => {
    (document.getElementById('reassign-user-select') as HTMLSelectElement).value = '';

    await removeUserFromModule(true);

    expect(renderMocks.showNotice).toHaveBeenCalledWith('Kies een medewerker om dossiers naar te herkoppelen.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('deletes a user without tasks after confirmation', async () => {
    confirmMocks.askConfirm.mockResolvedValue(true);
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await removeUserFromModule(false);

    expect(confirmMocks.askConfirm).toHaveBeenCalledWith('Verwijder "Marco"?', { okText: 'Verwijderen' });
    expect(apiMocks.apiRequest).toHaveBeenCalledWith('DELETE', '/kantoor-dashboard/api/users.php?id=1');
    expect(appMocks.refreshAll).toHaveBeenCalled();
    expect(modalMocks.closeUsersModal).toHaveBeenCalled();
  });

  it('stops when the removal confirmation is declined', async () => {
    confirmMocks.askConfirm.mockResolvedValue(false);

    await removeUserFromModule(false);

    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('populates the edit and reassign selects', () => {
    populateEditUserSelect();
    const edit = document.getElementById('edit-user-select') as HTMLSelectElement;
    const reassign = document.getElementById('reassign-user-select') as HTMLSelectElement;
    expect(edit.innerHTML).toContain('>Marco<');
    expect(edit.innerHTML).toContain('>Anna<');
    expect(reassign.innerHTML).toContain('>Anna<');
    const resetMfa = document.getElementById('reset-mfa-user-select') as HTMLSelectElement;
    expect(resetMfa.innerHTML).toContain('>Marco<');
    expect(resetMfa.innerHTML).toContain('>Anna<');
  });

  it('returns early when the edit select is missing', () => {
    (document.getElementById('edit-user-select') as HTMLElement).remove();
    expect(() => populateEditUserSelect()).not.toThrow();
  });

  it('fills role, extension and e-mail for the selected user', () => {
    (document.getElementById('edit-user-role') as HTMLSelectElement).value = '';
    (document.getElementById('edit-user-extension') as HTMLInputElement).value = '';
    (document.getElementById('edit-user-email') as HTMLInputElement).value = '';

    populateEditUserFields();

    expect((document.getElementById('edit-user-role') as HTMLSelectElement).value).toBe('beheerder');
    expect((document.getElementById('edit-user-email') as HTMLInputElement).value).toBe('marco@kantoor.nl');
  });

  it('updates a user and closes the modal', async () => {
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await editUserFromModule();

    expect(apiMocks.apiRequest).toHaveBeenCalledWith('PUT', '/kantoor-dashboard/api/users.php?id=1', {
      name: 'Marco',
      role: 'beheerder',
      extension: '',
      email: '',
    });
    expect(appMocks.refreshAll).toHaveBeenCalled();
    expect(modalMocks.closeUsersModal).toHaveBeenCalled();
  });

  it('rejects an invalid e-mail when editing', async () => {
    (document.getElementById('edit-user-email') as HTMLInputElement).value = 'ongeldig';

    await editUserFromModule();

    expect(renderMocks.showNotice).toHaveBeenCalledWith('E-mail is niet geldig.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('does nothing when the edit select is empty', async () => {
    (document.getElementById('edit-user-select') as HTMLSelectElement).value = '';

    await editUserFromModule();

    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('resets another user’s 2FA after confirmation', async () => {
    confirmMocks.askConfirm.mockResolvedValue(true);
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await resetUserMfaFromModule();

    expect(confirmMocks.askConfirm).toHaveBeenCalledWith(expect.stringContaining('"Anna"'), { okText: '2FA resetten' });
    expect(apiMocks.apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/mfa.php', {
      action: 'reset',
      user_id: 2,
    });
    expect((document.getElementById('reset-mfa-user-select') as HTMLSelectElement).value).toBe('');
    expect(authMocks.logout).not.toHaveBeenCalled();
    expect(renderMocks.apiCall).toHaveBeenCalledWith(expect.any(Function), '2FA resetten', '2FA van "Anna" gereset.');
  });

  it('does not reset 2FA when confirmation is declined', async () => {
    confirmMocks.askConfirm.mockResolvedValue(false);

    await resetUserMfaFromModule();

    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('requires a user selection before resetting 2FA', async () => {
    (document.getElementById('reset-mfa-user-select') as HTMLSelectElement).value = '';

    await resetUserMfaFromModule();

    expect(renderMocks.showNotice).toHaveBeenCalledWith('Kies een medewerker om 2FA te resetten.', 'error');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('logs out the current admin when resetting their own 2FA', async () => {
    (document.getElementById('reset-mfa-user-select') as HTMLSelectElement).value = '1';
    confirmMocks.askConfirm.mockResolvedValue(true);
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await resetUserMfaFromModule();

    expect(confirmMocks.askConfirm).toHaveBeenCalledWith(expect.stringContaining('je eigen 2FA'), { okText: '2FA resetten' });
    expect(apiMocks.apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/mfa.php', {
      action: 'reset',
      user_id: 1,
    });
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith('users-modal');
    expect(modalMocks.closeUsersModal).toHaveBeenCalled();
    expect(authMocks.logout).toHaveBeenCalled();
  });
});
