import { API_BASE, debugMode, STATUSES, PRIORITIES, dossierTypes } from './config.ts';
import { escapeText, formatDateNL, normalizeMeta, parseTaskMeta, normalizeSearchText, parseDateOnly, getSortedUsers } from './utils.ts';
import { maxLength, minLength, validate, password as validatePassword } from './validate.ts';
import { store, User, Task, RawTask } from './store.ts';
import { apiRequest } from './api.ts';
import './components/audit-log.ts';

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export function showNotice(message: string, type: string = 'info'): void {
  const container = byId<HTMLDivElement>('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : '');
  toast.textContent = message;
  toast.addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  const ms = type === 'error' ? 5000 : 3000;
  setTimeout(() => { if (toast.parentNode) toast.remove(); }, ms);
}

export async function apiCall<T>(fn: () => Promise<T>, context: string, successMessage?: string): Promise<T | null> {
  try {
    const result = await fn();
    if (successMessage) showNotice(successMessage, 'success');
    return result;
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    showNotice(`Fout bij ${context}: ${msg}`, 'error');
    if (debugMode) console.error(`Fout bij ${context}:`, e);
    return null;
  }
}

interface ConfirmOptions {
  title?: string;
  okText?: string;
}

export function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const titleEl = byId<HTMLHeadingElement>('confirm-title');
  if (titleEl) titleEl.textContent = options.title || 'Bevestigen';
  const textEl = byId<HTMLParagraphElement>('confirm-text');
  if (textEl) textEl.textContent = message;
  const okBtn = byId<HTMLButtonElement>('confirm-ok-button');
  if (okBtn) okBtn.textContent = options.okText || 'Bevestigen';
  showModal('confirm-modal');
  return new Promise(resolve => { store.pendingConfirmResolve = resolve; });
}

export function resolveConfirm(value: boolean): void {
  hideModal('confirm-modal');
  if (store.pendingConfirmResolve) store.pendingConfirmResolve(value);
  store.pendingConfirmResolve = null;
}

export function hydrateTask(rawTask: RawTask): Task {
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
    user: uid != null ? (store.users.find(u => u.id === uid)?.name || 'Onbekend') : '',
  };
}

type OptionItem = { value: string; label: string };

function fillSelect(selectId: string, items: OptionItem[], placeholder?: string): void {
  const sel = byId<HTMLSelectElement>(selectId);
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

function fillUserSelectInternal(sel: HTMLSelectElement | null, users: User[], placeholder?: string): void {
  if (!sel) return;
  sel.innerHTML = '';
  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    sel.appendChild(opt);
  }
  users.forEach(u => {
    const opt = document.createElement('option');
    opt.value = String(u.id);
    opt.textContent = u.name;
    sel.appendChild(opt);
  });
}

export function fillUserSelects(): void {
  const sortedUsers = getSortedUsers();
  const taskUserSel = byId<HTMLSelectElement>('task-user');
  const filterUserSel = byId<HTMLSelectElement>('filter-user');
  const removeSel = byId<HTMLSelectElement>('remove-user-select');
  const planFilter = byId<HTMLSelectElement>('planning-filter-user');

  const prevTaskVal = taskUserSel?.value;
  const prevFilterVal = filterUserSel?.value;
  const prevRemoveVal = removeSel?.value;

  fillUserSelectInternal(taskUserSel, sortedUsers);
  fillUserSelectInternal(filterUserSel, sortedUsers, 'Alle medewerkers');
  fillUserSelectInternal(removeSel, sortedUsers, 'Kies een medewerker');
  fillUserSelectInternal(planFilter, sortedUsers, 'Alle medewerkers');

  const matches = (sel: HTMLSelectElement | null, val: string | undefined): boolean =>
    !!sel && val !== undefined && [...sel.options].some(o => o.value === val);
  if (taskUserSel) taskUserSel.value = matches(taskUserSel, prevTaskVal) ? prevTaskVal! : String(sortedUsers[0]?.id ?? '');
  if (filterUserSel) filterUserSel.value = matches(filterUserSel, prevFilterVal) ? prevFilterVal! : '';
  if (removeSel) removeSel.value = matches(removeSel, prevRemoveVal) ? prevRemoveVal! : '';
}

export function rebuildReassignSelect(): void {
  const userSel = byId<HTMLSelectElement>('remove-user-select');
  if (!userSel) return;
  const current = userSel.value;
  fillUserSelectInternal(userSel, getSortedUsers(), 'Kies een medewerker');
  userSel.value = current;
}

export function fillDossierTypeSelects(): void {
  const items = dossierTypes.map((t: string) => ({ value: t, label: t }));
  fillSelect('filter-type', items, 'Alle types');
  fillSelect('dossier-type', items);
}

