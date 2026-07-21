// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  closeUsersModal: vi.fn(),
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

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/modal.ts', () => ({
  closeUsersModal: modalMocks.closeUsersModal,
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

import { addUserFromModule, removeUserFromModule } from '../assets/users-admin.ts';
import { store } from '../assets/store.ts';

function setupDOM() {
  document.body.innerHTML = `
    <input id="new-user-name" value="Anna">
    <input id="new-user-password" value="SterkWachtwoord1">
    <select id="new-user-role"><option value="medewerker" selected>medewerker</option></select>
    <input id="new-user-extension" value="101">
    <select id="remove-user-select"><option value="1" selected>Marco</option></select>
    <select id="reassign-user-select"><option value="2" selected>Anna</option></select>
  `;
}

describe('users-admin', () => {
  beforeEach(() => {
    setupDOM();
    store.users = [
      { id: 1, name: 'Marco', role: 'beheerder' },
      { id: 2, name: 'Anna', role: 'medewerker' },
    ];
    store.tasks = [];
    modalMocks.closeUsersModal.mockClear();
    confirmMocks.askConfirm.mockReset();
    renderMocks.showNotice.mockClear();
    renderMocks.apiCall.mockClear();
    apiMocks.apiRequest.mockClear();
    appMocks.refreshAll.mockClear();
  });

  it('adds a user and clears the form', async () => {
    apiMocks.apiRequest.mockResolvedValue({ ok: true });

    await addUserFromModule();

    expect(apiMocks.apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/users.php', {
      name: 'Anna',
      password: 'SterkWachtwoord1',
      role: 'medewerker',
      extension: '101',
    });
    expect((document.getElementById('new-user-name') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-password') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-extension') as HTMLInputElement).value).toBe('');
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
});
