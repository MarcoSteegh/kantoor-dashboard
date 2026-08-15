import { API_BASE, PLANNING_STATUS_CFG, configReady } from './config.ts';
import { store, setPlanningClients, User } from './store.ts';
import type { RawTask } from './store.ts';
import { escapeText } from './utils.ts';
import { hydrateTask } from './hydrate.ts';
import { fillUserSelects, fillDossierTypeSelects, fillStatusSelects, fillPrioritySelects, rebuildReassignSelect } from './selects.ts';
import { hideModal, showModal, closeModal, closeUsersModal, closeAboutModal, openModal, editTask, saveTask, deleteTask as deleteTaskFunc, openUsersModal, openAboutModal, trapFocus, isModalDirty, clearModalGuard } from './modal.ts';
import { closeAuditModal, openAuditModal, clearAuditLog, loadAudit } from './audit.ts';
import { showHealthButton, openHealthModal, closeHealthModal, loadHealth } from './health.ts';
import { resolveConfirm, askConfirm } from './confirm.ts';
import { addUserFromModule, removeUserFromModule, editUserFromModule, populateEditUserSelect, populateEditUserFields } from './users-admin.ts';
import { showNotice, renderKanban, renderCalendar, renderSummary } from './render.ts';
import { buildPlanningTabs, refreshPlanningViews, planningCard, initPlanning, renderPlanningYearGrid, resolveSimilar } from './planning.ts';
import { login, logout, checkAuth, setOnLogin, submitMfa, cancelMfa, isMfaStepVisible } from './auth.ts';
import { loadMfaSettings, startMfaEnrollment, activateMfa, cancelMfaEnrollment, showMfaDisableForm, confirmMfaDisable } from './mfa.ts';
import { callCustomer, apiRequest } from './api.ts';
import './components/task-modal.ts';
import './components/kanban-board.ts';
import './components/calendar-list.ts';
import './components/summary-panel.ts';
import { renderDashboard } from './dashboard.ts';
import { loadCredentials, renderCredentialsList, openCredentialModal, saveCredential, deleteCredential, togglePassword, copyToClipboard, openImportModal, handleDocumentUpload, importSelectedEntries } from './credentials.ts';
import { initMappenstructuur, handleFolderPick, handleFolderGenerate, handleFolderZip } from './mappenstructuur.ts';
import { initTemplates, openUploadModal, saveTemplate, downloadTemplate, deleteTemplate, loadTemplates, previewTemplate, toggleTemplatePin, updateUploadTypeHint } from './templates.ts';
import { exportPlanning, exportPlanningICS, exportClients } from './export.ts';
import { checkDeadlines } from './notifications.ts';
import { saveTabFilters, applyTabFilters } from './tab-filters.ts';
import { parseHash, buildHash, isValidMode, shouldApplyHash } from './routing.ts';
import { resetSSE, stopSSE } from './sse.ts';
import { trackUsage } from './usage.ts';
import { initKeyboardHelp, openKeyboardHelp, closeKeyboardHelp } from './shortcuts.ts';

declare global {
  interface Window {
    openModal: typeof openModal;
    closeModal: typeof closeModal;
    editTask: typeof editTask;
    deleteTask: typeof deleteTaskFunc;
    saveTask: typeof saveTask;
    switchTab: (tabName: string, el: HTMLElement | null) => void;
    openUsersModal: typeof openUsersModal;
    closeUsersModal: typeof closeUsersModal;
    openAboutModal: typeof openAboutModal;
    closeAboutModal: typeof closeAboutModal;
    openAuditModal: typeof openAuditModal;
    closeAuditModal: typeof closeAuditModal;
    clearAuditLog: typeof clearAuditLog;
    openHealthModal: typeof openHealthModal;
    closeHealthModal: typeof closeHealthModal;
    loadHealth: typeof loadHealth;
    addUserFromModule: typeof addUserFromModule;
    removeUserFromModule: typeof removeUserFromModule;
    showNotice: typeof showNotice;
    resolveConfirm: typeof resolveConfirm;
  }
}

