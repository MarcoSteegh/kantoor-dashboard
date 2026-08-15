// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { moveKbFocus, isKbMoveKey, isEditableTarget } from '../assets/kb-nav.ts';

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
