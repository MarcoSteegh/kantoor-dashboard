import type { Task } from './store.ts';
import { byId } from './dom.ts';
import { APP_VERSION } from './config.ts';
import { store } from './store.ts';

interface HTMLTaskModalElement extends HTMLElement {
  open?: boolean;
  close?: () => void;
  show?: (task: Task | null) => void;
  editTask?: (id: number) => void;
  save?: () => Promise<Task | void>;
  deleteTask?: (id: number) => Promise<void>;
}

let lastFocusedEl: Element | null = null;
let openModalId: string | null = null;

// Modals met een formulier die op onopgeslagen wijzigingen worden gecontroleerd
// bij het sluiten (Escape, ×, klik buiten de modal, Annuleren).
const FORM_MODALS = new Set([
  'client-modal', 'planning-modal', 'planning-batch-modal', 'btw-series-modal', 'credential-modal',
  'import-modal', 'type-detail-modal', 'settings-modal', 'template-upload-modal',
  'template-edit-modal', 'template-preview-modal', 'users-modal', 'task-modal',
  'wwft-compliance-modal',
]);

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const modalSnapshots = new Map<string, string[]>();

// Binnen Instellingen heeft alleen Mappenstructuur expliciet op te slaan velden.
// De overige onderdelen zijn directe acties (Simplicate-sync, 2FA) of openen een
// eigen modal (Medewerkers, WWFT/AMLR) met een eigen opslaan-knop.
const DIRTY_SELECTORS: Record<string, string> = {
  'settings-modal': '#settings-folder-business-subdir, #settings-folder-private-subdir',
};

function modalFields(modalId: string): FormField[] {
  const modal = byId<HTMLDivElement>(modalId);
  if (!modal) return [];
  const scope = DIRTY_SELECTORS[modalId]
    ? modal.querySelectorAll(DIRTY_SELECTORS[modalId])
    : modal.querySelectorAll('input, select, textarea');
  return Array.from(scope) as FormField[];
}

function serializeField(el: FormField): string {
  const input = el as HTMLInputElement;
  if (input.type === 'checkbox' || input.type === 'radio') return input.checked ? '1' : '0';
  if (input.type === 'file') return input.files?.length ? 'x' : '';
  return el.value;
}

function serializeModal(modalId: string): string[] {
  return modalFields(modalId).map(serializeField);
}

// Momentopname van het formulier bij het openen; de guard vergelijkt daarna
// de actuele waarden. Save-paden roepen clearModalGuard() aan.
export function snapshotModal(modalId: string): void {
  if (!FORM_MODALS.has(modalId)) return;
  modalSnapshots.set(modalId, serializeModal(modalId));
}

export function isModalDirty(modalId: string): boolean {
  const snapshot = modalSnapshots.get(modalId);
  if (!snapshot) return false;
  const current = serializeModal(modalId);
  return (
    current.length !== snapshot.length ||
    current.some((value, index) => value !== snapshot[index])
  );
}

// Werk de momentopname bij voor specifieke velden (bijv. een subformulier dat
// apart is opgeslagen), zodat wijzigingen in overige velden dirty blijven.
export function refreshModalSnapshotFields(modalId: string, selector: string): void {
  const snapshot = modalSnapshots.get(modalId);
  if (!snapshot) return;
  const fields = modalFields(modalId);
  const current = serializeModal(modalId);
  if (current.length !== snapshot.length) return;
  fields.forEach((field, index) => {
    if (field.matches(selector)) snapshot[index] = current[index];
  });
}

export function clearModalGuard(modalId: string): void {
  modalSnapshots.delete(modalId);
}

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
  snapshotModal(modalId);
}

export function hideModal(modalId: string): void {
  // task-modal: keep component state in sync.
  if (modalId === 'task-modal') {
    const el = byId<HTMLTaskModalElement>(modalId);
    const wasOpen = !!el && (el.style.display === 'flex' || el.open === true);
    if (el?.close && wasOpen) {
      el.close();
    } else if (el && wasOpen) {
      el.open = false;
      el.style.display = 'none';
    }
    if (wasOpen) {
      try { store.editingId = null; } catch { /* ignore */ }
    }
  }

  const modal = byId<HTMLDivElement>(modalId);
  if (!modal) {
    // Still update tracking if the element was a component.
    updateTopModalTracking();
    return;
  }
  modal.style.display = 'none';
  modal.style.zIndex = '';
  updateTopModalTracking();
}

function updateTopModalTracking(): void {
  const visibleModals = Array.from(document.querySelectorAll<HTMLDivElement>('.modal[style*="display: flex"]'));
  let topModal: HTMLDivElement | null = null;
  let maxZ = -1;
  for (const m of visibleModals) {
    const z = parseInt(m.style.zIndex) || 0;
    if (z > maxZ) { maxZ = z; topModal = m; }
  }
  openModalId = topModal ? topModal.id : null;
  if (topModal) {
    if (!topModal.contains(document.activeElement)) {
      const first = topModal.querySelector<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (first) first.focus();
    }
  } else if (lastFocusedEl) {
    (lastFocusedEl as HTMLElement).focus();
    lastFocusedEl = null;
  }
}

export function closeModal(): void {
  const el = byId<HTMLTaskModalElement>('task-modal');
  if (el?.close) {
    el.close();
    if (el) el.style.display = 'none';
    updateTopModalTracking();
  } else {
    hideModal('task-modal');
  }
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
  const emailEl = byId<HTMLInputElement>('new-user-email');
  if (emailEl) emailEl.value = '';
  const roleEl = byId<HTMLSelectElement>('new-user-role');
  if (roleEl) roleEl.value = 'medewerker';

  // De selects en velden voor bewerken/verwijderen vóór showModal() leegmaken.
  // populateEditUserSelect() draait namelijk asynchroon en een oude selectwaarde
  // in de momentopname zou daarna een valse wijzigingsstatus opleveren.
  const editSel = byId<HTMLSelectElement>('edit-user-select');
  if (editSel) editSel.value = '';
  const editRoleEl = byId<HTMLSelectElement>('edit-user-role');
  if (editRoleEl) editRoleEl.value = 'medewerker';
  const editExtEl = byId<HTMLInputElement>('edit-user-extension');
  if (editExtEl) editExtEl.value = '';
  const editEmailEl = byId<HTMLInputElement>('edit-user-email');
  if (editEmailEl) editEmailEl.value = '';
  const removeSel = byId<HTMLSelectElement>('remove-user-select');
  if (removeSel) removeSel.value = '';
  const reassignSel = byId<HTMLSelectElement>('reassign-user-select');
  if (reassignSel) reassignSel.value = '';
  const resetMfaSel = byId<HTMLSelectElement>('reset-mfa-user-select');
  if (resetMfaSel) resetMfaSel.value = '';

  showModal('users-modal');
  import('./users-admin.ts').then(m => m.populateEditUserSelect());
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