export function refreshViews(): void {
  if (store.currentMode === 'dashboard') {
    renderDashboard();
  } else if (store.currentMode === 'credentials') {
    renderCredentialsList();
  } else if (store.currentMode === 'dossiers') {
    renderKanban();
    renderCalendar();
    renderSummary();
  } else {
    refreshPlanningViews();
  }
}

// Centrale afhandeling: elke modal op dezelfde manier sluiten (×-knop, Escape, klik buiten de modal).
// Form-modals met onopgeslagen wijzigingen vragen eerst om bevestiging.
function closeModalById(modalId: string): void {
  const closeMap: Record<string, () => void> = {
    'task-modal': closeModal,
    'users-modal': closeUsersModal,
    'about-modal': closeAboutModal,
    'audit-modal': closeAuditModal,
    'health-modal': closeHealthModal,
    'confirm-modal': () => resolveConfirm(false),
    'similar-clients-modal': () => resolveSimilar(false),
    'client-modal': () => hideModal('client-modal'),
    'client-detail-modal': () => hideModal('client-detail-modal'),
    'planning-modal': () => hideModal('planning-modal'),
    'planning-batch-modal': () => hideModal('planning-batch-modal'),
    'credential-modal': () => hideModal('credential-modal'),
    'import-modal': () => hideModal('import-modal'),
    'type-detail-modal': () => hideModal('type-detail-modal'),
    'settings-modal': () => hideModal('settings-modal'),
    'template-upload-modal': () => hideModal('template-upload-modal'),
    'template-preview-modal': () => hideModal('template-preview-modal'),
    'help-modal': closeKeyboardHelp,
  };
  const close = closeMap[modalId];
  if (!close) return;
  if (isModalDirty(modalId)) {
    void askConfirm('Er zijn niet-opgeslagen wijzigingen. Toch sluiten?', { title: 'Niet opgeslagen wijzigingen', okText: 'Toch sluiten' }).then(ok => {
      if (ok) {
        clearModalGuard(modalId);
        close();
      }
    });
    return;
  }
  close();
}

// Wanneer switchMode() direct een sub-tab activeert, wordt alleen de module
// gelogd (niet ook de automatisch geopende eerste sub-tab).
let suppressNextTab = false;

function switchTab(tabName: string, el: HTMLElement | null): void {
  if (suppressNextTab) {
    suppressNextTab = false;
  } else {
    trackUsage(store.currentMode, tabName);
  }
  const prevTab = store.currentViewId;
  store.currentViewId = tabName;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('active');
  document.querySelectorAll('.view').forEach(v => { (v as HTMLElement).style.display = 'none'; });
  const view = document.getElementById(`view-${tabName}`);
  if (view) view.style.display = 'flex';
  if (store.currentMode === 'dossiers' && prevTab !== tabName) {
    saveTabFilters(prevTab);
    applyTabFilters(tabName);
  }
  updateHash();
  refreshViews();
}

function updateHash(): void {
  const h = buildHash(store.currentMode, store.currentViewId);
  if (location.hash !== h) location.hash = h;
}

function restoreFromHash(): void {
  const { mode, tab } = parseHash(location.hash);
  if (isValidMode(mode)) switchMode(mode);
  if (tab && tab !== 'planning-year') {
    const el = document.querySelector<HTMLElement>(`.tab[data-tab="${tab}"]`);
    if (el) switchTab(tab, el);
  }
}

