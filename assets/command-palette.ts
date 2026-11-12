import { showModal, hideModal } from './modal.ts';
import { byId } from './dom.ts';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

const PALETTE_MODAL_ID = 'command-palette-modal';

let commands: PaletteCommand[] = [];
let activeIndex = 0;
let filtered: PaletteCommand[] = [];

export function setPaletteCommands(cmds: PaletteCommand[]): void {
  commands = cmds;
}

function renderList(): void {
  const list = byId<HTMLUListElement>('cp-list');
  const search = byId<HTMLInputElement>('cp-search');
  if (!list) return;
  const q = (search?.value || '').trim().toLowerCase();
  filtered = q
    ? commands.filter((c) => c.label.toLowerCase().includes(q) || (c.hint || '').toLowerCase().includes(q))
    : commands.slice();
  if (activeIndex >= filtered.length) activeIndex = Math.max(0, filtered.length - 1);
  list.innerHTML = filtered
    .map((c, i) => `<li data-idx="${i}" class="${i === activeIndex ? 'cp-active' : ''}" style="padding:6px 12px;cursor:pointer;${i === activeIndex ? 'background:var(--muted-panel)' : ''}">${escapeHtml(c.label)}${c.hint ? ` <span style="color:var(--muted);font-size:0.85em">${escapeHtml(c.hint)}</span>` : ''}</li>`)
    .join('');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function openCommandPalette(): void {
  const input = byId<HTMLInputElement>('cp-search');
  if (input) input.value = '';
  activeIndex = 0;
  renderList();
  showModal(PALETTE_MODAL_ID);
  // focus input after modal shown
  setTimeout(() => byId<HTMLInputElement>('cp-search')?.focus(), 0);
}

export function closeCommandPalette(): void {
  hideModal(PALETTE_MODAL_ID);
}

export function initCommandPalette(): void {
  const input = byId<HTMLInputElement>('cp-search');
  if (input) {
    input.addEventListener('input', () => renderList());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); activeIndex = Math.min(filtered.length - 1, activeIndex + 1); renderList(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIndex = Math.max(0, activeIndex - 1); renderList(); }
      else if (e.key === 'Enter') { e.preventDefault(); const c = filtered[activeIndex]; if (c) { closeCommandPalette(); c.run(); } }
      else if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
    });
  }
  const list = byId<HTMLUListElement>('cp-list');
  if (list) {
    list.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest('li');
      if (!li) return;
      const idx = Number(li.dataset.idx);
      const c = filtered[idx];
      if (c) { closeCommandPalette(); c.run(); }
    });
  }
}

// Ctrl+K / Cmd+K opens the palette.
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      // allow typing Ctrl+K in inputs? Usually not; intercept anyway for palette
    }
    e.preventDefault();
    openCommandPalette();
  }
});