import { API_BASE, debugMode, STATUSES, PRIORITIES, dossierTypes, defaultMeta } from './config.js';
import { escapeText, formatDateNL, getDueMeta, normalizeMeta, parseTaskMeta, encodeTaskNotes, normalizeSearchText, getSortedUsers, parseDateOnly } from './utils.js';
import { store } from './store.js';
import { apiRequest } from './api.js';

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
  rebuildReassignSelect();
}

export function rebuildReassignSelect() {
  const removeId = Number(document.getElementById('remove-user-select').value);
  const reassignSel = document.getElementById('reassign-user-select');
  const currentVal = reassignSel.value;
  reassignSel.innerHTML = '<option value="">Kies een medewerker</option>';
  const sortedUsers = getSortedUsers().filter(u => u.id !== removeId);
  sortedUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.name;
    reassignSel.appendChild(opt);
  });
  if (sortedUsers.length && currentVal && [...reassignSel.options].some(o => o.value === currentVal)) {
    reassignSel.value = currentVal;
  }
}

export function fillDossierTypeSelects() {
  const filterSel = document.getElementById('filter-type');
  const formSel = document.getElementById('dossier-type');
  filterSel.innerHTML = '<option value="">Alle types</option>';
  formSel.innerHTML = '';
  dossierTypes.forEach(type => {
    const filterOpt = document.createElement('option');
    filterOpt.value = type;
    filterOpt.textContent = type;
    filterSel.appendChild(filterOpt);
    const formOpt = document.createElement('option');
    formOpt.value = type;
    formOpt.textContent = type;
    formSel.appendChild(formOpt);
  });
}

export function fillStatusSelects() {
  const filterSel = document.getElementById('filter-status');
  const formSel = document.getElementById('task-status');
  while (filterSel.options.length > 1) filterSel.remove(1);
  formSel.innerHTML = '';
  STATUSES.forEach(s => {
    const opt1 = document.createElement('option');
    opt1.value = s; opt1.textContent = s;
    filterSel.appendChild(opt1);
    const opt2 = document.createElement('option');
    opt2.value = s; opt2.textContent = s;
    formSel.appendChild(opt2);
  });
}

