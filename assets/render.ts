import { debugMode, DONE_STATUSES } from './config.ts';
import { byId } from './dom.ts';
import {
  formatDateNL,
  normalizeMeta,
  normalizeSearchText,
  parseDateOnly,
} from './utils.ts';
import { store, Task } from './store.ts';
import './components/audit-log.ts';

export function showNotice(message: string, type: string = 'info'): void {
  const container = byId<HTMLDivElement>('toast-container');
  if (!container) return;
  // Voorkom dubbele meldingen: checkDeadlines() bij inloggen + de SSE-
  // notificatie bij het verbinden tonen dezelfde tekst. Verwijder een
  // bestaande toast met dezelfde boodschap en toon deze opnieuw (timer reset).
  for (const existing of Array.from(container.children)) {
    if ((existing as HTMLElement).dataset.message === message)
      existing.remove();
  }
  const toast = document.createElement('div');
  toast.className =
    'toast' +
    (type === 'error'
      ? ' toast-error'
      : type === 'success'
        ? ' toast-success'
        : type === 'warning'
          ? ' toast-warning'
          : '');
  toast.dataset.message = message;
  toast.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'toast-close';
  close.setAttribute('aria-label', 'Melding sluiten');
  close.textContent = '×';
  toast.append(text, close);
  toast.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('.toast-close')) toast.remove();
  });
  container.appendChild(toast);
  const ms = type === 'error' ? 5000 : type === 'warning' ? 8000 : 3000;
  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, ms);
}

export async function apiCall<T>(
  fn: () => Promise<T>,
  context: string,
  successMessage?: string,
): Promise<T | null> {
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

function getTaskSearchText(task: Task): string {
  const meta = normalizeMeta(task.meta);
  return normalizeSearchText(
    [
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
      meta.note,
    ].join(' '),
  );
}

function getFilteredTasks(): Task[] {
  const filterUserName = byId<HTMLSelectElement>('filter-user')?.value || '';
  const filterStatus = byId<HTMLSelectElement>('filter-status')?.value || '';
  const filterType = byId<HTMLSelectElement>('filter-type')?.value || '';
  const filterPriority =
    byId<HTMLSelectElement>('filter-priority')?.value || '';
  const searchVal = byId<HTMLInputElement>('search-input')?.value || '';
  const queryWords = normalizeSearchText(searchVal).split(' ').filter(Boolean);
  return store.tasks.filter((t) => {
    const meta = normalizeMeta(t.meta);
    const userOk = !filterUserName || t.userId === Number(filterUserName);
    const statusOk = !filterStatus || t.status === filterStatus;
    const typeOk = !filterType || meta.dossierType === filterType;
    const priorityOk = !filterPriority || meta.priority === filterPriority;
    const haystack = getTaskSearchText(t);
    const searchOk =
      !queryWords.length || queryWords.every((word) => haystack.includes(word));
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
    .filter((t) => !DONE_STATUSES.has(t.status))
    .sort((a, b) => {
      const da = parseDateOnly(a.deadline);
      const db = parseDateOnly(b.deadline);
      return (
        (da ? new Date(da).getTime() : 0) - (db ? new Date(db).getTime() : 0)
      );
    });
  el.tasks = dueTasks;
  el.requestUpdate?.();
}

export function renderSummary(): void {
  const el = byId<HTMLSummaryPanelElement>('summary-panel');
  if (!el) return;
  const active = getFilteredTasks().filter((t) => !DONE_STATUSES.has(t.status));
  el.tasks = active;
  el.requestUpdate?.();
}

interface HTMLKanbanBoardElement extends HTMLElement {
  tasks: Task[];
  requestUpdate?: () => void;
}
interface HTMLCalendarListElement extends HTMLElement {
  tasks: Task[];
  requestUpdate?: () => void;
}
interface HTMLSummaryPanelElement extends HTMLElement {
  tasks: Task[];
  requestUpdate?: () => void;
}
