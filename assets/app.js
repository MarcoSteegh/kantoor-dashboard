// @ts-nocheck
import { API_BASE, configReady } from './config.ts';
import { store } from './store.ts';
import { showNotice, hideModal, closeModal, closeUsersModal, closeAboutModal, closeAuditModal, resolveConfirm, hydrateTask, fillUserSelects, fillDossierTypeSelects, fillStatusSelects, fillPrioritySelects, renderKanban, renderCalendar, renderSummary, openModal, editTask, saveTask, deleteTask as deleteTaskFunc, openUsersModal, openAboutModal, openAuditModal, clearAuditLog, loadAudit, addUserFromModule, removeUserFromModule, trapFocus, rebuildReassignSelect } from './render.js';
import { buildPlanningTabs, refreshPlanningViews, planningCard, initPlanning, renderPlanningYearGrid } from './planning.js';
import { login, logout, checkAuth, setOnLogin } from './auth.js';
import './components/task-modal.js';
import './components/kanban-board.js';
import './components/calendar-list.js';
import './components/summary-panel.js';

export function refreshViews() {
  if (store.currentMode === 'dossiers') {
    renderKanban();
    renderCalendar();
    renderSummary();
  } else {
    refreshPlanningViews();
  }
}

function switchTab(tabName, el) {
  store.currentViewId = tabName;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('active');
  document.querySelectorAll('.view').forEach(v => { v.style.display = 'none'; });
  document.getElementById(`view-${tabName}`).style.display = 'block';
  refreshViews();
}

