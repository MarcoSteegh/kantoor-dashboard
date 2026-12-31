import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const navMocks = vi.hoisted(() => ({
  switchMode: vi.fn(),
  switchTab: vi.fn(),
  refreshViews: vi.fn(),
}));

const modalMocks = vi.hoisted(() => ({
  hideModal: vi.fn(),
  showModal: vi.fn(),
  closeModal: vi.fn(),
  isModalDirty: vi.fn(),
  clearModalGuard: vi.fn(),
  openModal: vi.fn(),
  editTask: vi.fn(),
  saveTask: vi.fn(),
  deleteTask: vi.fn(),
  openUsersModal: vi.fn(),
  closeUsersModal: vi.fn(),
  openAboutModal: vi.fn(),
  closeAboutModal: vi.fn(),
}));

const confirmMocks = vi.hoisted(() => ({
  resolveConfirm: vi.fn(),
  askConfirm: vi.fn(),
}));

const auditMocks = vi.hoisted(() => ({
  openAuditModal: vi.fn(),
  closeAuditModal: vi.fn(),
  clearAuditLog: vi.fn(),
  loadAudit: vi.fn(),
}));

const healthMocks = vi.hoisted(() => ({
  openHealthModal: vi.fn(),
  closeHealthModal: vi.fn(),
  loadHealth: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  login: vi.fn(),
  logout: vi.fn(),
  submitMfa: vi.fn(),
  cancelMfa: vi.fn(),
}));

const mfaMocks = vi.hoisted(() => ({
  loadMfaSettings: vi.fn(),
  startMfaEnrollment: vi.fn(),
  activateMfa: vi.fn(),
  cancelMfaEnrollment: vi.fn(),
  showMfaDisableForm: vi.fn(),
  confirmMfaDisable: vi.fn(),
}));

const apiMocks = vi.hoisted(() => ({
  callCustomer: vi.fn(),
  apiRequest: vi.fn(),
}));

const sseMocks = vi.hoisted(() => ({ stopSSE: vi.fn() }));

const usersMocks = vi.hoisted(() => ({
  addUserFromModule: vi.fn(),
  removeUserFromModule: vi.fn(),
  populateEditUserFields: vi.fn(),
  editUserFromModule: vi.fn(),
  resetUserMfaFromModule: vi.fn(),
}));

const credsMocks = vi.hoisted(() => ({
  openCredentialModal: vi.fn(),
  deleteCredential: vi.fn(),
  saveCredential: vi.fn(),
  openImportModal: vi.fn(),
  importSelectedEntries: vi.fn(),
}));

const folderMocks = vi.hoisted(() => ({
  handleFolderPick: vi.fn(),
  handleFolderZip: vi.fn(),
  handleFolderGenerate: vi.fn(),
  saveFolderSettings: vi.fn(),
  populateFolderSettings: vi.fn(),
}));

const tplMocks = vi.hoisted(() => ({
  openUploadModal: vi.fn(),
  saveTemplate: vi.fn(),
  downloadTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  previewTemplate: vi.fn(),
  toggleTemplatePin: vi.fn(),
  openEditModal: vi.fn(),
  saveTemplateEdit: vi.fn(),
}));

const exportMocks = vi.hoisted(() => ({
  exportPlanning: vi.fn(),
  exportPlanningICS: vi.fn(),
  exportClients: vi.fn(),
}));

const planningMocks = vi.hoisted(() => ({
  resolveSimilar: vi.fn(),
  openPlanningBatch: vi.fn(),
  savePlanningBatch: vi.fn(),
  renderPlanningYearGrid: vi.fn(),
}));