export function fillPrioritySelects() {
  const filterSel = document.getElementById('filter-priority');
  const formSel = document.getElementById('task-priority');
  while (filterSel.options.length > 1) filterSel.remove(1);
  formSel.innerHTML = '';
  PRIORITIES.forEach(p => {
    const opt1 = document.createElement('option');
    opt1.value = p; opt1.textContent = p;
    filterSel.appendChild(opt1);
    const opt2 = document.createElement('option');
    opt2.value = p; opt2.textContent = p;
    formSel.appendChild(opt2);
  });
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
  const container = document.getElementById('kanban-columns');
  const fragment = document.createDocumentFragment();
  const filtered = getFilteredTasks();
  const now = new Date();

  if (!filtered.length) {
    const msg = document.createElement('p');
    msg.className = 'empty-state';
    msg.textContent = store.tasks.length
      ? 'Geen dossiers gevonden. Pas de filters aan.'
      : 'Nog geen dossiers. Klik op "+ Nieuw dossier" om te beginnen.';
    container.replaceChildren(msg);
    return;
  }

  const tasksByStatus = {};
  STATUSES.forEach(s => { tasksByStatus[s] = []; });
  filtered.forEach(t => {
    if (!tasksByStatus[t.status]) tasksByStatus[t.status] = [];
    tasksByStatus[t.status].push(t);
  });

  STATUSES.forEach(status => {
    const col = document.createElement('div');
    col.className = 'column';
    col.dataset.status = status;
    const colTasks = tasksByStatus[status] || [];
    colTasks.sort((a, b) => (parseDateOnly(a.deadline) || 0) - (parseDateOnly(b.deadline) || 0));
    col.innerHTML = `<h3>${escapeText(status)} (${colTasks.length})</h3>`;

    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
    col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
    col.addEventListener('drop', async (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const taskId = Number(e.dataTransfer.getData('text/plain'));
      const newStatus = col.dataset.status;
      const task = store.tasks.find(t => t.id === taskId);
      if (!task || task.status === newStatus) return;
      const oldStatus = task.status;
      task.status = newStatus;
      (await import('./app.js')).refreshViews();
      try {
        await apiRequest('PUT', `${API_BASE}/api/tasks.php?id=${taskId}`, { title: task.title, status: newStatus, deadline: task.deadline, user_id: task.userId, notes: task.notes });
      } catch (e) {
        task.status = oldStatus;
        (await import('./app.js')).refreshViews();
        showNotice('Fout bij status wijzigen: ' + e.message, 'error');
      }
    });

    colTasks.forEach(t => {
      const due = getDueMeta(t, now);
      const meta = normalizeMeta(t.meta);
      const card = document.createElement('div');
      card.className = `card ${due.stateClass || ''} priority-${meta.priority}`;
      card.draggable = true;
      card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(t.id)); card.classList.add('dragging'); });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      card.innerHTML = `
        <div class="card-header">
          <div>
            <div class="card-title">${escapeText(meta.client || t.title)}</div>
            <div class="card-subtitle">${escapeText(t.title)}</div>
          </div>
          <small>${escapeText(t.user || 'Ongekoppeld')}</small>
        </div>
        <div class="pill-row">
          <span class="pill">${escapeText(meta.dossierType)}</span>
          <span class="pill priority-${escapeText(meta.priority)}">${escapeText(meta.priority)}</span>
          ${meta.dossierNumber ? `<span class="pill">${escapeText(meta.dossierNumber)}</span>` : ''}
        </div>
        <div class="card-meta"><strong>Deadline:</strong> ${escapeText(due.formattedDeadline || 'geen datum')} ${due.message ? `- ${escapeText(due.message)}` : ''}</div>
        <div class="card-meta"><strong>Notitie:</strong> ${escapeText(meta.note || 'geen')}</div>
        <div class="card-actions">
          <button class="btn-sm" data-on="edit-task" data-id="${t.id}">Bewerken</button>
          <button class="btn-sm" data-on="delete-task" data-id="${t.id}">Verwijderen</button>
        </div>
      `;
      col.appendChild(card);
    });

    fragment.appendChild(col);
  });

  container.replaceChildren(fragment);
}

export function renderCalendar() {
  const list = document.getElementById('calendar-list');
  const dueTasks = getFilteredTasks()
    .filter(t => t.status !== 'Afgerond')
    .sort((a, b) => (parseDateOnly(a.deadline) || 0) - (parseDateOnly(b.deadline) || 0));

  if (!dueTasks.length) {
    list.replaceChildren();
    const p = document.createElement('p');
    p.textContent = 'Geen termijnen gevonden.';
    list.appendChild(p);
    return;
  }

  const now = new Date();
  const ul = document.createElement('ul');
  ul.style.listStyle = 'none';
  ul.style.padding = '0';
  const fragment = document.createDocumentFragment();

  dueTasks.forEach(t => {
    const due = getDueMeta(t, now);
    const meta = normalizeMeta(t.meta);
    const li = document.createElement('li');
    li.className = `card ${due.stateClass || ''}`;
    li.innerHTML = `
      <div class="card-header">
        <span><strong>${escapeText(due.formattedDeadline)}</strong> - ${escapeText(meta.client || t.title)}</span>
        <small>${escapeText(due.message)}</small>
      </div>
      <div class="card-meta">${escapeText(t.title)} - ${escapeText(t.user || 'Ongekoppeld')} - ${escapeText(meta.dossierType)} - ${escapeText(meta.priority)}</div>
    `;
    fragment.appendChild(li);
  });

  ul.appendChild(fragment);
  list.replaceChildren(ul);
}

