// @ts-nocheck
import { API_BASE, debugMode, STATUSES, PRIORITIES, dossierTypes } from './config.ts';
import { escapeText, formatDateNL, normalizeMeta, parseTaskMeta, normalizeSearchText, parseDateOnly, getSortedUsers } from './utils.js';
import { maxLength, minLength, validate } from './validate.js';
import { store } from './store.ts';
import { apiRequest } from './api.ts';
import './components/audit-log.js';

export function showNotice(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : '');
  toast.textContent = message;
  toast.addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  const ms = type === 'error' ? 5000 : 3000;
  setTimeout(() => { if (toast.parentNode) toast.remove(); }, ms);
}

export async function apiCall(fn, context, successMessage) {
  try {
    const result = await fn();
    if (successMessage) showNotice(successMessage, 'success');
    return result;
  } catch (e) {
    showNotice(`Fout bij ${context}: ${e.message}`, 'error');
    if (debugMode) console.error(`Fout bij ${context}:`, e);
    return null;
  }
}

export function askConfirm(message, options = {}) {
  document.getElementById('confirm-title').textContent = options.title || 'Bevestigen';
  document.getElementById('confirm-text').textContent = message;
  document.getElementById('confirm-ok-button').textContent = options.okText || 'Bevestigen';
  showModal('confirm-modal');
  return new Promise(resolve => { store.pendingConfirmResolve = resolve; });
}

export function resolveConfirm(value) {
  hideModal('confirm-modal');
  if (store.pendingConfirmResolve) store.pendingConfirmResolve(value);
  store.pendingConfirmResolve = null;
}

export function hydrateTask(rawTask) {
  const meta = parseTaskMeta(rawTask.notes || '', rawTask.title || '');
  const uid = rawTask.user_id == null ? null : Number(rawTask.user_id);
  return {
    id: Number(rawTask.id),
    title: rawTask.title,
    status: rawTask.status,
    deadline: rawTask.deadline,
    userId: uid,
    notes: rawTask.notes || '',
    meta,
    user: uid != null ? (store.users.find(u => u.id === uid)?.name || 'Onbekend') : ''
  };
}

export function fillUserSelects() {
  const sortedUsers = getSortedUsers();
  const taskUserSel = document.getElementById('task-user');
  const filterUserSel = document.getElementById('filter-user');
  const removeSel = document.getElementById('remove-user-select');
  const prevTaskVal = taskUserSel?.value;
  const prevFilterVal = filterUserSel?.value;
  const prevRemoveVal = removeSel?.value;
  if (taskUserSel) {
    taskUserSel.innerHTML = '';
    sortedUsers.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = u.name;
      taskUserSel.appendChild(opt);
    });
  }
  if (filterUserSel) {
    filterUserSel.innerHTML = '<option value="">Alle medewerkers</option>';
    sortedUsers.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = u.name;
      filterUserSel.appendChild(opt);
    });
  }
  if (removeSel) {
    removeSel.innerHTML = '<option value="">Kies een medewerker</option>';
    sortedUsers.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = u.name;
      removeSel.appendChild(opt);
    });
  }
  const planFilter = document.getElementById('planning-filter-user');
  if (planFilter) {
    planFilter.innerHTML = '<option value="">Alle medewerkers</option>';
    sortedUsers.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = u.name;
      planFilter.appendChild(opt);
    });
  }
  const matches = (sel, val) => sel && [...sel.options].some(o => o.value === val);
  if (taskUserSel) taskUserSel.value = matches(taskUserSel, prevTaskVal) ? prevTaskVal : sortedUsers[0]?.id || '';
  if (filterUserSel) filterUserSel.value = matches(filterUserSel, prevFilterVal) ? prevFilterVal : '';
  if (removeSel) removeSel.value = matches(removeSel, prevRemoveVal) ? prevRemoveVal : '';
}

/**
 * @param {string} selectId
 * @param {Array<{value: string, label: string}>} items
 * @param {string} [placeholder]
 */
function fillSelect(selectId, items, placeholder) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = '';
  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    sel.appendChild(opt);
  }
  items.forEach(({ value, label }) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    sel.appendChild(opt);
  });
}

/** Filter the remove-user-select to not show the currently assigned user */
export function rebuildReassignSelect() {
  const userSel = document.getElementById('remove-user-select');
  if (!userSel) return;
  const current = userSel.value;
  userSel.innerHTML = '<option value="">Kies een medewerker</option>';
  getSortedUsers().forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.name;
    userSel.appendChild(opt);
  });
  userSel.value = current;
}

