// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { moveKbFocus, isKbMoveKey, isEditableTarget, registerGlobalShortcuts } from '../assets/kb-nav.ts';

const rows = [2, 1, 3]; // 3 kolommen met 2, 1 en 3 kaarten

describe('moveKbFocus', () => {
  it('ArrowDown gaat naar de volgende kaart in de kolom', () => {
    expect(moveKbFocus(0, 0, 3, rows, 'ArrowDown')).toEqual({ col: 0, row: 1 });
  });

  it('ArrowDown stopt aan het einde van de kolom', () => {
    expect(moveKbFocus(2, 2, 3, rows, 'ArrowDown')).toEqual({ col: 2, row: 2 });
  });

  it('ArrowUp gaat naar de vorige kaart en stopt bovenaan', () => {
    expect(moveKbFocus(2, 2, 3, rows, 'ArrowUp')).toEqual({ col: 2, row: 1 });
    expect(moveKbFocus(1, 0, 3, rows, 'ArrowUp')).toEqual({ col: 1, row: 0 });
  });

  it('ArrowRight gaat naar dezelfde rij in de volgende kolom, geclamped op lengte', () => {
    expect(moveKbFocus(0, 1, 3, rows, 'ArrowRight')).toEqual({ col: 1, row: 0 }); // volgende kolom heeft 1 kaart
    expect(moveKbFocus(1, 0, 3, rows, 'ArrowRight')).toEqual({ col: 2, row: 0 });
  });

  it('ArrowRight stopt op de laatste kolom', () => {
    expect(moveKbFocus(2, 0, 3, rows, 'ArrowRight')).toEqual({ col: 2, row: 0 });
  });

  it('ArrowLeft gaat naar de vorige kolom en stopt op de eerste', () => {
    expect(moveKbFocus(2, 1, 3, rows, 'ArrowLeft')).toEqual({ col: 1, row: 0 });
    expect(moveKbFocus(2, 2, 3, rows, 'ArrowLeft')).toEqual({ col: 1, row: 0 });
    expect(moveKbFocus(0, 0, 3, rows, 'ArrowLeft')).toEqual({ col: 0, row: 0 });
  });

  it('blijft in de huidige kolom bij een lege buurkolom', () => {
    expect(moveKbFocus(0, 0, 3, [2, 0, 3], 'ArrowRight')).toEqual({ col: 0, row: 0 });
    expect(moveKbFocus(2, 0, 3, [2, 0, 3], 'ArrowLeft')).toEqual({ col: 2, row: 0 });
  });

  it('Home en End gaan naar eerste/laatste kaart in de kolom', () => {
    expect(moveKbFocus(2, 1, 3, rows, 'Home')).toEqual({ col: 2, row: 0 });
    expect(moveKbFocus(2, 1, 3, rows, 'End')).toEqual({ col: 2, row: 2 });
    expect(moveKbFocus(0, 0, 3, rows, 'Home')).toEqual({ col: 0, row: 0 });
  });

  it('clamp veilig om om ongeldige inputs heen', () => {
    expect(moveKbFocus(-1, 3, 3, rows, 'ArrowUp')).toEqual({ col: 0, row: 1 });
    expect(moveKbFocus(9, 9, 3, rows, 'ArrowDown')).toEqual({ col: 2, row: 2 });
  });
});

describe('isKbMoveKey', () => {
  it('herkent navigatietoetsen', () => {
    expect(isKbMoveKey('ArrowUp')).toBe(true);
    expect(isKbMoveKey('ArrowDown')).toBe(true);
    expect(isKbMoveKey('ArrowLeft')).toBe(true);
    expect(isKbMoveKey('ArrowRight')).toBe(true);
    expect(isKbMoveKey('Home')).toBe(true);
    expect(isKbMoveKey('End')).toBe(true);
    expect(isKbMoveKey('Enter')).toBe(false);
    expect(isKbMoveKey('Delete')).toBe(false);
  });
});