function switchMode(mode) {
  store.currentMode = mode;
  document.body.classList.toggle('mode-planning', mode === 'planning');
  document.querySelectorAll('.main-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.main-tab[data-mode="${mode}"]`)?.classList.add('active');
  if (mode === 'dossiers') {
    document.getElementById('tabs-dossiers').style.display = '';
    document.getElementById('tabs-planning').style.display = 'none';
    const firstTab = document.querySelector('#tabs-dossiers .tab');
    if (firstTab) switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('kanban', null);
  } else {
    document.getElementById('tabs-dossiers').style.display = 'none';
    document.getElementById('tabs-planning').style.display = '';
    const firstTab = document.querySelector('#tabs-planning .tab[data-tab]');
    if (firstTab) switchTab(firstTab.dataset.tab, firstTab);
    else switchTab('planning', null);
  }
}

export async function refreshAll() {
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), 15000);
  const results = await Promise.allSettled([
    fetch(`${API_BASE}/api/users.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/tasks.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/clients.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/planning.php?action=list&year=${store.planningYear}`, { signal: ac.signal }).then(r => r.json())
  ]);
  clearTimeout(tid);
  const [uResult, tResult, cResult, pResult] = results;
  if (uResult.status === 'fulfilled') {
    const rawUsers = (uResult.value && uResult.value.data) || [];
    store.users = rawUsers.map(u => ({ id: Number(u.id), name: u.name }));
    fillUserSelects();
  }
  const rawTasks = (tResult.status === 'fulfilled' && tResult.value && tResult.value.data) || [];
  store.tasks = rawTasks.map(hydrateTask);
  if (cResult.status === 'fulfilled') {
    store.planningClients = (cResult.value && cResult.value.data) || [];
  }
  if (pResult.status === 'fulfilled') {
    const raw = (pResult.value && pResult.value.data || []).map(planningCard);
    store.planningItems = raw.filter((item, i, arr) => arr.findIndex(x => x.id === item.id) === i);
  }
  buildPlanningTabs();
  refreshViews();
  if (uResult.status === 'rejected') {
    showNotice('Fout bij ophalen gebruikers: ' + (uResult.reason?.message || uResult.reason), 'error');
  }
  if (tResult.status === 'rejected') {
    showNotice('Fout bij ophalen dossiers: ' + (tResult.reason?.message || tResult.reason), 'error');
  }
  if (cResult.status === 'rejected') {
    showNotice('Fout bij ophalen klanten: ' + (cResult.reason?.message || cResult.reason), 'error');
  }
  if (pResult.status === 'rejected') {
    showNotice('Fout bij ophalen planning: ' + (pResult.reason?.message || pResult.reason), 'error');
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
window.addUserFromModule = addUserFromModule;
window.removeUserFromModule = removeUserFromModule;
window.showNotice = showNotice;
window.resolveConfirm = resolveConfirm;

(function initDarkMode() {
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

setOnLogin(refreshAll);

(async function init() {
  await configReady;
  fillDossierTypeSelects();
  fillStatusSelects();
  fillPrioritySelects();
  initPlanning();

  function debounce(fn, ms) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); }; }

  ['filter-user', 'filter-status', 'filter-type', 'filter-priority', 'search-input'].forEach(id => {
    const handler = id === 'search-input' ? debounce(refreshViews, 200) : refreshViews;
    document.getElementById(id).addEventListener(id === 'search-input' ? 'input' : 'change', handler);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!store.currentUser && document.getElementById('login-modal').style.display === 'flex') return;
      closeModal(); closeUsersModal(); closeAboutModal(); closeAuditModal(); resolveConfirm(false);
    }
    if (e.key === 'Tab') trapFocus(e);
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyN') { e.preventDefault(); openModal(); }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); document.getElementById('search-input')?.focus(); }
    if (e.key === 'Enter' && document.getElementById('login-modal').style.display === 'flex') { login(); }
  });

  document.getElementById('remove-user-select')?.addEventListener('change', rebuildReassignSelect);

  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (modal.id === 'task-modal') closeModal();
        else if (modal.id === 'users-modal') closeUsersModal();
        else if (modal.id === 'confirm-modal') resolveConfirm(false);
        else if (modal.id === 'about-modal') closeAboutModal();
        else if (modal.id === 'audit-modal') closeAuditModal();
      }
    });
  });

  const dateInput = document.getElementById('task-deadline');
  if (dateInput) {
    dateInput.addEventListener('change', () => {
      const val = dateInput.value;
      if (val) {
        const [y, m, d] = val.split('-');
        dateInput.setAttribute('aria-label', `Gekozen datum: ${d}-${m}-${y}`);
      }
    });
  }

  document.body.addEventListener('click', (e) => {
    const el = e.target.closest('[data-on]');
    if (!el) return;
    const action = el.dataset.on;
    switch (action) {
      case 'about': openAboutModal(); break;
      case 'audit': openAuditModal(); break;
      case 'logout': logout(); break;
      case 'new-dossier': openModal(); break;
      case 'users': openUsersModal(); break;
      case 'main-tab': switchMode(el.dataset.mode); break;
      case 'tab': switchTab(el.dataset.tab, el); break;
      case 'planning-user-tab': {
        store.currentMode = 'planning';
        document.body.classList.add('mode-planning');
        document.querySelectorAll('.main-tab').forEach(t => t.classList.remove('active'));
        document.querySelector('.main-tab[data-mode="planning"]')?.classList.add('active');
        store.currentViewId = 'planning-year';
        const uid = Number(el.dataset.userId);
        const uname = el.dataset.userName;
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        el.classList.add('active');
        document.querySelectorAll('.view').forEach(v => { v.style.display = 'none'; });
        const v = document.getElementById('view-planning-year');
        v.style.display = 'block';
        v.dataset.userId = uid;
        v.dataset.userName = uname;
        renderPlanningYearGrid(uid, uname);
      } break;
      case 'close-task-modal': closeModal(); break;
      case 'save-task': saveTask(); break;
      case 'close-users-modal': closeUsersModal(); break;
      case 'add-user': addUserFromModule(); break;
      case 'remove-user': removeUserFromModule(false); break;
      case 'reassign-user': removeUserFromModule(true); break;
      case 'close-about-modal': closeAboutModal(); break;
      case 'login': login(); break;
      case 'edit-task': { const id = Number(el.dataset.id); if (id) editTask(id); } break;
      case 'delete-task': { const id = Number(el.dataset.id); if (id) deleteTaskFunc(id); } break;
      case 'audit-prev': loadAudit(store.currentAuditPage - 1); break;
      case 'audit-next': loadAudit(store.currentAuditPage + 1); break;
      case 'clear-audit': clearAuditLog(); break;
      case 'close-audit-modal': closeAuditModal(); break;
      case 'confirm-false': resolveConfirm(false); break;
      case 'confirm-true': resolveConfirm(true); break;
      case 'add-client': window.openClientModal(null); break;
      case 'edit-client': { const id = Number(el.dataset.id); if (id) window.openClientModal(id); } break;
      case 'view-client': { const id = Number(el.dataset.id); if (id) window.viewClient(id); } break;
      case 'close-client-modal': hideModal('client-modal'); break;
      case 'save-client': window.saveClient(); break;
      case 'close-client-detail': hideModal('client-detail-modal'); break;
      case 'add-planning': {
        const clientId = Number(el.dataset.client) || 0;
        window.openPlanningModal(null);
        if (clientId) document.getElementById('planning-client').value = clientId;
      } break;
      case 'edit-planning': { const id = Number(el.dataset.id); if (id) window.editPlanningItem(id); } break;
      case 'delete-planning': { const id = Number(el.dataset.id); if (id) window.deletePlanningItem(id); } break;
      case 'close-planning-modal': hideModal('planning-modal'); break;
      case 'save-planning': window.savePlanningItem(); break;
    }
  });

  checkAuth();
})();