export function fillDossierTypeSelects() {
  const items = dossierTypes.map(t => ({ value: t, label: t }));
  fillSelect('filter-type', items, 'Alle types');
  fillSelect('dossier-type', items);
}

export function fillStatusSelects() {
  const items = STATUSES.map(s => ({ value: s, label: s }));
  fillSelect('filter-status', items, 'Alle statussen');
  fillSelect('task-status', items);
}

export function fillPrioritySelects() {
  const items = PRIORITIES.map(p => ({ value: p, label: p }));
  fillSelect('filter-priority', items, 'Alle prioriteiten');
  fillSelect('task-priority', items);
}

function getTaskSearchText(task) {
  const meta = normalizeMeta(task.meta);
  return normalizeSearchText([
    task.id, task.title, task.status, task.deadline,
    formatDateNL(task.deadline), task.user, task.userId,
    task.notes, meta.client, meta.dossierNumber, meta.dossierType,
    meta.priority, meta.progress, meta.note
  ].join(' '));
}

function getFilteredTasks() {
  const filterUserName = document.getElementById('filter-user').value;
  const filterStatus = document.getElementById('filter-status').value;
  const filterType = document.getElementById('filter-type').value;
  const filterPriority = document.getElementById('filter-priority').value;
  const queryWords = normalizeSearchText(document.getElementById('search-input').value).split(' ').filter(Boolean);
  return store.tasks.filter(t => {
    const meta = normalizeMeta(t.meta);
    const userOk = !filterUserName || t.userId === Number(filterUserName);
    const statusOk = !filterStatus || t.status === filterStatus;
    const typeOk = !filterType || meta.dossierType === filterType;
    const priorityOk = !filterPriority || meta.priority === filterPriority;
    const haystack = getTaskSearchText(t);
    const searchOk = !queryWords.length || queryWords.every(word => haystack.includes(word));
    return userOk && statusOk && typeOk && priorityOk && searchOk;
  });
}

export function renderKanban() {
  const el = document.getElementById('kanban-columns');
  if (!el) return;
  const filtered = getFilteredTasks();
  el.tasks = filtered;
  if (el.requestUpdate) return el.requestUpdate();
}

export function renderCalendar() {
  const el = document.getElementById('calendar-list');
  if (!el) return;
  const dueTasks = getFilteredTasks()
    .filter(t => t.status !== 'Afgerond')
    .sort((a, b) => (parseDateOnly(a.deadline) || 0) - (parseDateOnly(b.deadline) || 0));
  el.tasks = dueTasks;
  if (el.requestUpdate) return el.requestUpdate();
}

export function renderSummary() {
  const el = document.getElementById('summary-panel');
  if (!el) return;
  const active = getFilteredTasks().filter(t => t.status !== 'Afgerond');
  el.tasks = active;
  if (el.requestUpdate) return el.requestUpdate();
}

let lastFocusedEl = null;
let openModalId = null;

export function trapFocus(e) {
  if (!openModalId) return;
  const modal = document.getElementById(openModalId);
  if (!modal || modal.style.display !== 'flex') return;
  const focusable = modal.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); return; }
  if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); return; }
  if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
}

export function showModal(modalId) {
  lastFocusedEl = document.activeElement;
  openModalId = modalId;
  const modal = document.getElementById(modalId);
  modal.style.display = 'flex';
  const highestZ = Math.max(1000, ...Array.from(document.querySelectorAll('.modal')).map(m => parseInt(m.style.zIndex) || 0));
  modal.style.zIndex = highestZ + 1;
  const first = modal.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (first) first.focus();
}

export function hideModal(modalId) {
  const modal = document.getElementById(modalId);
  modal.style.display = 'none';
  modal.style.zIndex = '';
  const visibleModals = document.querySelectorAll('.modal[style*="display: flex"]');
  const topModal = visibleModals[visibleModals.length - 1];
  openModalId = topModal ? topModal.id : null;
  if (lastFocusedEl && !topModal) { lastFocusedEl.focus(); lastFocusedEl = null; }
}

export function closeModal() {
  const el = document.getElementById('task-modal');
  if (el && el.close) el.close();
  else hideModal('task-modal');
}