function switchMode(mode: string): void {
  store.currentMode = mode;
  trackUsage(mode);
  document.body.classList.toggle('mode-planning', mode === 'planning');
  document.body.classList.toggle('mode-dashboard', mode === 'dashboard');
  document.body.classList.toggle('mode-credentials', mode === 'credentials');
  document.body.classList.toggle('mode-mappenstructuur', mode === 'mappenstructuur');
  document.body.classList.toggle('mode-templates', mode === 'templates');
  document.querySelectorAll('.main-tab').forEach(t => t.classList.remove('active'));
  const mainTab = document.querySelector(`.main-tab[data-mode="${mode}"]`);
  if (mainTab) mainTab.classList.add('active');

  // Hide all views first
  document.querySelectorAll('.view').forEach(v => { (v as HTMLElement).style.display = 'none'; });
  const tabs = document.getElementById('tabs-dossiers');
  const planningTabs = document.getElementById('tabs-planning');
  if (tabs) tabs.style.display = 'none';
  if (planningTabs) planningTabs.style.display = 'none';

  if (mode === 'dashboard') {
    const dashboardView = document.getElementById('view-dashboard');
    if (dashboardView) dashboardView.style.display = 'flex';
    renderDashboard();
  } else if (mode === 'credentials') {
    const credView = document.getElementById('view-credentials');
    if (credView) credView.style.display = 'flex';
    void loadCredentials();
  } else if (mode === 'mappenstructuur') {
    const folderView = document.getElementById('view-mappenstructuur');
    if (folderView) folderView.style.display = 'flex';
    initMappenstructuur();
  } else if (mode === 'templates') {
    const tplView = document.getElementById('view-templates');
    if (tplView) tplView.style.display = 'flex';
    initTemplates();
  } else if (mode === 'dossiers') {
    if (tabs) tabs.style.display = '';
    const firstTab = document.querySelector<HTMLElement>('#tabs-dossiers .tab');
    suppressNextTab = true;
    if (firstTab && firstTab.dataset.tab) switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('kanban', null);
  } else {
    if (planningTabs) planningTabs.style.display = '';
    const firstTab = document.querySelector<HTMLElement>('#tabs-planning .tab[data-tab]');
    suppressNextTab = true;
    if (firstTab && firstTab.dataset.tab) switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('planning', null);
  }
  updateHash();
}

export async function refreshAll(): Promise<void> {
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), 15000);
  const usersP = fetch(`${API_BASE}/api/users.php`, { signal: ac.signal }).then(r => r.json());
  const tasksP = fetch(`${API_BASE}/api/tasks.php`, { signal: ac.signal }).then(r => r.json());
  const clientsP = fetch(`${API_BASE}/api/clients.php`, { signal: ac.signal }).then(r => r.json());
  const planningP = fetch(`${API_BASE}/api/planning.php?action=list&year=${store.planningYear}`, { signal: ac.signal }).then(r => r.json());

  const [uResult, tResult] = await Promise.allSettled([usersP, tasksP]);
  if (uResult.status === 'fulfilled') {
    const rawUsers = (uResult.value && uResult.value.data) || [];
    store.users = rawUsers.map((u: Record<string, unknown>) => ({ id: Number(u.id), name: u.name as string } as User));
    fillUserSelects();
  }
  const rawTasks: RawTask[] = (tResult.status === 'fulfilled' && tResult.value && tResult.value.data) || [];
  store.tasks = rawTasks.map(rawTask => hydrateTask(rawTask, store.users));
  buildPlanningTabs();
  refreshViews();
  document.getElementById('loading')?.classList.add('hidden');

  const [cResult, pResult] = await Promise.allSettled([clientsP, planningP]);
  if (cResult.status === 'fulfilled') {
    setPlanningClients((cResult.value && cResult.value.data) || []);
  }
  if (pResult.status === 'fulfilled') {
    const raw = ((pResult.value && pResult.value.data) || []).map(planningCard);
    store.planningItems = raw.filter((item: { id: number }, i: number, arr: { id: number }[]) => arr.findIndex(x => x.id === item.id) === i);
  }
  buildPlanningTabs();
  refreshViews();

  clearTimeout(tid);
  if (uResult.status === 'rejected') {
    showNotice('Fout bij ophalen gebruikers: ' + ((uResult.reason as Error)?.message || String(uResult.reason)), 'error');
  }
  if (tResult.status === 'rejected') {
    showNotice('Fout bij ophalen dossiers: ' + ((tResult.reason as Error)?.message || String(tResult.reason)), 'error');
  }
  if (cResult.status === 'rejected') {
    showNotice('Fout bij ophalen klanten: ' + ((cResult.reason as Error)?.message || String(cResult.reason)), 'error');
  }
  if (pResult.status === 'rejected') {
    showNotice('Fout bij ophalen planning: ' + ((pResult.reason as Error)?.message || String(pResult.reason)), 'error');
  }
  document.getElementById('loading')?.classList.add('hidden');
}