const shortcutsMocks = vi.hoisted(() => ({
  openKeyboardHelp: vi.fn(),
  closeKeyboardHelp: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({ showNotice: vi.fn() }));

const aiMocks = vi.hoisted(() => ({
  copyAIPrompt: vi.fn(),
  openAddPromptModal: vi.fn(),
  saveCustomPrompt: vi.fn(),
  deleteCustomPrompt: vi.fn(),
  triggerImportPrompts: vi.fn(),
}));

vi.mock('../assets/navigation.ts', () => ({
  switchMode: navMocks.switchMode,
  switchTab: navMocks.switchTab,
  refreshViews: navMocks.refreshViews,
}));
vi.mock('../assets/usage.ts', () => ({ trackUsage: vi.fn() }));
vi.mock('../assets/modal.ts', () => ({
  hideModal: modalMocks.hideModal,
  showModal: modalMocks.showModal,
  closeModal: modalMocks.closeModal,
  isModalDirty: modalMocks.isModalDirty,
  clearModalGuard: modalMocks.clearModalGuard,
  openModal: modalMocks.openModal,
  editTask: modalMocks.editTask,
  saveTask: modalMocks.saveTask,
  deleteTask: modalMocks.deleteTask,
  openUsersModal: modalMocks.openUsersModal,
  closeUsersModal: modalMocks.closeUsersModal,
  openAboutModal: modalMocks.openAboutModal,
  closeAboutModal: modalMocks.closeAboutModal,
}));
vi.mock('../assets/confirm.ts', () => ({
  resolveConfirm: confirmMocks.resolveConfirm,
  askConfirm: confirmMocks.askConfirm,
}));
vi.mock('../assets/audit.ts', () => ({
  openAuditModal: auditMocks.openAuditModal,
  closeAuditModal: auditMocks.closeAuditModal,
  clearAuditLog: auditMocks.clearAuditLog,
  loadAudit: auditMocks.loadAudit,
}));
vi.mock('../assets/health.ts', () => ({
  openHealthModal: healthMocks.openHealthModal,
  closeHealthModal: healthMocks.closeHealthModal,
  loadHealth: healthMocks.loadHealth,
}));
vi.mock('../assets/auth.ts', () => ({
  login: authMocks.login,
  logout: authMocks.logout,
  submitMfa: authMocks.submitMfa,
  cancelMfa: authMocks.cancelMfa,
}));
vi.mock('../assets/mfa.ts', () => ({
  loadMfaSettings: mfaMocks.loadMfaSettings,
  startMfaEnrollment: mfaMocks.startMfaEnrollment,
  activateMfa: mfaMocks.activateMfa,
  cancelMfaEnrollment: mfaMocks.cancelMfaEnrollment,
  showMfaDisableForm: mfaMocks.showMfaDisableForm,
  confirmMfaDisable: mfaMocks.confirmMfaDisable,
}));
vi.mock('../assets/api.ts', () => ({
  callCustomer: apiMocks.callCustomer,
  apiRequest: apiMocks.apiRequest,
}));
vi.mock('../assets/sse.ts', () => ({ stopSSE: sseMocks.stopSSE }));
vi.mock('../assets/users-admin.ts', () => ({
  addUserFromModule: usersMocks.addUserFromModule,
  removeUserFromModule: usersMocks.removeUserFromModule,
  populateEditUserFields: usersMocks.populateEditUserFields,
  editUserFromModule: usersMocks.editUserFromModule,
  resetUserMfaFromModule: usersMocks.resetUserMfaFromModule,
}));
vi.mock('../assets/credentials.ts', () => ({
  openCredentialModal: credsMocks.openCredentialModal,
  deleteCredential: credsMocks.deleteCredential,
  saveCredential: credsMocks.saveCredential,
  openImportModal: credsMocks.openImportModal,
  importSelectedEntries: credsMocks.importSelectedEntries,
}));
vi.mock('../assets/mappenstructuur.ts', () => ({
  handleFolderPick: folderMocks.handleFolderPick,
  handleFolderZip: folderMocks.handleFolderZip,
  handleFolderGenerate: folderMocks.handleFolderGenerate,
  saveFolderSettings: folderMocks.saveFolderSettings,
  populateFolderSettings: folderMocks.populateFolderSettings,
}));
vi.mock('../assets/templates.ts', () => ({
  openUploadModal: tplMocks.openUploadModal,
  saveTemplate: tplMocks.saveTemplate,
  downloadTemplate: tplMocks.downloadTemplate,
  deleteTemplate: tplMocks.deleteTemplate,
  previewTemplate: tplMocks.previewTemplate,
  toggleTemplatePin: tplMocks.toggleTemplatePin,
  openEditModal: tplMocks.openEditModal,
  saveTemplateEdit: tplMocks.saveTemplateEdit,
}));
vi.mock('../assets/export.ts', () => ({
  exportPlanning: exportMocks.exportPlanning,
  exportPlanningICS: exportMocks.exportPlanningICS,
  exportClients: exportMocks.exportClients,
}));
vi.mock('../assets/planning.ts', () => ({
  resolveSimilar: planningMocks.resolveSimilar,
  openPlanningBatch: planningMocks.openPlanningBatch,
  savePlanningBatch: planningMocks.savePlanningBatch,
  renderPlanningYearGrid: planningMocks.renderPlanningYearGrid,
}));
vi.mock('../assets/shortcuts.ts', () => ({
  openKeyboardHelp: shortcutsMocks.openKeyboardHelp,
  closeKeyboardHelp: shortcutsMocks.closeKeyboardHelp,
}));
vi.mock('../assets/render.ts', () => ({ showNotice: renderMocks.showNotice }));
vi.mock('../assets/ai.ts', () => ({
  copyAIPrompt: aiMocks.copyAIPrompt,
  openAddPromptModal: aiMocks.openAddPromptModal,
  saveCustomPrompt: aiMocks.saveCustomPrompt,
  deleteCustomPrompt: aiMocks.deleteCustomPrompt,
  triggerImportPrompts: aiMocks.triggerImportPrompts,
  handleImportPromptsFile: vi.fn(),
  applyAIPromptsFilters: vi.fn(),
  getAllPrompts: vi.fn(() => []),
  loadCustomPrompts: vi.fn(() => []),
}));
vi.mock('../assets/app.ts', () => ({
  refreshAll: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

import {
  ACTIONS,
  closeModalById,
  registerDashboardActions,
} from '../assets/actions.ts';
import { hasAction } from '../assets/delegator.ts';
import { resetDelegator } from '../assets/delegator.ts';

function ctx(el: HTMLElement): { e: MouseEvent; el: HTMLElement } {
  return { e: new MouseEvent('click', { bubbles: true }), el };
}

describe('actions: data-on-contract met index.html', () => {
  it('elke data-on in index.html heeft een geregistreerde actie', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const dataOnNames = Array.from(html.matchAll(/data-on="([^"]+)"/g)).map(
      (m) => m[1],
    );
    expect(dataOnNames.length).toBeGreaterThan(0);

    // 'login-form' is bewust geen actie: de submit gaat via de login-knop en
    // de Enter-toets, niet via een data-on-handler.
    const knownNoOps = new Set(['login-form']);
    for (const name of dataOnNames) {
      if (knownNoOps.has(name)) continue;
      expect(ACTIONS[name], `data-on="${name}" heeft geen actie`).toBeTypeOf(
        'function',
      );
    }
  });

  it('registerDashboardActions registreert alle acties in de delegator', () => {
    resetDelegator();
    registerDashboardActions();
    expect(hasAction('new-dossier')).toBe(true);
    expect(hasAction('logout')).toBe(true);
    expect(hasAction('main-tab')).toBe(true);
    expect(hasAction('tab')).toBe(true);
    expect(Object.keys(ACTIONS).length).toBeGreaterThan(50);
  });
});

describe('actions: handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('main-tab schakelt van mode', () => {
    const btn = document.createElement('button');
    btn.dataset.mode = 'planning';
    ACTIONS['main-tab'](ctx(btn));
    expect(navMocks.switchMode).toHaveBeenCalledWith('planning');
  });

  it('tab schakelt van view', () => {
    const btn = document.createElement('button');
    btn.dataset.tab = 'kanban';
    ACTIONS['tab'](ctx(btn));
    expect(navMocks.switchTab).toHaveBeenCalledWith('kanban', btn);
  });

  it('new-dossier opent het taakformulier', () => {
    ACTIONS['new-dossier'](ctx(document.createElement('button')));
    expect(modalMocks.openModal).toHaveBeenCalled();
  });

  it('users opent de gebruikersmodal', () => {
    ACTIONS['users'](ctx(document.createElement('button')));
    expect(modalMocks.openUsersModal).toHaveBeenCalled();
  });

  it('logout stopt SSE en logt uit', () => {
    ACTIONS['logout'](ctx(document.createElement('button')));
    expect(sseMocks.stopSSE).toHaveBeenCalled();
    expect(authMocks.logout).toHaveBeenCalled();
  });

  it('clear-filters leegt filters en herlaadt de views', () => {
    document.body.innerHTML = `
      <input id="search-input" value="gezocht">
      <div class="filter-bar"><select><option value="">Alles</option><option value="a">A</option></select></div>
    `;
    const select =
      document.querySelector<HTMLSelectElement>('.filter-bar select')!;
    select.value = 'a';

    ACTIONS['clear-filters'](ctx(document.createElement('button')));

    expect(
      (document.getElementById('search-input') as HTMLInputElement).value,
    ).toBe('');
    expect(select.value).toBe('');
    expect(navMocks.refreshViews).toHaveBeenCalled();
  });

  it('toggle-filters toggelt de filterbalk', () => {
    document.body.innerHTML = '<div class="filter-bar-fields"></div>';
    const fields = document.querySelector<HTMLElement>('.filter-bar-fields')!;

    ACTIONS['toggle-filters'](ctx(document.createElement('button')));
    expect(fields.classList.contains('open')).toBe(true);
    ACTIONS['toggle-filters'](ctx(document.createElement('button')));
    expect(fields.classList.contains('open')).toBe(false);
  });

  it('dismiss-news wist het nieuwsoverzicht en tekent opnieuw', async () => {
    const { store } = await import('../assets/store.ts');
    store.news = [{ kind: 'task', id: 1, title: 'X', deadline: null, status: 'open' }];
    ACTIONS['dismiss-news'](ctx(document.createElement('button')));
    expect(store.news).toHaveLength(0);
    expect(navMocks.refreshViews).toHaveBeenCalled();
  });

  it('open-btw-series, save-btw-series en toggle-client-all-years werken de klantdetails bij', async () => {
    window.openBtwSeries = vi.fn();
    window.saveBtwSeries = vi.fn().mockResolvedValue(undefined);
    const viewClientMock = vi.fn().mockResolvedValue(undefined);
    window.viewClient = viewClientMock;
    document.body.innerHTML = '<div id="client-detail-content"></div>';
    const detail = document.getElementById('client-detail-content') as HTMLElement & {
      client: { id: number };
      showAllYears: boolean;
    };
    detail.client = { id: 42 };
    detail.showAllYears = false;

    const btn = document.createElement('button');
    btn.dataset.client = '42';
    ACTIONS['open-btw-series'](ctx(btn));
    expect(window.openBtwSeries).toHaveBeenCalledWith(42);

    ACTIONS['save-btw-series'](ctx(btn));
    expect(window.saveBtwSeries).toHaveBeenCalled();

    ACTIONS['toggle-client-all-years'](ctx(btn));
    expect(viewClientMock).toHaveBeenLastCalledWith(42, true, true);
    detail.showAllYears = true;
    ACTIONS['toggle-client-all-years'](ctx(btn));
    expect(viewClientMock).toHaveBeenLastCalledWith(42, true, false);
  });

  it('toggle-news schakelt de nieuwslijst tussen compact en uitgebreid', async () => {
    const { store } = await import('../assets/store.ts');
    document.body.innerHTML = '<div id="dashboard-panel"></div>';
    store.news = Array.from({ length: 25 }, (_, i) => ({
      kind: 'task' as const, id: i + 1, title: `Taak ${i + 1}`, deadline: null, status: 'open',
    }));
    ACTIONS['toggle-news'](ctx(document.createElement('button')));
    expect(document.querySelector('.news-list--expanded')).not.toBeNull();
    ACTIONS['toggle-news'](ctx(document.createElement('button')));
    expect(document.querySelector('.news-list--expanded')).toBeNull();
  });

  it('close-about-modal sluit de about-modal', () => {
    ACTIONS['close-about-modal'](ctx(document.createElement('button')));
    expect(modalMocks.closeAboutModal).toHaveBeenCalled();
  });

  it('add-planning geeft de klant mee bij openen zodat Annuleren direct sluit', () => {
    window.openPlanningModal = vi.fn();
    const btn = document.createElement('button');
    btn.dataset.client = '42';
    ACTIONS['add-planning'](ctx(btn));
    expect(window.openPlanningModal).toHaveBeenCalledWith(undefined, 42);
  });

  it('refresh-health laadt de health-status', () => {
    ACTIONS['refresh-health'](ctx(document.createElement('button')));
    expect(healthMocks.loadHealth).toHaveBeenCalled();
  });

  it('edit-template opent de bewerkmodal met het document-id', () => {
    const btn = document.createElement('button');
    btn.dataset.id = '3';
    ACTIONS['edit-template'](ctx(btn));
    expect(tplMocks.openEditModal).toHaveBeenCalledWith(3);
  });

  it('close-template-edit sluit de bewerkmodal', () => {
    document.body.innerHTML = '<div id="template-edit-modal"></div>';
    ACTIONS['close-template-edit'](ctx(document.createElement('button')));
    expect(modalMocks.hideModal).toHaveBeenCalledWith('template-edit-modal');
  });

  it('save-template-edit bewaart de wijzigingen', () => {
    ACTIONS['save-template-edit'](ctx(document.createElement('button')));
    expect(tplMocks.saveTemplateEdit).toHaveBeenCalled();
  });

  it('open-client-tasks sluit de modal, schakelt naar Taken en vult de zoekbalk', () => {
    document.body.innerHTML = '<input id="search-input">';
    const el = document.createElement('button');
    el.dataset.clientName = 'Voorbeeld BV';
    ACTIONS['open-client-tasks'](ctx(el));
    expect(modalMocks.hideModal).toHaveBeenCalledWith('client-detail-modal');
    expect(navMocks.switchMode).toHaveBeenCalledWith('dossiers');
    const search = document.getElementById('search-input') as HTMLInputElement;
    expect(search.value).toBe('Voorbeeld BV');
  });

  it('open-client-tasks herlaadt de views zonder zoeknaam', () => {
    document.body.innerHTML = '<input id="search-input">';
    ACTIONS['open-client-tasks'](ctx(document.createElement('button')));
    expect(modalMocks.hideModal).toHaveBeenCalledWith('client-detail-modal');
    expect(navMocks.switchMode).toHaveBeenCalledWith('dossiers');
    expect(navMocks.refreshViews).toHaveBeenCalled();
  });

  it('sync-simplicate waarschuwt voor gedeactiveerde klanten met open taken', async () => {
    document.body.innerHTML = `
      <button id="settings-sync-btn"></button>
      <div id="settings-sync-status"></div>
    `;
    apiMocks.apiRequest.mockResolvedValue({
      ok: true,
      data: {
        records_fetched: 10,
        records_created: 2,
        records_updated: 3,
        records_deactivated: 1,
        inactive_clients_with_open_tasks: [
          {
            id: 648,
            name: 'Oud BV',
            open_tasks: [{ id: 11, title: 'Aangifte IB 2025', status: 'open', deadline: '2026-05-01' }],
          },
        ],
      },
    });
    ACTIONS['sync-simplicate'](ctx(document.createElement('button')));
    await vi.waitFor(() =>
      expect(renderMocks.showNotice).toHaveBeenCalledWith(
        expect.stringContaining('Oud BV'),
        'warning',
      ),
    );
    expect(renderMocks.showNotice).toHaveBeenCalledWith(
      expect.stringContaining('Sync voltooid'),
      'success',
    );
    const status = document.getElementById('settings-sync-status') as HTMLElement;
    expect(status.textContent).toContain('Oud BV');
    expect(status.textContent).toContain('Aangifte IB 2025');
  });

  it('copy-ai-prompt kopieert de prompt van de gekozen kaart', () => {
    const btn = document.createElement('button');
    btn.dataset.promptId = 'fiscaal-assistent';
    ACTIONS['copy-ai-prompt'](ctx(btn));
    expect(aiMocks.copyAIPrompt).toHaveBeenCalledWith(btn);
  });
});