export function fillStatusSelects(): void {
  const items = STATUSES.map((s: string) => ({ value: s, label: s }));
  fillSelect('filter-status', items, 'Alle statussen');
  fillSelect('task-status', items);
}

export function fillPrioritySelects(): void {
  const items = PRIORITIES.map((p: string) => ({ value: p, label: p }));
  fillSelect('filter-priority', items, 'Alle prioriteiten');
  fillSelect('task-priority', items);
}

function getTaskSearchText(task: Task): string {
  const meta = normalizeMeta(task.meta);
  return normalizeSearchText([
    task.id, task.title, task.status, task.deadline,
    formatDateNL(task.deadline), task.user, task.userId,
    task.notes, meta.client, meta.dossierNumber, meta.dossierType,
    meta.priority, meta.progress, meta.note,
  ].join(' '));
}

function getFilteredTasks(): Task[] {
  const filterUserName = byId<HTMLSelectElement>('filter-user')?.value || '';
  const filterStatus = byId<HTMLSelectElement>('filter-status')?.value || '';
  const filterType = byId<HTMLSelectElement>('filter-type')?.value || '';
  const filterPriority = byId<HTMLSelectElement>('filter-priority')?.value || '';
  const searchVal = byId<HTMLInputElement>('search-input')?.value || '';
  const queryWords = normalizeSearchText(searchVal).split(' ').filter(Boolean);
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

export function renderKanban(): void {
  const el = byId<HTMLKanbanBoardElement>('kanban-columns');
  if (!el) return;
  el.tasks = getFilteredTasks();
  el.requestUpdate?.();
}

export function renderCalendar(): void {
  const el = byId<HTMLCalendarListElement>('calendar-list');
  if (!el) return;
  const dueTasks = getFilteredTasks()
    .filter(t => t.status !== 'Afgerond')
    .sort((a, b) => {
      const da = parseDateOnly(a.deadline);
      const db = parseDateOnly(b.deadline);
      return (da ? new Date(da).getTime() : 0) - (db ? new Date(db).getTime() : 0);
    });
  el.tasks = dueTasks;
  el.requestUpdate?.();
}

export function renderSummary(): void {
  const el = byId<HTMLSummaryPanelElement>('summary-panel');
  if (!el) return;
  const active = getFilteredTasks().filter(t => t.status !== 'Afgerond');
  el.tasks = active;
  el.requestUpdate?.();
}

let lastFocusedEl: Element | null = null;
let openModalId: string | null = null;

export function trapFocus(e: KeyboardEvent): void {
  if (!openModalId) return;
  const modal = byId<HTMLDivElement>(openModalId);
  if (!modal || modal.style.display !== 'flex') return;
  const focusable = modal.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); return; }
  if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); return; }
  if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
}

export function showModal(modalId: string): void {
  lastFocusedEl = document.activeElement;
  openModalId = modalId;
  const modal = byId<HTMLDivElement>(modalId);
  if (!modal) return;
  modal.style.display = 'flex';
  const highestZ = Math.max(1000, ...Array.from(document.querySelectorAll<HTMLDivElement>('.modal')).map(m => parseInt(m.style.zIndex) || 0));
  modal.style.zIndex = String(highestZ + 1);
  const first = modal.querySelector<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (first) first.focus();
}

export function hideModal(modalId: string): void {
  const modal = byId<HTMLDivElement>(modalId);
  if (!modal) return;
  modal.style.display = 'none';
  modal.style.zIndex = '';
  const visibleModals = document.querySelectorAll<HTMLDivElement>('.modal[style*="display: flex"]');
  const topModal = visibleModals[visibleModals.length - 1];
  openModalId = topModal ? topModal.id : null;
  if (lastFocusedEl && !topModal) { (lastFocusedEl as HTMLElement).focus(); lastFocusedEl = null; }
}

export function closeModal(): void {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.close) el.close();
  else hideModal('task-modal');
}

export function openModal(task: Task | null = null): void {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.show) el.show(task);
}

export function editTask(id: number): void {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.editTask) el.editTask(id);
}

export async function saveTask(): Promise<Task | void> {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.save) return el.save();
}

export async function deleteTask(id: number): Promise<void> {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.deleteTask) return el.deleteTask(id);
}

export function openUsersModal(): void {
  const nameEl = byId<HTMLInputElement>('new-user-name');
  if (nameEl) nameEl.value = '';
  showModal('users-modal');
}

export function closeUsersModal(): void { hideModal('users-modal'); }
export function openAboutModal(): void { showModal('about-modal'); }
export function closeAboutModal(): void { hideModal('about-modal'); }