window.openModal = openModal;
window.closeModal = closeModal;
window.editTask = editTask;
window.deleteTask = deleteTaskFunc;
window.saveTask = saveTask;
window.switchTab = switchTab;
window.openUsersModal = openUsersModal;
window.closeUsersModal = closeUsersModal;
window.openAboutModal = openAboutModal;
window.closeAboutModal = closeAboutModal;
window.openAuditModal = openAuditModal;
window.closeAuditModal = closeAuditModal;
window.clearAuditLog = clearAuditLog;
window.openHealthModal = openHealthModal;
window.closeHealthModal = closeHealthModal;
window.loadHealth = loadHealth;
window.addUserFromModule = addUserFromModule;
window.removeUserFromModule = removeUserFromModule;
window.showNotice = showNotice;
window.resolveConfirm = resolveConfirm;

(function initDarkMode(): void {
  const stored = localStorage.getItem('dark-mode');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (stored === 'true' || (!stored && prefersDark)) {
    document.documentElement.classList.add('dark-mode');
    document.documentElement.classList.remove('light-mode');
  } else if (stored === 'false') {
    document.documentElement.classList.add('light-mode');
  }
  const btn = document.getElementById('dark-toggle');
  if (btn) {
    const updateBtn = () => {
      btn.textContent = document.documentElement.classList.contains('dark-mode') ? 'Licht' : 'Donker';
    };
    updateBtn();
    btn.addEventListener('click', () => {
      const html = document.documentElement;
      html.classList.toggle('dark-mode');
      const isDark = html.classList.contains('dark-mode');
      html.classList.toggle('light-mode', !isDark);
      localStorage.setItem('dark-mode', String(isDark));
      updateBtn();
    });
  }
})();