export function openModal(task = null) {
  const el = document.getElementById('task-modal');
  if (el && el.show) { el.show(task); }
}

export function editTask(id) {
  const el = document.getElementById('task-modal');
  if (el && el.editTask) el.editTask(id);
}

export async function saveTask() {
  const el = document.getElementById('task-modal');
  if (el && el.save) return el.save();
}

export async function deleteTask(id) {
  const el = document.getElementById('task-modal');
  if (el && el.deleteTask) return el.deleteTask(id);
}

export function openUsersModal() {
  document.getElementById('new-user-name').value = '';
  showModal('users-modal');
}

export function closeUsersModal() { hideModal('users-modal'); }
export function openAboutModal() { showModal('about-modal'); }
export function closeAboutModal() { hideModal('about-modal'); }

export async function loadAudit(page = 1) {
  const container = document.getElementById('audit-entries');
  if (!container) return;
  container.innerHTML = '<p>Laden...</p>';

  try {
    const res = await fetch(`${API_BASE}/api/audit.php?page=${page}&limit=50`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Ophalen mislukt');

    store.currentAuditPage = data.page;
    store.currentAuditTotal = data.total;
    const rows = data.data || [];

    if (!rows.length) {
      container.innerHTML = '<p>Geen logboekregels.</p>';
      document.getElementById('audit-page-info').textContent = '0 van 0';
      return;
    }

    const table = document.createElement('table');
    table.className = 'audit-table';
    table.innerHTML = `<thead><tr><th>Datum</th><th>Actie</th><th>Type</th><th>ID</th><th>Omschrijving</th><th>IP</th></tr></thead>`;
    const tbody = document.createElement('tbody');
    rows.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeText(r.created_at)}</td><td>${escapeText(r.action)}</td><td>${escapeText(r.entity_type)}</td><td>${r.entity_id ?? '-'}</td><td>${escapeText(r.summary)}</td><td>${escapeText(r.ip_address ?? '-')}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    container.replaceChildren(table);

    const totalPages = Math.ceil(data.total / data.limit);
    document.getElementById('audit-page-info').textContent = `Pagina ${data.page} van ${totalPages || 1} (${data.total} totaal)`;
    document.getElementById('audit-prev').disabled = data.page <= 1;
    document.getElementById('audit-next').disabled = data.page >= totalPages;

    if (openModalId !== 'audit-modal') showModal('audit-modal');
  } catch (e) {
    container.innerHTML = '<p>Fout bij laden: ' + escapeText(e.message) + '</p>';
  }
}

export function openAuditModal() {
  store.currentAuditPage = 1;
  const btnClear = document.getElementById('btn-clear-audit');
  btnClear.style.display = store.currentUser?.role === 'beheerder' ? 'inline-block' : 'none';
  loadAudit(1);
}

export async function clearAuditLog() {
  if (!store.currentUser || store.currentUser.role !== 'beheerder') return;
  const ok = await askConfirm('Weet je zeker dat je het volledige auditlogboek wilt wissen? Dit kan niet ongedaan worden gemaakt.', { okText: 'Wis logboek' });
  if (!ok) return;
  await apiCall(async () => {
    await apiRequest('DELETE', `${API_BASE}/api/audit.php`);
    store.currentAuditPage = 1;
    loadAudit(1);
  }, 'wissen auditlog', 'Auditlogboek gewist.');
}

export function closeAuditModal() { hideModal('audit-modal'); }

export async function addUserFromModule() {
  const name = (document.getElementById('new-user-name').value || '').trim();
  const password = document.getElementById('new-user-password').value;
  const role = document.getElementById('new-user-role').value;

  if (!name) return;
  if (!validate(showNotice,
    () => maxLength(name, 100, 'Naam'),
    () => minLength(password, 8, 'Wachtwoord'),
  )) return;

  await apiCall(async () => {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name, password, role });
    document.getElementById('new-user-name').value = '';
    document.getElementById('new-user-password').value = '';
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    closeUsersModal();
  }, 'toevoegen medewerker', 'Medewerker toegevoegd.');
}

export async function removeUserFromModule(withReassign) {
  const removeId = Number(document.getElementById('remove-user-select').value);
  const reassignId = Number(document.getElementById('reassign-user-select').value);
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
      const { refreshAll } = await import('./app.js');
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
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    closeUsersModal();
  }, 'verwijderen medewerker', 'Medewerker verwijderd.');
}
