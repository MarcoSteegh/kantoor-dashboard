import { showModal, hideModal } from './modal.ts';
import { isEditableTarget } from './kb-nav.ts';
import { escapeText } from './utils.ts';

export interface Shortcut {
  keys: string;
  label: string;
}

export const KEYBOARD_SHORTCUTS: Shortcut[] = [
  { keys: 'Ctrl+K', label: 'Opdrachtpalet openen' },
  { keys: '?', label: 'Snelkoppelingshulp tonen of verbergen' },
  { keys: 'Ctrl+F', label: 'Zoeken (focus op het zoekveld)' },
  { keys: 'Ctrl+Alt+N', label: 'Nieuwe taak' },
  { keys: 'Escape', label: 'Modal of melding sluiten' },
  { keys: 'Tab', label: 'Door het bord en de kaarten navigeren' },
  { keys: 'Pijltoetsen', label: 'Kaart selecteren binnen en tussen kolommen' },
  { keys: 'Home / End', label: 'Eerste of laatste kaart in een kolom' },
  { keys: 'Enter', label: 'Kaart bewerken' },
  { keys: 'Verwijderen', label: 'Kaart verwijderen (met bevestiging)' },
  { keys: 'Ctrl+Alt+← / Ctrl+Alt+→', label: 'Kaart naar vorige / volgende status verplaatsen' },
];

const HELP_MODAL_ID = 'help-modal';

function isHelpModalOpen(): boolean {
  const m = document.getElementById(HELP_MODAL_ID);
  return !!m && m.style.display === 'flex';
}

function renderShortcutRows(): void {
  const tbody = document.getElementById('help-shortcut-rows');
  if (!tbody) return;
  tbody.innerHTML = KEYBOARD_SHORTCUTS.map(s => {
    const keys = s.keys.split(' / ')
      .map(k => `<kbd>${escapeText(k)}</kbd>`)
      .join('<span class="kb-or"> of </span>');
    return `<tr><td>${keys}</td><td>${escapeText(s.label)}</td></tr>`;
  }).join('');
}

export function openKeyboardHelp(): void {
  renderShortcutRows();
  showModal(HELP_MODAL_ID);
}

export function closeKeyboardHelp(): void {
  hideModal(HELP_MODAL_ID);
}

export function toggleKeyboardHelp(): void {
  if (isHelpModalOpen()) closeKeyboardHelp();
  else openKeyboardHelp();
}

export function isHelpKeyEvent(e: KeyboardEvent): boolean {
  return e.key === '?' || (e.code === 'Slash' && e.shiftKey);
}

let helpListenerAttached = false;

export function initKeyboardHelp(): void {
  if (helpListenerAttached) return;
  helpListenerAttached = true;
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (!isHelpKeyEvent(e)) return;
    if (isEditableTarget(e.target)) return;
    e.preventDefault();
    toggleKeyboardHelp();
  });
}
