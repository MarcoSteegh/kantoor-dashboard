// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { showModal, hideModal } = vi.hoisted(() => ({ showModal: vi.fn(), hideModal: vi.fn() }));

vi.mock('../assets/modal.ts', () => ({ showModal, hideModal }));

import {
  KEYBOARD_SHORTCUTS,
  openKeyboardHelp,
  closeKeyboardHelp,
  toggleKeyboardHelp,
  isHelpKeyEvent,
  initKeyboardHelp,
} from '../assets/shortcuts.ts';

function modalEl() {
  return document.getElementById('help-modal') as HTMLDivElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
  const modal = document.createElement('div');
  modal.id = 'help-modal';
  modal.style.display = 'none';
  const tbody = document.createElement('tbody');
  tbody.id = 'help-shortcut-rows';
  modal.appendChild(tbody);
  document.body.appendChild(modal);
});

describe('KEYBOARD_SHORTCUTS', () => {
  it('bevat de ?-snelkoppeling en kern-toetsen', () => {
    const keys = KEYBOARD_SHORTCUTS.map(s => s.keys);
    expect(keys).toContain('?');
    expect(keys.some(k => k.includes('Pijltoetsen'))).toBe(true);
    expect(keys.some(k => k.includes('Ctrl+F'))).toBe(true);
    expect(KEYBOARD_SHORTCUTS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('openKeyboardHelp', () => {
  it('toont de modal en vult de snelkoppelingsrijen', () => {
    openKeyboardHelp();
    expect(showModal).toHaveBeenCalledWith('help-modal');
    const rows = modalEl().querySelectorAll('#help-shortcut-rows tr');
    expect(rows.length).toBe(KEYBOARD_SHORTCUTS.length);
    const kbdTexts = Array.from(modalEl().querySelectorAll('kbd')).map(k => k.textContent);
    expect(kbdTexts).toContain('Ctrl+K');
    expect(kbdTexts).toContain('?');
  });
});

describe('toggleKeyboardHelp', () => {
  it('opent en sluit de hulp', () => {
    toggleKeyboardHelp();
    expect(showModal).toHaveBeenCalledWith('help-modal');

    modalEl().style.display = 'flex';
    toggleKeyboardHelp();
    expect(hideModal).toHaveBeenCalledWith('help-modal');
  });

  it('sluit direct bij een geopende modal', () => {
    modalEl().style.display = 'flex';
    toggleKeyboardHelp();
    expect(hideModal).toHaveBeenCalledWith('help-modal');
    expect(showModal).not.toHaveBeenCalled();
  });
});

describe('closeKeyboardHelp', () => {
  it('roept hideModal aan', () => {
    closeKeyboardHelp();
    expect(hideModal).toHaveBeenCalledWith('help-modal');
  });
});

describe('isHelpKeyEvent', () => {
  it('herkent ? en Shift+/', () => {
    expect(isHelpKeyEvent({ key: '?', code: 'Slash', shiftKey: true } as KeyboardEvent)).toBe(true);
    expect(isHelpKeyEvent({ key: '/', code: 'Slash', shiftKey: true } as KeyboardEvent)).toBe(true);
    expect(isHelpKeyEvent({ key: '/', code: 'Slash', shiftKey: false } as KeyboardEvent)).toBe(false);
    expect(isHelpKeyEvent({ key: 'x', code: 'KeyX', shiftKey: false } as KeyboardEvent)).toBe(false);
  });
});

describe('initKeyboardHelp', () => {
  it('opent de hulp op ? maar niet vanuit een invoerveld', () => {
    initKeyboardHelp();
    const input = document.createElement('input');
    document.body.appendChild(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true }));
    expect(showModal).not.toHaveBeenCalled();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true }));
    expect(showModal).toHaveBeenCalledWith('help-modal');
  });

  it('registreert de listener slechts eenmaal', () => {
    initKeyboardHelp();
    initKeyboardHelp();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', code: 'Slash', shiftKey: true, bubbles: true }));
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('negeert toetsen die geen ? zijn', () => {
    initKeyboardHelp();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', code: 'Slash', shiftKey: false, bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }));
    expect(showModal).not.toHaveBeenCalled();
  });
});
