const API_BASE = '/kantoor-dashboard';
const debugMode = new URLSearchParams(window.location.search).has('debug');
const STATUSES = ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'];
const PRIORITIES = ['Hoog', 'Normaal', 'Laag'];
const dossierTypes = ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'];
const defaultMeta = { client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' };

let users = [];
let tasks = [];
let currentUserName = '';
let editingId = null;
let pendingConfirmResolve = null;

async function apiRequest(method, url, body = null) {
  const opts = { method, headers: { 'Accept': 'application/json' } };
  if (body) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Verzoek mislukt');
  return data;
}

function showNotice(message, type = 'info') {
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

function askConfirm(message, options = {}) {
  document.getElementById('confirm-title').textContent = options.title || 'Bevestigen';
  document.getElementById('confirm-text').textContent = message;
  document.getElementById('confirm-ok-button').textContent = options.okText || 'Bevestigen';
  showModal('confirm-modal');
  return new Promise(resolve => { pendingConfirmResolve = resolve; });
}

function resolveConfirm(value) {
  hideModal('confirm-modal');
  if (pendingConfirmResolve) pendingConfirmResolve(value);
  pendingConfirmResolve = null;
}

function formatDateNL(dateStr) {
  if (!dateStr) return 'geen datum';
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return 'geen datum';
  return `${day}-${month}-${year}`;
}

function parseDateOnly(dateStr) {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function getDueMeta(task, now = new Date()) {
  if (task?.status === 'Afgerond') return { stateClass: 'done', message: '', formattedDeadline: formatDateNL(task.deadline), daysLeft: null };
  const deadline = parseDateOnly(task?.deadline);
  if (!deadline) return { stateClass: '', message: 'Geen deadline', formattedDeadline: '', daysLeft: null };

  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const diffTime = deadline - today;
  const daysLeft = Math.floor(diffTime / (1000 * 60 * 60 * 24));

  let stateClass = '';
  if (daysLeft < 0) stateClass = 'overdue';
  else if (daysLeft <= 3) stateClass = 'due-soon';

  const message = daysLeft < 0
    ? `${Math.abs(daysLeft)} dag${Math.abs(daysLeft) > 1 ? 'en' : ''} geleden`
    : daysLeft === 0
      ? 'Vandaag'
      : daysLeft === 1
        ? 'Morgen'
        : `In ${daysLeft} dag${daysLeft > 1 ? 'en' : ''}`;

  return { stateClass, message, formattedDeadline: formatDateNL(task.deadline), daysLeft };
}

function escapeText(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function normalizeMeta(rawMeta = {}) {
  return {
    client: String(rawMeta.client || '').trim(),
    dossierNumber: String(rawMeta.dossierNumber || '').trim(),
    dossierType: dossierTypes.includes(rawMeta.dossierType) ? rawMeta.dossierType : 'Advies',
    priority: PRIORITIES.includes(rawMeta.priority) ? rawMeta.priority : 'Normaal',
    progress: Math.max(0, Math.min(100, Number(rawMeta.progress) || 0)),
    note: String(rawMeta.note || rawMeta.notes || '').trim()
  };
}

function parseTaskMeta(notes, title = '') {
  if (!notes) return inferLegacyMeta('', title);
  const marker = '[[DOSSIER_META]]';
  if (notes.startsWith(marker)) {
    const newlineIndex = notes.indexOf('\n');
    const jsonText = newlineIndex === -1 ? notes.slice(marker.length) : notes.slice(marker.length, newlineIndex);
    const note = newlineIndex === -1 ? '' : notes.slice(newlineIndex + 1);
    try {
      return normalizeMeta({ ...JSON.parse(jsonText), note });
    } catch (e) {
      if (debugMode) console.warn('Kon dossiermetadata niet lezen:', e);
    }
  }
  return inferLegacyMeta(notes, title);
}

function inferLegacyMeta(notes, title) {
  const clientMatch = String(notes || title || '').match(/(?:Klant:\s*)?([A-Z][\w .&-]+(?:BV|B\.V\.|NV|N\.V\.|Holding|Stichting|Vof|VOF)?)/);
  return normalizeMeta({
    client: clientMatch ? clientMatch[1].trim() : '',
    dossierNumber: '',
    dossierType: inferTypeFromText(`${title} ${notes}`),
    priority: 'Normaal',
    progress: 0,
    note: notes || ''
  });
}

function inferTypeFromText(text) {
  const upper = String(text || '').toUpperCase();
  if (upper.includes('VPB')) return 'VPB';
  if (upper.includes('BTW')) return 'BTW';
  if (upper.includes('BEZWAAR')) return 'Bezwaar';
  if (upper.includes('BEROEP')) return 'Beroep';
  if (upper.includes('JAARREKENING')) return 'Jaarrekening';
  if (upper.includes('LOON')) return 'Loonheffing';
  if (upper.includes('IB')) return 'IB';
  return 'Advies';
}

function encodeTaskNotes(meta) {
  const cleanMeta = normalizeMeta(meta);
  const payload = {
    client: cleanMeta.client,
    dossierNumber: cleanMeta.dossierNumber,
    dossierType: cleanMeta.dossierType,
    priority: cleanMeta.priority,
    progress: cleanMeta.progress
  };
  return `[[DOSSIER_META]]${JSON.stringify(payload)}\n${cleanMeta.note}`;
}

function hydrateTask(rawTask) {
  const meta = parseTaskMeta(rawTask.notes || '', rawTask.title || '');
  return {
    id: Number(rawTask.id),
    title: rawTask.title,
    status: rawTask.status,
    deadline: rawTask.deadline,
    userId: rawTask.user_id == null ? null : Number(rawTask.user_id),
    notes: rawTask.notes || '',
    meta,
    user: rawTask.user_id == null ? '' : (users.find(u => u.id === Number(rawTask.user_id))?.name || String(rawTask.user_id))
  };
}

function getSortedUsers() {
  return [...users].sort((a, b) => a.name.localeCompare(b.name, 'nl', { sensitivity: 'accent' }));
}

function fillUserSelects() {
  const sortedUsers = getSortedUsers();
  const taskUserSel = document.getElementById('task-user');
  const filterUserSel = document.getElementById('filter-user');
  const removeSel = document.getElementById('remove-user-select');
  const reassignSel = document.getElementById('reassign-user-select');

  taskUserSel.innerHTML = '';
  sortedUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = u.name;
    taskUserSel.appendChild(opt);
  });

  filterUserSel.innerHTML = '<option value="">Alle medewerkers</option>';
  sortedUsers.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.name;
    opt.textContent = u.name;
    filterUserSel.appendChild(opt);
  });

  removeSel.innerHTML = '';
  reassignSel.innerHTML = '';
  sortedUsers.forEach(u => {
    const opt1 = document.createElement('option');
    opt1.value = u.name;
    opt1.textContent = u.name;
    removeSel.appendChild(opt1);

    const opt2 = document.createElement('option');
    opt2.value = u.name;
    opt2.textContent = u.name;
    reassignSel.appendChild(opt2);
  });
}

