let users = [];
let tasks = [];
let editingId = null;
let pendingConfirmResolve = null;
let currentViewId = 'kanban';

let csrfToken = null;

async function apiRequest(method, url, body = null, retries = 2) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const opts = { method, headers: { 'Accept': 'application/json' }, signal: controller.signal };
      if (csrfToken && !['GET', 'HEAD'].includes(method)) {
        opts.headers['X-CSRF-Token'] = csrfToken;
      }
      if (body) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
      }
      const res = await fetch(url, opts);
      clearTimeout(timeout);
      const data = await res.json();
      if (!data.ok) {
        const err = new Error(data.error || 'Verzoek mislukt');
        err.status = res.status;
        throw err;
      }
      return data;
    } catch (e) {
      clearTimeout(timeout);
      if (e.name === 'AbortError') {
        throw new Error('Verzoek duurde te lang (timeout)');
      }
      if (e.status && e.status >= 400 && e.status < 500) {
        throw e;
      }
      if (attempt < retries) {
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw e;
    }
  }
}

window.addEventListener('unhandledrejection', (e) => {
  if (debugMode) console.error('Onverwerkte fout:', e.reason);
});

function refreshViews() {
  renderKanban();
  renderCalendar();
  renderSummary();
  refreshPlanningViews();
}

function switchTab(tabName, el) {
  currentViewId = tabName;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('active');
  document.querySelectorAll('.view').forEach(v => { v.style.display = 'none'; });
  document.getElementById(`view-${tabName}`).style.display = 'block';
  refreshViews();
}

async function refreshAll() {
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), 15000);
  const results = await Promise.allSettled([
    fetch(`${API_BASE}/api/users.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/tasks.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/clients.php`, { signal: ac.signal }).then(r => r.json()),
    fetch(`${API_BASE}/api/planning.php?action=list&year=${planningYear}`, { signal: ac.signal }).then(r => r.json())
  ]);
  clearTimeout(tid);
  const [uResult, tResult, cResult, pResult] = results;
  if (uResult.status === 'fulfilled') {
    const rawUsers = (uResult.value && uResult.value.data) || [];
    users = rawUsers.map(u => ({ id: Number(u.id), name: u.name }));
    fillUserSelects();
  }
  const rawTasks = (tResult.status === 'fulfilled' && tResult.value && tResult.value.data) || [];
  tasks = rawTasks.map(hydrateTask);
  if (cResult.status === 'fulfilled') {
    planningClients = (cResult.value && cResult.value.data) || [];
  }
  if (pResult.status === 'fulfilled') {
    planningItems = (pResult.value && pResult.value.data || []).map(planningCard);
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

// Expose functions to global scope for onclick handlers
window.openModal = openModal;
window.closeModal = closeModal;
window.editTask = editTask;
window.deleteTask = deleteTask;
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

// Dark mode toggle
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

  // Initialisatie — draait direct (script staat onderaan body, DOM is gereed)
(function init() {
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
      if (!currentUser && document.getElementById('login-modal').style.display === 'flex') return;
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

  // Event delegation voor data-on attributen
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
      case 'tab': switchTab(el.dataset.tab, el); break;
      case 'planning-user-tab': {
        currentViewId = 'planning-year';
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
      case 'delete-task': { const id = Number(el.dataset.id); if (id) deleteTask(id); } break;
      case 'audit-prev': loadAudit(currentAuditPage - 1); break;
      case 'audit-next': loadAudit(currentAuditPage + 1); break;
      case 'clear-audit': clearAuditLog(); break;
      case 'close-audit-modal': closeAuditModal(); break;
      case 'confirm-false': resolveConfirm(false); break;
      case 'confirm-true': resolveConfirm(true); break;
      case 'add-client': openClientModal(null); break;
      case 'edit-client': { const id = Number(el.dataset.id); if (id) openClientModal(id); } break;
      case 'view-client': { const id = Number(el.dataset.id); if (id) viewClient(id); } break;
      case 'close-client-modal': hideModal('client-modal'); break;
      case 'save-client': saveClient(); break;
      case 'close-client-detail': hideModal('client-detail-modal'); break;
      case 'add-planning': {
        const clientId = Number(el.dataset.client) || 0;
        openPlanningModal(null);
        if (clientId) document.getElementById('planning-client').value = clientId;
      } break;
      case 'edit-planning': { const id = Number(el.dataset.id); if (id) editPlanningItem(id); } break;
      case 'delete-planning': { const id = Number(el.dataset.id); if (id) deletePlanningItem(id); } break;
      case 'close-planning-modal': hideModal('planning-modal'); break;
      case 'save-planning': savePlanningItem(); break;
    }
  });
})();

checkAuth();