export async function loadAudit(page: number = 1): Promise<void> {
  const container = byId<HTMLDivElement>('audit-entries');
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
      const infoEl = byId<HTMLSpanElement>('audit-page-info');
      if (infoEl) infoEl.textContent = '0 van 0';
      return;
    }

    const table = document.createElement('table');
    table.className = 'audit-table';
    table.innerHTML = `<thead><tr><th>Datum</th><th>Actie</th><th>Type</th><th>ID</th><th>Omschrijving</th><th>IP</th></tr></thead>`;
    const tbody = document.createElement('tbody');
    rows.forEach((r: Record<string, unknown>) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeText(String(r.created_at))}</td><td>${escapeText(String(r.action))}</td><td>${escapeText(String(r.entity_type))}</td><td>${r.entity_id ?? '-'}</td><td>${escapeText(String(r.summary))}</td><td>${escapeText(String(r.ip_address ?? '-'))}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    container.replaceChildren(table);

    const totalPages = Math.ceil(data.total / data.limit);
    const infoEl = byId<HTMLSpanElement>('audit-page-info');
    if (infoEl) infoEl.textContent = `Pagina ${data.page} van ${totalPages || 1} (${data.total} totaal)`;
    const prevBtn = byId<HTMLButtonElement>('audit-prev');
    if (prevBtn) prevBtn.disabled = data.page <= 1;
    const nextBtn = byId<HTMLButtonElement>('audit-next');
    if (nextBtn) nextBtn.disabled = data.page >= totalPages;

    if (openModalId !== 'audit-modal') showModal('audit-modal');
  } catch (e: unknown) {
    container.innerHTML = '<p>Fout bij laden: ' + escapeText(e instanceof Error ? e.message : String(e)) + '</p>';
  }
}

export function openAuditModal(): void {
  store.currentAuditPage = 1;
  const btnClear = byId<HTMLButtonElement>('btn-clear-audit');
  if (btnClear) btnClear.style.display = store.currentUser?.role === 'beheerder' ? 'inline-block' : 'none';
  loadAudit(1);
}

export async function clearAuditLog(): Promise<void> {
  if (!store.currentUser || store.currentUser.role !== 'beheerder') return;
  const ok = await askConfirm('Weet je zeker dat je het volledige auditlogboek wilt wissen? Dit kan niet ongedaan worden gemaakt.', { okText: 'Wis logboek' });
  if (!ok) return;
  await apiCall(async () => {
    await apiRequest('DELETE', `${API_BASE}/api/audit.php`);
    store.currentAuditPage = 1;
    loadAudit(1);
  }, 'wissen auditlog', 'Auditlogboek gewist.');
}

export function closeAuditModal(): void { hideModal('audit-modal'); }

export async function addUserFromModule(): Promise<void> {
  const name = (byId<HTMLInputElement>('new-user-name')?.value || '').trim();
  const password = byId<HTMLInputElement>('new-user-password')?.value || '';
  const role = byId<HTMLSelectElement>('new-user-role')?.value || '';

  if (!name) return;
  if (!validate(showNotice,
    () => maxLength(name, 100, 'Naam'),
    () => validatePassword(password),
  )) return;

  await apiCall(async () => {
    await apiRequest('POST', `${API_BASE}/api/users.php`, { name, password, role });
    const nameEl = byId<HTMLInputElement>('new-user-name');
    if (nameEl) nameEl.value = '';
    const passEl = byId<HTMLInputElement>('new-user-password');
    if (passEl) passEl.value = '';
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    closeUsersModal();
  }, 'toevoegen medewerker', 'Medewerker toegevoegd.');
}

export async function removeUserFromModule(withReassign: boolean): Promise<void> {
  const removeId = Number(byId<HTMLSelectElement>('remove-user-select')?.value);
  const reassignId = Number(byId<HTMLSelectElement>('reassign-user-select')?.value);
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
      const { refreshAll } = await import('./app.ts');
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
    const { refreshAll } = await import('./app.ts');
    await refreshAll();
    closeUsersModal();
  }, 'verwijderen medewerker', 'Medewerker verwijderd.');
}

/* eslint-disable @typescript-eslint/no-empty-interface */
interface HTMLKanbanBoardElement extends HTMLElement { tasks: Task[]; requestUpdate?: () => void }
interface HTMLCalendarListElement extends HTMLElement { tasks: Task[]; requestUpdate?: () => void }
interface HTMLSummaryPanelElement extends HTMLElement { tasks: Task[]; requestUpdate?: () => void }
interface HTMLTaskModalElement extends HTMLElement { close?: () => void; show?: (task: Task | null) => void; editTask?: (id: number) => void; save?: () => Promise<Task | void>; deleteTask?: (id: number) => Promise<void> }