function togglePlanningBatchHelp(): void {
  const panel = document.getElementById('planning-batch-help');
  const btn = document.querySelector<HTMLButtonElement>('.batch-help-toggle[data-on="toggle-planning-batch-help"]');
  if (!panel) return;
  const open = panel.style.display !== 'block';
  panel.style.display = open ? 'block' : 'none';
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

setOnLogin(async () => {
  await refreshAll();
  checkDeadlines();
  resetSSE();
  showHealthButton();
  trackUsage(store.currentMode, store.currentViewId);
});

(function init(): void {
  void configReady.then(() => {
    fillDossierTypeSelects();
    fillStatusSelects();
    fillPrioritySelects();
    initPlanning();
    initKeyboardHelp();
    switchMode(store.currentMode);
    restoreFromHash();
    window.addEventListener('hashchange', () => {
      const { mode, tab } = parseHash(location.hash);
      if (!shouldApplyHash(mode, tab, store.currentMode, store.currentViewId)) return;
      switchMode(mode);
      if (tab && tab !== 'planning-year') {
        const el = document.querySelector<HTMLElement>(`.tab[data-tab="${tab}"]`);
        if (el) switchTab(tab, el);
      }
    });

    function debounce<T extends (...args: unknown[]) => void>(fn: T, ms: number): (...args: Parameters<T>) => void {
      let timer: ReturnType<typeof setTimeout>;
      return (...args: Parameters<T>) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
    }

    ['filter-user', 'filter-status', 'filter-type', 'filter-priority', 'search-input'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const handler = id === 'search-input' ? debounce(refreshViews, 200) : refreshViews;
      el.addEventListener(id === 'search-input' ? 'input' : 'change', handler);
    });

    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!store.currentUser) {
          const loginModal = document.getElementById('login-modal');
          if (loginModal && loginModal.style.display === 'flex') return;
        }
        const modalsToClose = ['task-modal', 'users-modal', 'about-modal', 'audit-modal', 'health-modal', 'confirm-modal', 'client-modal', 'client-detail-modal', 'planning-modal', 'planning-batch-modal', 'credential-modal', 'import-modal', 'type-detail-modal', 'settings-modal', 'similar-clients-modal', 'template-upload-modal', 'template-preview-modal', 'help-modal'];
        for (const id of modalsToClose) {
          const m = document.getElementById(id);
          if (m && m.style.display === 'flex') { closeModalById(id); break; }
        }
      }
      if (e.key === 'Tab') trapFocus(e);
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyN') { e.preventDefault(); openModal(); }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); document.getElementById('search-input')?.focus(); }
      if (e.key === 'Enter') {
        const loginModal = document.getElementById('login-modal');
        if (loginModal && loginModal.style.display === 'flex') {
          if (isMfaStepVisible()) { e.preventDefault(); void submitMfa(); }
          else void login();
          return;
        }
        const active = document.activeElement;
        if (active && (active as HTMLElement).tagName === 'TEXTAREA') return;
        const focusedModal = (active as HTMLElement)?.closest('.modal');
        if (focusedModal) {
          const primaryBtn = focusedModal.querySelector<HTMLElement>('.actions button:not(.cancel):not(.danger-button)');
          if (primaryBtn) { e.preventDefault(); primaryBtn.click(); }
        }
      }
    });

    document.getElementById('remove-user-select')?.addEventListener('change', rebuildReassignSelect);
    document.getElementById('edit-user-select')?.addEventListener('change', () => populateEditUserFields());

    document.querySelectorAll('.modal').forEach(modal => {
      modal.addEventListener('click', (e: Event) => {
        if (e.target === modal) {
          closeModalById(modal.id);
        }
      });
    });

    const dateInput = document.getElementById('task-deadline') as HTMLInputElement | null;
    if (dateInput) {
      dateInput.addEventListener('change', () => {
        const val = dateInput.value;
        if (val) {
          const [y, m, d] = val.split('-');
          dateInput.setAttribute('aria-label', `Gekozen datum: ${d}-${m}-${y}`);
        }
      });
    }

    document.body.addEventListener('click', (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const el = target.closest('[data-on]') as HTMLElement | null;
      if (!el) return;
      const action = el.dataset.on;
      if (!action) return;
      switch (action) {
        case 'about': openAboutModal(); break;
        case 'audit': openAuditModal(); break;
        case 'open-health': openHealthModal(); break;
        case 'open-help': openKeyboardHelp(); break;
        case 'refresh-health': void loadHealth(); break;
        case 'close-health-modal': closeHealthModal(); break;
        case 'logout': stopSSE(); logout(); break;
        case 'new-dossier': openModal(); break;
        case 'users': openUsersModal(); break;
        case 'toggle-filters': {
          const fields = document.querySelector('.filter-bar-fields');
          if (fields) fields.classList.toggle('open');
          break;
        }
        case 'clear-filters': {
          const searchInput = document.getElementById('search-input') as HTMLInputElement | null;
          if (searchInput) searchInput.value = '';
          document.querySelectorAll('.filter-bar select').forEach(sel => {
            (sel as HTMLSelectElement).value = '';
          });
          refreshViews();
          break;
        }
        case 'call-customer': {
          e.preventDefault();
          const phone = el.dataset.phone || '';
          const clientId = el.dataset.client ? Number(el.dataset.client) : undefined;
          if (phone) {
            callCustomer(phone, clientId).then(result => {
              if (result.status) showNotice('Gestart: ' + phone, 'success');
            }).catch(err => showNotice('Fout: ' + (err.message || 'Kon niet bellen'), 'error'));
          }
          break;
        }
        case 'main-tab': switchMode(el.dataset.mode || ''); break;
        case 'tab': switchTab(el.dataset.tab || '', el); break;
        case 'planning-user-tab': {
          store.currentMode = 'planning';
          trackUsage('planning', 'planning-year');
          document.body.classList.add('mode-planning');
          document.querySelectorAll('.main-tab').forEach(t => t.classList.remove('active'));
          const mt = document.querySelector('.main-tab[data-mode="planning"]');
          if (mt) mt.classList.add('active');
          store.currentViewId = 'planning-year';
          const uid = Number(el.dataset.userId);
          const uname = el.dataset.userName || '';
          document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
          el.classList.add('active');
          document.querySelectorAll('.view').forEach(v => { (v as HTMLElement).style.display = 'none'; });
          const v = document.getElementById('view-planning-year');
          if (v) {
            v.style.display = 'flex';
            v.dataset.userId = String(uid);
            v.dataset.userName = uname;
          }
          renderPlanningYearGrid(uid, uname);
        } break;
        case 'dashboard-tasks': {
          switchMode('dossiers');
          const t = document.querySelector<HTMLElement>('#tabs-dossiers .tab[data-tab="kanban"]');
          if (t) switchTab('kanban', t);
          break;
        }
        case 'dashboard-clients': {
          switchMode('planning');
          const t = document.querySelector<HTMLElement>('#tabs-planning .tab[data-tab="clients"]');
          if (t) switchTab('clients', t);
          break;
        }
        case 'dashboard-planning': {
          switchMode('planning');
          const t = document.querySelector<HTMLElement>('#tabs-planning .tab[data-tab="planning"]');
          if (t) switchTab('planning', t);
          break;
        }
        case 'close-task-modal': closeModalById('task-modal'); break;
        case 'save-task': void saveTask(); break;
        case 'close-users-modal': closeModalById('users-modal'); break;
        case 'add-user': void addUserFromModule(); break;
        case 'edit-user': void editUserFromModule(); break;
        case 'edit-user-select': populateEditUserFields(); break;
        case 'remove-user': void removeUserFromModule(false); break;
        case 'reassign-user': void removeUserFromModule(true); break;
        case 'close-about-modal': closeAboutModal(); break;
        case 'login': e.preventDefault(); void login(); break;
        case 'login-mfa': e.preventDefault(); void submitMfa(); break;
        case 'login-mfa-cancel': e.preventDefault(); cancelMfa(); break;
        case 'edit-task': { const id = Number(el.dataset.id); if (id) editTask(id); } break;
        case 'delete-task': { const id = Number(el.dataset.id); if (id) void deleteTaskFunc(id); } break;
        case 'audit-prev': void loadAudit(store.currentAuditPage - 1); break;
        case 'audit-next': void loadAudit(store.currentAuditPage + 1); break;
        case 'clear-audit': void clearAuditLog(); break;
        case 'close-audit-modal': closeAuditModal(); break;
        case 'confirm-false': resolveConfirm(false); break;
        case 'confirm-true': resolveConfirm(true); break;
        case 'similar-clients-cancel': resolveSimilar(false); break;
        case 'similar-clients-force': resolveSimilar(true); break;
        case 'add-client': window.openClientModal(); break;
        case 'edit-client': { const id = Number(el.dataset.id); if (id) window.openClientModal(id); } break;
        case 'view-client': { const id = Number(el.dataset.id); if (id) window.viewClient(id); } break;
        case 'close-client-modal': closeModalById('client-modal'); break;
        case 'save-client': void window.saveClient(); break;
        case 'export-planning': exportPlanning(); break;
        case 'export-planning-ics': exportPlanningICS(); break;
        case 'export-clients': exportClients(); break;
        case 'sync-simplicate': void syncSimplicate(); break;
        case 'close-client-detail': hideModal('client-detail-modal'); break;
        case 'open-settings': {
          showModal('settings-modal');
          if (store.currentUser?.role === 'beheerder') void loadMfaSettings();
          break;
        }
        case 'close-settings': closeModalById('settings-modal'); break;
        case 'mfa-enable': void startMfaEnrollment(); break;
        case 'mfa-activate': void activateMfa(); break;
        case 'mfa-cancel-enroll': cancelMfaEnrollment(); break;
        case 'mfa-disable': showMfaDisableForm(); break;
        case 'mfa-confirm-disable': void confirmMfaDisable(); break;
        case 'mfa-cancel-disable': {
          const form = document.getElementById('mfa-disable-form') as HTMLElement | null;
          if (form) form.style.display = 'none';
          break;
        }
        case 'add-planning': {
          const clientId = Number(el.dataset.client) || 0;
          window.openPlanningModal();
          if (clientId) {
            const pc = document.getElementById('planning-client') as HTMLSelectElement | null;
            if (pc) pc.value = String(clientId);
          }
        } break;
        case 'edit-planning': { const id = Number(el.dataset.id); if (id) window.editPlanningItem(id); } break;
        case 'delete-planning': { const id = Number(el.dataset.id); if (id) void window.deletePlanningItem(id); } break;
        case 'close-planning-modal': closeModalById('planning-modal'); break;
        case 'save-planning': void window.savePlanningItem(); break;
        case 'open-planning-batch': window.openPlanningBatch(); break;
        case 'save-planning-batch': void window.savePlanningBatch(); break;
        case 'close-planning-batch': closeModalById('planning-batch-modal'); break;
        case 'toggle-planning-batch-help': togglePlanningBatchHelp(); break;
        case 'close-type-detail': closeModalById('type-detail-modal'); break;
        case 'add-credential': void openCredentialModal(); break;
        case 'edit-credential': { const id = Number(el.dataset.id); if (id) void openCredentialModal(id); } break;
        case 'delete-credential': { const id = Number(el.dataset.id); if (id) void deleteCredential(id); } break;
        case 'close-credential-modal': closeModalById('credential-modal'); break;
        case 'save-credential': void saveCredential(); break;
        case 'import-document': openImportModal(); break;
        case 'trigger-import-upload': document.getElementById('import-file-input')?.click(); break;
        case 'import-selected': void importSelectedEntries(); break;
        case 'folder-pick': handleFolderPick(); break;
        case 'folder-zip': handleFolderZip(); break;
        case 'folder-generate': void handleFolderGenerate(); break;
        case 'close-import-modal': closeModalById('import-modal'); break;
        case 'add-template': openUploadModal(); break;
        case 'save-template': void saveTemplate(); break;
        case 'close-template-upload': closeModalById('template-upload-modal'); break;
        case 'modal-close': { const id = el.dataset.modalId || ''; if (id) closeModalById(id); break; }
        case 'download-template': { const id = Number(el.dataset.id); if (id) void downloadTemplate(id); } break;
        case 'preview-template': { const id = Number(el.dataset.id); if (id) previewTemplate(id); } break;
        case 'toggle-template-pin': { const id = Number(el.dataset.id); if (id) void toggleTemplatePin(id, el.dataset.pinned !== '1'); } break;
        case 'close-template-preview': closeModalById('template-preview-modal'); break;
        case 'delete-template': { const id = Number(el.dataset.id); if (id) void deleteTemplate(id); } break;
      }
    });

    document.getElementById('credentials-list')?.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement;
      const copyBtn = target.closest('.cred-copy-btn') as HTMLElement | null;
      if (copyBtn && copyBtn.dataset.copy) {
        copyToClipboard(copyBtn.dataset.copy, 'Gebruikersnaam');
        return;
      }
      const copyPassBtn = target.closest('.cred-copy-pass-btn') as HTMLElement | null;
      if (copyPassBtn && copyPassBtn.dataset.id) {
        void togglePassword(Number(copyPassBtn.dataset.id)).then(() => {
          const passEl = document.getElementById(`cred-pass-${copyPassBtn.dataset!.id}`);
          if (passEl && passEl.textContent !== '••••••••') {
            copyToClipboard(passEl.textContent || '', 'Wachtwoord');
          }
        });
        return;
      }
      const toggleBtn = target.closest('.cred-toggle-btn') as HTMLElement | null;
      if (toggleBtn && toggleBtn.dataset.id) {
        void togglePassword(Number(toggleBtn.dataset.id));
      }
    });

    document.getElementById('credentials-search')?.addEventListener('input', debounce(() => void loadCredentials(), 200));
    document.getElementById('credentials-category-filter')?.addEventListener('change', () => void loadCredentials());
    document.getElementById('import-file-input')?.addEventListener('change', () => void handleDocumentUpload());

    document.getElementById('templates-search')?.addEventListener('input', debounce(() => void loadTemplates(), 200));
    document.getElementById('templates-category-filter')?.addEventListener('change', () => void loadTemplates());
    document.getElementById('templates-type-filter')?.addEventListener('change', () => void loadTemplates());
    document.getElementById('template-type')?.addEventListener('change', () => updateUploadTypeHint());

    document.getElementById('planning-overview-content')?.addEventListener('show-type-detail', ((e: CustomEvent) => {
      const { typeCode, total, byStatus, byUser } = e.detail;
      const titleEl = document.getElementById('type-detail-title');
      const bodyEl = document.getElementById('type-detail-body');
      if (!titleEl || !bodyEl) return;
      titleEl.textContent = `Detailoverzicht: ${typeCode}`;

      let html = `<div class="type-detail-section"><h3>Per status</h3><table class="audit-table"><thead><tr><th>Status</th><th>Aantal</th><th>Totaal</th><th>%</th></tr></thead><tbody>`;
      for (const [status, count] of Object.entries(byStatus) as [string, number][]) {
        const pct = total > 0 ? Math.round((count as number) / total * 100) : 0;
        const cfg = PLANNING_STATUS_CFG[status];
        const label = cfg ? cfg.label : escapeText(status);
        html += `<tr><td>${label}</td><td>${count}</td><td>${total}</td><td>${pct}%</td></tr>`;
      }
      html += `</tbody></table></div>`;

      html += `<div class="type-detail-section"><h3>Per medewerker</h3><table class="audit-table"><thead><tr><th>Medewerker</th><th>Open</th><th>Bezig</th><th>Concept</th><th>Wacht op klant</th><th>Gereed</th><th>Totaal</th></tr></thead><tbody>`;
      for (const [, u] of Object.entries(byUser) as [string, { name: string; open: number; bezig: number; concept: number; wacht: number; gereed: number }][]) {
        const t = u.open + u.bezig + u.concept + u.wacht + u.gereed;
        html += `<tr><td>${u.name}</td><td>${u.open}</td><td>${u.bezig}</td><td>${u.concept}</td><td>${u.wacht}</td><td>${u.gereed}</td><td>${t}</td></tr>`;
      }
      html += `</tbody></table></div>`;

      bodyEl.innerHTML = html;
      showModal('type-detail-modal');
    }) as EventListener);

    async function syncSimplicate(): Promise<void> {
      const btn = document.getElementById('settings-sync-btn') as HTMLButtonElement | null;
      const statusEl = document.getElementById('settings-sync-status');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Bezig met synchroniseren...';
      }
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.textContent = 'Synchronisatie gestart...';
      }

      try {
        const result = await apiRequest<{ sync_log_id?: number; records_fetched?: number; records_created?: number; records_updated?: number; records_deactivated?: number }>('POST', `${API_BASE}/api/sync.php`, null, 0, 300_000);
        if (result.ok && result.data) {
          const d = result.data;
          const msg = `Sync voltooid: ${d.records_fetched || 0} opgehaald, ${d.records_created || 0} aangemaakt, ${d.records_updated || 0} bijgewerkt, ${d.records_deactivated || 0} gedeactiveerd.`;
          if (statusEl) statusEl.textContent = msg;
          showNotice(msg, 'success');
          await refreshAll();
        } else {
          const errorMsg = result.error || 'Onbekende fout';
          if (statusEl) statusEl.textContent = 'Fout: ' + errorMsg;
          showNotice('Synchronisatie mislukt: ' + errorMsg, 'error');
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Onbekende fout';
        if (statusEl) statusEl.textContent = 'Fout: ' + errorMsg;
        showNotice('Synchronisatie mislukt: ' + errorMsg, 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Sync Simplicate';
        }
      }
    }

    checkAuth();
  });
})();