describe('isEditableTarget', () => {
  it('herkent invoervelden en contenteditable', () => {
    document.body.innerHTML = [
      '<input id="i">',
      '<textarea id="t"></textarea>',
      '<select id="s"></select>',
      '<div id="d" contenteditable="true"></div>',
      '<span id="sp"></span>',
    ].join('');
    expect(isEditableTarget(document.getElementById('i'))).toBe(true);
    expect(isEditableTarget(document.getElementById('t'))).toBe(true);
    expect(isEditableTarget(document.getElementById('s'))).toBe(true);
    expect(isEditableTarget(document.getElementById('d'))).toBe(true);
    expect(isEditableTarget(document.getElementById('sp'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('registerGlobalShortcuts', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function setup() {
    const actions = {
      newDossier: vi.fn(),
      saveDossier: vi.fn(),
      goToDossiers: vi.fn(),
      goToClients: vi.fn(),
      goToPlanning: vi.fn(),
    };
    const cleanup = registerGlobalShortcuts(actions);
    return { actions, cleanup };
  }

  function press(init: KeyboardEventInit, target: EventTarget = document): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  it('Ctrl+N opent een nieuw dossier en voorkomt de browserdefault', () => {
    const { actions, cleanup } = setup();
    const event = press({ key: 'n', ctrlKey: true });
    expect(actions.newDossier).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    cleanup();
  });

  it('Cmd+S slaat op', () => {
    const { actions, cleanup } = setup();
    press({ key: 's', metaKey: true });
    expect(actions.saveDossier).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('negeert toetscombinaties met shift of alt', () => {
    const { actions, cleanup } = setup();
    press({ key: 'n', ctrlKey: true, shiftKey: true });
    press({ key: 's', ctrlKey: true, altKey: true });
    expect(actions.newDossier).not.toHaveBeenCalled();
    expect(actions.saveDossier).not.toHaveBeenCalled();
    cleanup();
  });

  it('negeert andere toetsen met een modifier', () => {
    const { actions, cleanup } = setup();
    press({ key: 'x', ctrlKey: true });
    press({ key: 'y', altKey: true });
    expect(actions.goToDossiers).not.toHaveBeenCalled();
    cleanup();
  });

  it('navigeert met g + d/k/p', () => {
    const { actions, cleanup } = setup();
    press({ key: 'g' });
    press({ key: 'd' });
    press({ key: 'g' });
    press({ key: 'k' });
    press({ key: 'g' });
    press({ key: 'p' });
    expect(actions.goToDossiers).toHaveBeenCalledTimes(1);
    expect(actions.goToClients).toHaveBeenCalledTimes(1);
    expect(actions.goToPlanning).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('negeert een onbekende tweede toets van de g-reeks', () => {
    const { actions, cleanup } = setup();
    press({ key: 'g' });
    press({ key: 'z' });
    expect(actions.goToDossiers).not.toHaveBeenCalled();
    expect(actions.goToClients).not.toHaveBeenCalled();
    expect(actions.goToPlanning).not.toHaveBeenCalled();
    cleanup();
  });

  it('laat de g-reeks verlopen na de time-out', () => {
    vi.useFakeTimers();
    const { actions, cleanup } = setup();
    press({ key: 'g' });
    vi.advanceTimersByTime(2000);
    press({ key: 'd' });
    expect(actions.goToDossiers).not.toHaveBeenCalled();
    cleanup();
  });

  it('negeert toetsen in invoervelden', () => {
    const { actions, cleanup } = setup();
    document.body.innerHTML = '<input id="field">';
    press({ key: 'n', ctrlKey: true }, document.getElementById('field')!);
    press({ key: 'g' }, document.getElementById('field')!);
    press({ key: 'd' }, document.getElementById('field')!);
    expect(actions.newDossier).not.toHaveBeenCalled();
    expect(actions.goToDossiers).not.toHaveBeenCalled();
    cleanup();
  });

  it('verwijdert de listener bij cleanup', () => {
    const { actions, cleanup } = setup();
    cleanup();
    press({ key: 'g' });
    press({ key: 'd' });
    expect(actions.goToDossiers).not.toHaveBeenCalled();
  });

  it('negeert een gewone toets zonder reeks', () => {
    const { actions, cleanup } = setup();
    press({ key: 'q' });
    expect(actions.newDossier).not.toHaveBeenCalled();
    expect(actions.saveDossier).not.toHaveBeenCalled();
    cleanup();
  });
});
