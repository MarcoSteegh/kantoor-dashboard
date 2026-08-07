import type { Task } from './store.ts';
import { byId } from './dom.ts';
import { APP_VERSION } from './config.ts';

interface HTMLTaskModalElement extends HTMLElement {
  close?: () => void;
  show?: (task: Task | null) => void;
  editTask?: (id: number) => void;
  save?: () => Promise<Task | void>;
  deleteTask?: (id: number) => Promise<void>;
}

let lastFocusedEl: Element | null = null;
let openModalId: string | null = null;

export function getOpenModalId(): string | null {
  return openModalId;
}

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
  const passEl = byId<HTMLInputElement>('new-user-password');
  if (passEl) passEl.value = '';
  const extEl = byId<HTMLInputElement>('new-user-extension');
  if (extEl) extEl.value = '';
  import('./users-admin.ts').then(m => m.populateEditUserSelect());
  showModal('users-modal');
}

export function closeUsersModal(): void { hideModal('users-modal'); }
export function openAboutModal(): void {
  if (APP_VERSION) {
    const el = byId<HTMLElement>('about-version');
    if (el) el.textContent = APP_VERSION;
  }
  showModal('about-modal');
}
export function closeAboutModal(): void { hideModal('about-modal'); }