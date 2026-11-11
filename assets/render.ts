import { debugMode } from './config.ts';
import { byId } from './dom.ts';
import {
  formatDateNL,
  normalizeMeta,
  normalizeSearchText,
  parseDateOnly,
} from './utils.ts';
import { store, Task } from './store.ts';
import './components/audit-log.ts';

import { toastController } from './components/ui/toast-context.ts';

export function showNotice(message: string, type: string = 'info'): void {
  const toastType = type === 'error' ? 'danger' : type as 'info' | 'success' | 'warning' | 'danger';
  const duration = type === 'error' ? 5000 : 3000;
  // Voorkom dubbele meldingen: verwijder bestaande toast met dezelfde boodschap
  const existing = toastController.getItems().find((t) => t.message === message);
  if (existing) toastController.dismiss(existing.id);
  const id = toastController.show({
    message,
    type: toastType,
    duration,
  });
  // Auto-dismiss na duration
  if (duration > 0) {
    setTimeout(() => {
      toastController.dismiss(id);
    }, duration);
  }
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
    .filter((t) => t.status !== 'Afgerond')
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
  const active = getFilteredTasks().filter((t) => t.status !== 'Afgerond');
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