describe('actions: alle handlers draaien foutloos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML =
      '<div class="view" id="view-planning-year"></div>';
    apiMocks.callCustomer.mockResolvedValue({ status: 'ok' });
    window.openClientModal = vi.fn();
    window.saveClient = vi.fn().mockResolvedValue(undefined);
    window.viewClient = vi.fn().mockResolvedValue(undefined);
    window.openBtwSeries = vi.fn();
    window.saveBtwSeries = vi.fn().mockResolvedValue(undefined);
    window.openPlanningModal = vi.fn();
    window.savePlanningItem = vi.fn().mockResolvedValue(undefined);
    window.editPlanningItem = vi.fn();
    window.deletePlanningItem = vi.fn().mockResolvedValue(undefined);
  });

  it('elke geregistreerde actie accepteert een klik-context', async () => {
    apiMocks.apiRequest.mockResolvedValue({
      ok: true,
      data: {
        records_fetched: 1,
        records_created: 1,
        records_updated: 1,
        records_deactivated: 0,
      },
    });
    const el = document.createElement('button');
    el.dataset.id = '5';
    el.dataset.tab = 'planning';
    el.dataset.mode = 'planning';
    el.dataset.userId = '2';
    el.dataset.userName = 'Anna';
    el.dataset.phone = '0612345678';
    el.dataset.client = '42';
    el.dataset.pinned = '1';
    el.dataset.modalId = 'task-modal';

    for (const [, handler] of Object.entries(ACTIONS)) {
      const result = handler(ctx(el));
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        await result;
      }
    }

    await vi.waitFor(() => expect(renderMocks.showNotice).toHaveBeenCalled());
    expect(navMocks.switchMode).toHaveBeenCalledWith('planning');
    expect(modalMocks.openModal).toHaveBeenCalled();
    expect(modalMocks.closeAboutModal).toHaveBeenCalled();
    expect(authMocks.logout).toHaveBeenCalled();
    expect(exportMocks.exportPlanning).toHaveBeenCalled();
  });

  it('acties met id-velden doen niets bij ontbrekend id', () => {
    const bare = document.createElement('button');

    ACTIONS['edit-task'](ctx(bare));
    ACTIONS['delete-task'](ctx(bare));
    ACTIONS['edit-client'](ctx(bare));
    ACTIONS['view-client'](ctx(bare));
    ACTIONS['edit-planning'](ctx(bare));
    ACTIONS['delete-planning'](ctx(bare));
    ACTIONS['edit-credential'](ctx(bare));
    ACTIONS['delete-credential'](ctx(bare));
    ACTIONS['download-template'](ctx(bare));
    ACTIONS['preview-template'](ctx(bare));
    ACTIONS['toggle-template-pin'](ctx(bare));
    ACTIONS['delete-template'](ctx(bare));
    ACTIONS['edit-template'](ctx(bare));

    expect(modalMocks.editTask).not.toHaveBeenCalled();
    expect(modalMocks.deleteTask).not.toHaveBeenCalled();
    expect(window.openClientModal).not.toHaveBeenCalled();
    expect(window.viewClient).not.toHaveBeenCalled();
    expect(window.editPlanningItem).not.toHaveBeenCalled();
    expect(window.deletePlanningItem).not.toHaveBeenCalled();
    expect(credsMocks.openCredentialModal).not.toHaveBeenCalled();
    expect(credsMocks.deleteCredential).not.toHaveBeenCalled();
    expect(tplMocks.downloadTemplate).not.toHaveBeenCalled();
    expect(tplMocks.previewTemplate).not.toHaveBeenCalled();
    expect(tplMocks.toggleTemplatePin).not.toHaveBeenCalled();
    expect(tplMocks.deleteTemplate).not.toHaveBeenCalled();
    expect(tplMocks.openEditModal).not.toHaveBeenCalled();
  });
});

