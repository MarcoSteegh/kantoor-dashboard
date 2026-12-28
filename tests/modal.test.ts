// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  APP_VERSION: '9.9.9',
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: [],
  PRIORITIES: [],
  dossierTypes: [],
  defaultMeta: Object.freeze({}),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

vi.mock('../assets/users-admin.ts', () => ({
  populateEditUserSelect: vi.fn(),
}));

import {
  getOpenModalId, trapFocus, showModal, hideModal, closeModal,
  openModal, editTask, saveTask, deleteTask, openUsersModal,
  closeUsersModal, openAboutModal, closeAboutModal,
  isModalDirty, clearModalGuard,
} from '../assets/modal.ts';
import { populateEditUserSelect } from '../assets/users-admin.ts';
import type { Task } from '../assets/store.ts';
import type { KcTaskModal } from '../assets/components/task-modal.ts';

function setupDOM() {
  document.body.innerHTML = `
    <button id="outside-btn">Buiten</button>
    <div id="modal-a" class="modal" style="display:none">
      <div class="modal-content">
        <input id="input-a" type="text">
        <button id="btn-last">Laatste</button>
      </div>
    </div>
    <div id="task-modal" class="modal" style="display:none"></div>
    <div id="users-modal" class="modal" style="display:none">
      <input id="new-user-name" value="oud">
      <input id="new-user-password" value="oud-pass">
      <input id="new-user-extension" value="100">
      <input id="new-user-email" value="oud@mail.nl">
      <select id="new-user-role"><option value="medewerker">Medewerker</option></select>
      <select id="edit-user-select"><option value="">Kies een medewerker</option></select>
      <select id="edit-user-role"><option value="medewerker">Medewerker</option></select>
      <input id="edit-user-extension" value="100">
      <input id="edit-user-email" value="oud@mail.nl">
      <select id="remove-user-select"><option value="">Kies een medewerker</option></select>
      <select id="reassign-user-select"><option value="">Kies een medewerker</option></select>
    </div>
    <div id="client-modal" class="modal" style="display:none">
      <div class="modal-content">
        <input id="client-name" type="text" value="Bestaande BV">
        <select id="client-legal-form"><option value="">Kies</option><option value="bv">B.V.</option></select>
      </div>
    </div>
    <div id="about-modal" class="modal" style="display:none"><span id="about-version"></span></div>
    <div id="settings-modal" class="modal" style="display:none">
      <input id="settings-folder-business-subdir" type="text" value="Ondernemingen">
      <input id="settings-folder-private-subdir" type="text" value="Particulieren">
      <div id="mfa-settings-status"><input id="mfa-disable-code" type="text" value="123456"></div>
      <div id="settings-sync-status"></div>
    </div>
  `;
}

function taskModal(): KcTaskModal {
  return document.getElementById('task-modal') as KcTaskModal;
}

beforeEach(() => {
  setupDOM();
  vi.clearAllMocks();
});

describe('getOpenModalId', () => {
  it('begint als null en volgt de modals', () => {
    expect(getOpenModalId()).toBeNull();
    showModal('modal-a');
    expect(getOpenModalId()).toBe('modal-a');
    hideModal('modal-a');
    expect(getOpenModalId()).toBeNull();
  });
});

describe('hideModal focus-restore', () => {
  it('geeft focus terug aan het laatst actieve element', () => {
    const outside = document.getElementById('outside-btn') as HTMLButtonElement;
    outside.focus();
    showModal('modal-a');
    hideModal('modal-a');
    expect(document.activeElement).toBe(outside);
  });

  it('herstellen van focus alleen als er geen andere modal open is', () => {
    const outside = document.getElementById('outside-btn') as HTMLButtonElement;
    outside.focus();
    showModal('modal-a');
    showModal('users-modal');
    hideModal('users-modal');
    expect(document.activeElement).not.toBe(outside);
  });
});