function fillDossierTypeSelects() {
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

function fillStatusSelects() {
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

function fillPrioritySelects() {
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

function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getTaskSearchText(task) {
  const meta = normalizeMeta(task.meta);
  return normalizeSearchText([
    task.id,
    task.title,
    task.status,
    task.deadline,
    formatDateNL(task.deadline),
    task.user,
    task.userId,
    task.notes,
    meta.client,
    meta.dossierNumber,
    meta.dossierType,
    meta.priority,
    meta.progress,
    meta.note
  ].join(' '));
}

function getFilteredTasks() {
  const filterUserName = document.getElementById('filter-user').value;
  const filterStatus = document.getElementById('filter-status').value;
  const filterType = document.getElementById('filter-type').value;
  const filterPriority = document.getElementById('filter-priority').value;
  const queryWords = normalizeSearchText(document.getElementById('search-input').value).split(' ').filter(Boolean);

  return tasks.filter(t => {
    const meta = normalizeMeta(t.meta);
    const userOk = !filterUserName || t.user === filterUserName;
    const statusOk = !filterStatus || t.status === filterStatus;
    const typeOk = !filterType || meta.dossierType === filterType;
    const priorityOk = !filterPriority || meta.priority === filterPriority;
    const haystack = getTaskSearchText(t);
    const searchOk = !queryWords.length || queryWords.every(word => haystack.includes(word));
    return userOk && statusOk && typeOk && priorityOk && searchOk;
  });
}

function renderKanban() {
  const container = document.getElementById('kanban-columns');
  const fragment = document.createDocumentFragment();
  const filtered = getFilteredTasks();
  const now = new Date();

  if (!filtered.length) {
    const msg = document.createElement('p');
    msg.className = 'empty-state';
    msg.textContent = tasks.length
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
      const task = tasks.find(t => t.id === taskId);
      if (!task || task.status === newStatus) return;
      try {
        await apiRequest('PUT', `${API_BASE}/api/tasks.php?id=${taskId}`, { title: task.title, status: newStatus, deadline: task.deadline, user_id: task.userId, notes: task.notes });
        await refreshAll();
      } catch (e) { showNotice('Fout bij status wijzigen: ' + e.message, 'error'); }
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
          <button class="btn-sm" onclick="editTask(${t.id})">Bewerken</button>
          <button class="btn-sm" onclick="deleteTask(${t.id})">Verwijderen</button>
        </div>
      `;
      col.appendChild(card);
    });

    fragment.appendChild(col);
  });

  container.replaceChildren(fragment);
}

function renderCalendar() {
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

function countBy(items, getKey) {
  return items.reduce((acc, item) => {
    const key = getKey(item) || 'Onbekend';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function renderCountList(id, counts) {
  const el = document.getElementById(id);
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl'));
  const fragment = document.createDocumentFragment();
  if (entries.length) {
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
  } else {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = 'Geen gegevens';
    const strong = document.createElement('strong');
    strong.textContent = '0';
    li.appendChild(span);
    li.appendChild(strong);
    fragment.appendChild(li);
  }
  el.replaceChildren(fragment);
}

function renderSummary() {
  const today = new Date();
  const active = getFilteredTasks().filter(t => t.status !== 'Afgerond');
  const overdue = active.filter(t => {
    const due = getDueMeta(t, today);
    return due.daysLeft != null && due.daysLeft < 0;
  });
  const overdueWeek = overdue.filter(t => getDueMeta(t, today).daysLeft < -7);
  const dueSoon = active.filter(t => {
    const due = getDueMeta(t, today);
    return due.daysLeft != null && due.daysLeft >= 0 && due.daysLeft <= 3;
  });
  const clientWait = active.filter(t => t.status === 'Bij klant');
  const avgProgress = active.length
    ? Math.round(active.reduce((sum, t) => sum + normalizeMeta(t.meta).progress, 0) / active.length)
    : 0;

  document.getElementById('open-dossiers-count').innerText = active.length;
  document.getElementById('overdue-count').innerText = overdue.length;
  document.getElementById('overdue-week-count').innerText = overdueWeek.length;
  document.getElementById('due-soon-count').innerText = dueSoon.length;
  document.getElementById('client-wait-count').innerText = clientWait.length;
  document.getElementById('avg-progress-count').innerText = `${avgProgress}%`;
  renderCountList('summary-users', countBy(active, t => t.user));
  renderCountList('summary-types', countBy(active, t => normalizeMeta(t.meta).dossierType));
}

function refreshViews() {
  renderKanban();
  renderCalendar();
  renderSummary();
}

function switchTab(tabName, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('active');
  document.querySelectorAll('.view').forEach(v => { v.style.display = 'none'; });
  document.getElementById(`view-${tabName}`).style.display = 'block';
  refreshViews();
}

function openModal(task = null) {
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
    editingId = task.id;
    titleEl.textContent = 'Dossier bewerken';
    inputs.title.value = task.title;
    inputs.status.value = task.status;
    inputs.deadline.value = task.deadline || '';
    inputs.user.value = String(task.userId || '');
  } else {
    editingId = null;
    titleEl.textContent = 'Nieuw dossier';
    inputs.title.value = '';
    inputs.status.value = 'In voorbereiding';
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    inputs.deadline.value = tomorrow.toISOString().split('T')[0];
    inputs.user.value = String((users.find(u => u.name === currentUserName) || users[0])?.id || '');
  }

  inputs.client.value = meta.client;
  inputs.dossierNumber.value = meta.dossierNumber;
  inputs.dossierType.value = meta.dossierType;
  inputs.priority.value = meta.priority;
  inputs.notes.value = meta.note;
  showModal('task-modal');
}

let lastFocusedEl = null;
let openModalId = null;

function trapFocus(e) {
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

function showModal(modalId) {
  lastFocusedEl = document.activeElement;
  openModalId = modalId;
  const modal = document.getElementById(modalId);
  modal.style.display = 'flex';
  const first = modal.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (first) first.focus();
}

function hideModal(modalId) {
  document.getElementById(modalId).style.display = 'none';
  openModalId = null;
  if (lastFocusedEl) { lastFocusedEl.focus(); lastFocusedEl = null; }
}

function closeModal() { hideModal('task-modal'); }

function editTask(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  openModal(task);
}

async function saveTask() {
  const title = document.getElementById('task-title').value.trim();
  const status = document.getElementById('task-status').value;
  const deadline = document.getElementById('task-deadline').value;
  const userId = Number(document.getElementById('task-user').value);
  const existingMeta = editingId != null ? normalizeMeta(tasks.find(t => t.id === editingId)?.meta || {}) : defaultMeta;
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
  const isEdit = editingId != null;

  try {
    await apiRequest(isEdit ? 'PUT' : 'POST', `${API_BASE}/api/tasks.php${isEdit ? `?id=${editingId}` : ''}`, data);
    await refreshAll();
    closeModal();
    showNotice('Dossier opgeslagen.', 'success');
  } catch (e) {
    showNotice('Fout bij opslaan: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij saveTask:', e);
  }
}

async function deleteTask(id) {
  const ok = await askConfirm('Weet je zeker dat je dit dossier wilt verwijderen?', { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    await apiRequest('DELETE', `${API_BASE}/api/tasks.php?id=${id}`);
    await refreshAll();
    showNotice('Dossier verwijderd.', 'success');
  } catch (e) {
    showNotice('Fout bij verwijderen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij deleteTask:', e);
  }
}

function openUsersModal() {
  document.getElementById('new-user-name').value = '';
  showModal('users-modal');
}

function closeUsersModal() { hideModal('users-modal'); }
function openAboutModal() { showModal('about-modal'); }
function closeAboutModal() { hideModal('about-modal'); }

async function addUserFromModule() {
  const name = (document.getElementById('new-user-name').value || '').trim();
  if (!name) return;
  if (name.length > 100) {
    showNotice('Naam mag maximaal 100 tekens bevatten.', 'error');
    return;
  }

  try {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name });
    await refreshAll();
    closeUsersModal();
    showNotice('Medewerker toegevoegd.', 'success');
  } catch (e) {
    showNotice('Fout bij toevoegen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij addUserFromModule:', e);
  }
}

async function removeUserFromModule(withReassign) {
  const removeName = document.getElementById('remove-user-select').value;
  const reassignTo = document.getElementById('reassign-user-select').value;
  if (!removeName) return;

  const removeUser = users.find(u => u.name === removeName);
  const reassignUser = users.find(u => u.name === reassignTo);
  if (!removeUser) return;

  if (withReassign) {
    if (!reassignUser) {
      showNotice('Kies een medewerker om dossiers naar te herkoppelen.', 'error');
      return;
    }
    if (removeName === reassignTo) {
      showNotice('Kies een andere medewerker om dossiers naar te herkoppelen.', 'error');
      return;
    }

    const ok = await askConfirm(`Verwijder "${removeName}" en koppel dossiers naar "${reassignTo}"?`, { okText: 'Verwijderen & herkoppelen' });
    if (!ok) return;

    try {
      await apiRequest('POST', `${API_BASE}/api/tasks.php`, { action: 'reassign', from_user_id: removeUser.id, to_user_id: reassignUser.id });
      await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
      await refreshAll();
      closeUsersModal();
      showNotice('Medewerker verwijderd en dossiers overgedragen.', 'success');
    } catch (e) {
      showNotice('Fout bij herkoppelen: ' + e.message, 'error');
      if (debugMode) console.error('Fout bij removeUserFromModule:', e);
    }
    return;
  }

  const hasTasks = tasks.some(t => t.userId === removeUser.id);
  if (hasTasks) {
    showNotice(`Verwijderen geblokkeerd: "${removeName}" heeft nog dossiers.`, 'error');
    return;
  }

  const ok = await askConfirm(`Verwijder "${removeName}"?`, { okText: 'Verwijderen' });
  if (!ok) return;

  try {
    await apiRequest('DELETE', `${API_BASE}/api/users.php?id=${removeUser.id}`);
    await refreshAll();
    closeUsersModal();
    showNotice('Medewerker verwijderd.', 'success');
  } catch (e) {
    showNotice('Fout bij verwijderen: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij removeUserFromModule:', e);
  }
}

async function refreshAll() {
  try {
    const uRes = await fetch(`${API_BASE}/api/users.php`);
    const uData = await uRes.json();
    const rawUsers = (uData && uData.data) || [];
    users = rawUsers.map(u => ({ id: Number(u.id), name: u.name }));
    fillUserSelects();

    const tRes = await fetch(`${API_BASE}/api/tasks.php`);
    const tData = await tRes.json();
    const rawTasks = (tData && tData.data) || [];
    tasks = rawTasks.map(hydrateTask);
    refreshViews();
  } catch (e) {
    showNotice('Fout bij ophalen data: ' + e.message, 'error');
    if (debugMode) console.error('Fout bij refreshAll:', e);
  }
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

  function debounce(fn, ms) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); }; }

  ['filter-user', 'filter-status', 'filter-type', 'filter-priority', 'search-input'].forEach(id => {
    const handler = id === 'search-input' ? debounce(refreshViews, 200) : refreshViews;
    document.getElementById(id).addEventListener(id === 'search-input' ? 'input' : 'change', handler);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); closeUsersModal(); closeAboutModal(); resolveConfirm(false); }
    if (e.key === 'Tab') trapFocus(e);
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyN') { e.preventDefault(); openModal(); }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); document.getElementById('search-input')?.focus(); }
  });

  document.querySelectorAll('.modal').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        if (modal.id === 'task-modal') closeModal();
        else if (modal.id === 'users-modal') closeUsersModal();
        else if (modal.id === 'confirm-modal') resolveConfirm(false);
        else if (modal.id === 'about-modal') closeAboutModal();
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

  (async () => {
    try {
      await refreshAll();
    } catch (e) {
      showNotice('Fout bij laden van gegevens: ' + e.message, 'error');
      if (debugMode) console.error('Fout bij laden:', e);
    }
  })();
})();