describe('actions: closeModalById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('sluit een schone modal direct', () => {
    modalMocks.isModalDirty.mockReturnValue(false);
    closeModalById('client-modal');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('client-modal');
    expect(confirmMocks.askConfirm).not.toHaveBeenCalled();
  });

  it('sluit de task-modal via closeModal', () => {
    modalMocks.isModalDirty.mockReturnValue(false);
    closeModalById('task-modal');
    expect(modalMocks.closeModal).toHaveBeenCalled();
  });

  it('vraagt bevestiging bij een vervuilde modal', async () => {
    let resolveAsk: (ok: boolean) => void = () => {};
    modalMocks.isModalDirty.mockReturnValue(true);
    confirmMocks.askConfirm.mockImplementation(
      () =>
        new Promise((r) => {
          resolveAsk = r;
        }),
    );

    closeModalById('planning-modal');
    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(modalMocks.hideModal).not.toHaveBeenCalled();

    resolveAsk(true);
    await Promise.resolve();
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith('planning-modal');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('planning-modal');
  });

  it('vraagt bevestiging bij een vervuldde template-edit-modal', async () => {
    let resolveAsk: (ok: boolean) => void = () => {};
    modalMocks.isModalDirty.mockReturnValue(true);
    confirmMocks.askConfirm.mockImplementation(
      () =>
        new Promise((r) => {
          resolveAsk = r;
        }),
    );

    closeModalById('template-edit-modal');
    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(modalMocks.hideModal).not.toHaveBeenCalled();

    resolveAsk(true);
    await Promise.resolve();
    expect(modalMocks.clearModalGuard).toHaveBeenCalledWith('template-edit-modal');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('template-edit-modal');
  });

  it('doet niets bij een onbekende modal-id', () => {
    closeModalById('bestaand-niet');
    expect(modalMocks.hideModal).not.toHaveBeenCalled();
    expect(confirmMocks.askConfirm).not.toHaveBeenCalled();
  });

  it('kent elke modal uit index.html in de closeMap', () => {
    // Regressie: een modal die niet in de closeMap staat sluit stilletjes niet, waardoor
    // het kruisje en Annuleren niets doen zonder foutmelding. Sommige modals sluiten via
    // een eigen functie, dus we tellen elke slotactie. `login-modal` is het
    // inlogvenster en wordt terecht niet afgesloten.
    modalMocks.isModalDirty.mockReturnValue(false);
    const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');
    const ids = [...new Set([...html.matchAll(/id="([a-z-]*modal)"/g)].map((m) => m[1]))]
      .filter((id) => id !== 'login-modal');
    expect(ids.length).toBeGreaterThan(0);

    const closesSomething = (): boolean =>
      modalMocks.hideModal.mock.calls.length > 0 ||
      modalMocks.closeModal.mock.calls.length > 0 ||
      modalMocks.closeUsersModal.mock.calls.length > 0 ||
      modalMocks.closeAboutModal.mock.calls.length > 0 ||
      auditMocks.closeAuditModal.mock.calls.length > 0 ||
      healthMocks.closeHealthModal.mock.calls.length > 0 ||
      confirmMocks.resolveConfirm.mock.calls.length > 0 ||
      planningMocks.resolveSimilar.mock.calls.length > 0 ||
      shortcutsMocks.closeKeyboardHelp.mock.calls.length > 0;

    const unknown = ids.filter((id) => {
      vi.clearAllMocks();
      modalMocks.isModalDirty.mockReturnValue(false);
      closeModalById(id);
      return !closesSomething();
    });
    expect(unknown).toEqual([]);
  });
});