function renderCountList(id, counts) {
  const el = document.getElementById(id);
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl'));
  if (!entries.length) entries.push(['Geen gegevens', 0]);
  const fragment = document.createDocumentFragment();
  entries.forEach(([label, count]) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = label;
    const strong = document.createElement('strong');
    strong.textContent = String(count);
    li.appendChild(span);
    li.appendChild(strong);
    fragment.appendChild(li);
  });
  el.replaceChildren(fragment);
}

export function renderSummary() {
  const today = new Date();
  const active = getFilteredTasks().filter(t => t.status !== 'Afgerond');
  let overdueCount = 0, overdueWeekCount = 0, dueSoonCount = 0, clientWaitCount = 0;
  let totalProgress = 0;
  const userCounts = {};
  const typeCounts = {};

  active.forEach(t => {
    const due = getDueMeta(t, today);
    if (due.daysLeft != null) {
      if (due.daysLeft < 0) {
        overdueCount++;
        if (due.daysLeft < -7) overdueWeekCount++;
      } else if (due.daysLeft <= 3) {
        dueSoonCount++;
      }
    }
    if (t.status === 'Bij klant') clientWaitCount++;
    totalProgress += normalizeMeta(t.meta).progress;
    userCounts[t.user] = (userCounts[t.user] || 0) + 1;
    const dt = normalizeMeta(t.meta).dossierType;
    typeCounts[dt] = (typeCounts[dt] || 0) + 1;
  });

  document.getElementById('open-dossiers-count').innerText = active.length;
  document.getElementById('overdue-count').innerText = overdueCount;
  document.getElementById('overdue-week-count').innerText = overdueWeekCount;
  document.getElementById('due-soon-count').innerText = dueSoonCount;
  document.getElementById('client-wait-count').innerText = clientWaitCount;
  document.getElementById('avg-progress-count').innerText = `${active.length ? Math.round(totalProgress / active.length) : 0}%`;
  renderCountList('summary-users', userCounts);
  renderCountList('summary-types', typeCounts);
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

export function closeModal() { hideModal('task-modal'); }

export function openModal(task = null) {
  const modal = document.getElementById('task-modal');
  const titleEl = document.getElementById('modal-title');
  const meta = task ? normalizeMeta(task.meta) : normalizeMeta(defaultMeta);
  const inputs = {
    client: document.getElementById('dossier-client'),
    dossierNumber: document.getElementById('dossier-number'),
    dossierType: document.getElementById('dossier-type'),
    priority: document.getElementById('task-priority'),
    title: document.getElementById('task-title'),
    status: document.getElementById('task-status'),
    deadline: document.getElementById('task-deadline'),
    user: document.getElementById('task-user'),
    notes: document.getElementById('task-notes')
  };

  if (task) {
    store.editingId = task.id;
    titleEl.textContent = 'Dossier bewerken';
    inputs.title.value = task.title;
    inputs.status.value = task.status;
    inputs.deadline.value = task.deadline || '';
    inputs.user.value = String(task.userId || '');
  } else {
    store.editingId = null;
    titleEl.textContent = 'Nieuw dossier';
    inputs.title.value = '';
    inputs.status.value = 'In voorbereiding';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    inputs.deadline.value = tomorrow.toISOString().split('T')[0];
    const defaultUser = store.users.find(u => u.name === (store.currentUser?.name || '')) || store.users[0];
    inputs.user.value = defaultUser ? String(defaultUser.id) : '';
  }

  inputs.client.value = meta.client;
  inputs.dossierNumber.value = meta.dossierNumber;
  inputs.dossierType.value = meta.dossierType;
  inputs.priority.value = meta.priority;
  inputs.notes.value = meta.note;
  showModal('task-modal');
}

export function editTask(id) {
  const task = store.tasks.find(t => t.id === id);
  if (!task) return;
  openModal(task);
}

export async function saveTask() {
  const title = document.getElementById('task-title').value.trim();
  const status = document.getElementById('task-status').value;
  const deadline = document.getElementById('task-deadline').value;
  const userId = Number(document.getElementById('task-user').value);
  const existingMeta = store.editingId != null ? normalizeMeta(store.tasks.find(t => t.id === store.editingId)?.meta || {}) : defaultMeta;
  const meta = normalizeMeta({
    client: document.getElementById('dossier-client').value,
    dossierNumber: document.getElementById('dossier-number').value,
    dossierType: document.getElementById('dossier-type').value,
    priority: document.getElementById('task-priority').value,
    progress: existingMeta.progress,
    note: document.getElementById('task-notes').value
  });

  if (!meta.client || !title || !deadline) {
    showNotice('Vul minimaal klant, taak en deadline in.', 'error');
    return;
  }

  if (title.length > 200 || meta.client.length > 200 || meta.dossierNumber.length > 50 || meta.note.length > 2000) {
    showNotice('Een of meer velden overschrijden de maximale lengte.', 'error');
    return;
  }

  const data = { title, status, deadline, user_id: userId, notes: encodeTaskNotes(meta) };
  const isEdit = store.editingId != null;

  try {
    await apiRequest(isEdit ? 'PUT' : 'POST', `${API_BASE}/api/tasks.php${isEdit ? `?id=${store.editingId}` : ''}`, data);
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    closeModal();
    showNotice('Dossier opgeslagen.', 'success');
  } catch (e) {
    showNotice('Fout bij opslaan: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij saveTask:', e);
  }
}

export async function deleteTask(id) {
  const ok = await askConfirm('Weet je zeker dat je dit dossier wilt verwijderen?', { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    await apiRequest('DELETE', `${API_BASE}/api/tasks.php?id=${id}`);
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    showNotice('Dossier verwijderd.', 'success');
  } catch (e) {
    showNotice('Fout bij verwijderen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij deleteTask:', e);
  }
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
  try {
    await apiRequest('DELETE', `${API_BASE}/api/audit.php`);
    store.currentAuditPage = 1;
    loadAudit(1);
    showNotice('Auditlogboek gewist.', 'success');
  } catch (e) {
    showNotice('Fout bij wissen: ' + e.message, 'error');
  }
}

export function closeAuditModal() { hideModal('audit-modal'); }

export async function addUserFromModule() {
  const name = (document.getElementById('new-user-name').value || '').trim();
  const password = document.getElementById('new-user-password').value;
  const role = document.getElementById('new-user-role').value;

  if (!name) return;
  if (name.length > 100) {
    showNotice('Naam mag maximaal 100 tekens bevatten.', 'error');
    return;
  }
  if (password.length < 8) {
    showNotice('Wachtwoord moet minimaal 8 tekens bevatten.', 'error');
    return;
  }

  try {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name, password, role });
    document.getElementById('new-user-name').value = '';
    document.getElementById('new-user-password').value = '';
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    closeUsersModal();
    showNotice('Medewerker toegevoegd.', 'success');
  } catch (e) {
    showNotice('Fout bij toevoegen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij addUserFromModule:', e);
  }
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

    try {
      await apiRequest('POST', `${API_BASE}/api/reassign.php`, { from_user_id: removeUser.id, to_user_id: reassignUser.id });
      await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
      const { refreshAll } = await import('./app.js');
      await refreshAll();
      closeUsersModal();
      showNotice('Medewerker verwijderd en dossiers overgedragen.', 'success');
    } catch (e) {
      showNotice('Fout bij herkoppelen: ' + e.message, 'error');
      if (debugMode) console.error('Fout bij removeUserFromModule:', e);
    }
    return;
  }

  const hasTasks = store.tasks.some(t => t.userId === removeUser.id);
  if (hasTasks) {
    showNotice(`Verwijderen geblokkeerd: "${removeUser.name}" heeft nog dossiers.`, 'error');
    return;
  }

  const ok = await askConfirm(`Verwijder "${removeUser.name}"?`, { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
    const { refreshAll } = await import('./app.js');
    await refreshAll();
    closeUsersModal();
    showNotice('Medewerker verwijderd.', 'success');
  } catch (e) {
    showNotice('Fout bij verwijderen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij removeUserFromModule:', e);
  }
}