describe('trapFocus', () => {
  it('doet niets zonder open modal', () => {
    const e = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    expect(() => trapFocus(e)).not.toThrow();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('verplaatst focus van laatste naar eerste met Tab', () => {
    showModal('modal-a');
    const e = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    (document.getElementById('btn-last') as HTMLButtonElement).focus();
    trapFocus(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(document.getElementById('input-a'));
  });

  it('verplaatst focus van eerste naar laatste met Shift+Tab', () => {
    showModal('modal-a');
    const e = { shiftKey: true, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    (document.getElementById('input-a') as HTMLInputElement).focus();
    trapFocus(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(document.getElementById('btn-last'));
  });

  it('doet niets als de focus al binnen de modal is', () => {
    showModal('modal-a');
    const e = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapFocus(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });
});

describe('closeModal', () => {
  it('roept close() aan op task-modal als die bestaat', () => {
    const close = vi.fn();
    taskModal().close = close;
    closeModal();
    expect(close).toHaveBeenCalled();
  });

  it('verbergt task-modal als close() ontbreekt', () => {
    showModal('task-modal');
    closeModal();
    expect(taskModal().style.display).toBe('none');
  });
});

describe('openModal / editTask / saveTask / deleteTask', () => {
  it('geeft de taak door aan show()', () => {
    const show = vi.fn();
    taskModal().show = show;
    const task = { id: 1, title: 'X' } as unknown as Task;
    openModal(task);
    expect(show).toHaveBeenCalledWith(task);
  });

  it('roept show(null) aan zonder taak', () => {
    const show = vi.fn();
    taskModal().show = show;
    openModal();
    expect(show).toHaveBeenCalledWith(null);
  });

  it('editTask delegeert naar het element', () => {
    const edit = vi.fn();
    taskModal().editTask = edit;
    editTask(42);
    expect(edit).toHaveBeenCalledWith(42);
  });

  it('saveTask retourneert het resultaat van save()', async () => {
    const task = { id: 1, title: 'Opgeslagen' };
    taskModal().save = vi.fn().mockResolvedValue(task);
    await expect(saveTask()).resolves.toBe(task);
  });

  it('deleteTask delegeert het id', async () => {
    const del = vi.fn().mockResolvedValue(undefined);
    taskModal().deleteTask = del;
    await deleteTask(7);
    expect(del).toHaveBeenCalledWith(7);
  });
});

describe('gebruikers- en over-modal', () => {
  it('openUsersModal leegt de velden en toont de modal', async () => {
    openUsersModal();
    expect((document.getElementById('new-user-name') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-password') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-extension') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('new-user-email') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('users-modal') as HTMLDivElement).style.display).toBe('flex');
    await vi.waitFor(() => expect(populateEditUserSelect).toHaveBeenCalled());
  });

  it('openUsersModal reset de bewerken/verwijderen selecten en velden vóór showModal', () => {
    const editSel = document.getElementById('edit-user-select') as HTMLSelectElement;
    const editRole = document.getElementById('edit-user-role') as HTMLSelectElement;
    const editExt = document.getElementById('edit-user-extension') as HTMLInputElement;
    const editEmail = document.getElementById('edit-user-email') as HTMLInputElement;
    const removeSel = document.getElementById('remove-user-select') as HTMLSelectElement;
    const reassignSel = document.getElementById('reassign-user-select') as HTMLSelectElement;
    editSel.innerHTML = '<option value="1" selected>Marco</option>';
    editSel.value = '1';
    editRole.value = 'beheerder';
    editExt.value = '101';
    editEmail.value = 'marco@kantoor.nl';
    removeSel.value = '1';
    reassignSel.value = '2';
    openUsersModal();
    expect(editSel.value).toBe('');
    expect(editRole.value).toBe('medewerker');
    expect(editExt.value).toBe('');
    expect(editEmail.value).toBe('');
    expect(removeSel.value).toBe('');
    expect(reassignSel.value).toBe('');
    expect((document.getElementById('new-user-name') as HTMLInputElement).value).toBe('');
  });

  it('closeUsersModal verbergt de modal', () => {
    showModal('users-modal');
    closeUsersModal();
    expect((document.getElementById('users-modal') as HTMLDivElement).style.display).toBe('none');
  });

  it('openAboutModal toont de versie en de modal', () => {
    openAboutModal();
    expect((document.getElementById('about-version') as HTMLElement).textContent).toBe('9.9.9');
    expect((document.getElementById('about-modal') as HTMLDivElement).style.display).toBe('flex');
  });

  it('closeAboutModal verbergt de modal', () => {
    showModal('about-modal');
    closeAboutModal();
    expect((document.getElementById('about-modal') as HTMLDivElement).style.display).toBe('none');
  });
});

describe('modal guard (onopgeslagen wijzigingen)', () => {
  it('detecteert wijzigingen sinds het openen', () => {
    showModal('client-modal');
    expect(isModalDirty('client-modal')).toBe(false);
    (document.getElementById('client-name') as HTMLInputElement).value = 'Andere BV';
    expect(isModalDirty('client-modal')).toBe(true);
  });

  it('neemt de momentopname bij het openen als basis', () => {
    (document.getElementById('client-legal-form') as HTMLSelectElement).value = 'bv';
    showModal('client-modal');
    (document.getElementById('client-legal-form') as HTMLSelectElement).value = '';
    expect(isModalDirty('client-modal')).toBe(true);
  });

  it('clearModalGuard wist de wijzigingsstatus', () => {
    showModal('client-modal');
    (document.getElementById('client-name') as HTMLInputElement).value = 'Andere BV';
    clearModalGuard('client-modal');
    expect(isModalDirty('client-modal')).toBe(false);
  });

  it('markeert modals zonder formulier nooit als dirty', () => {
    showModal('modal-a');
    expect(isModalDirty('modal-a')).toBe(false);
  });

  it('houdt in Instellingen alleen de mappenstructuur-velden als opgeslagen wijziging bij', () => {
    showModal('settings-modal');
    const mfa = document.getElementById('mfa-settings-status')!;
    mfa.innerHTML = '<input id="mfa-disable-code" type="text" value="654321">';
    expect(isModalDirty('settings-modal')).toBe(false);

    (document.getElementById('settings-folder-business-subdir') as HTMLInputElement).value = 'Dossiers';
    expect(isModalDirty('settings-modal')).toBe(true);
  });
});
