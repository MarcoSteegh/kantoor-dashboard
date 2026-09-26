// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  parseHash,
  buildHash,
  isValidMode,
  shouldApplyHash,
} from '../assets/routing.ts';

describe('parseHash', () => {
  it('parst mode en tab', () => {
    expect(parseHash('#/dossiers/kanban')).toEqual({
      mode: 'dossiers',
      tab: 'kanban',
    });
  });

  it('parst zonder voorafgaande slash', () => {
    expect(parseHash('#dossiers/kanban')).toEqual({
      mode: 'dossiers',
      tab: 'kanban',
    });
  });

  it('geeft lege waarden bij een kale hash', () => {
    expect(parseHash('')).toEqual({ mode: '', tab: '' });
  });

  it('geeft lege tab als die ontbreekt', () => {
    expect(parseHash('#/planning')).toEqual({ mode: 'planning', tab: '' });
  });
});

describe('buildHash', () => {
  it('bouwt de hash op', () => {
    expect(buildHash('planning', 'clients')).toBe('#/planning/clients');
  });
});

describe('isValidMode', () => {
  it('herkent geldige modes', () => {
    expect(isValidMode('dossiers')).toBe(true);
    expect(isValidMode('planning')).toBe(true);
    expect(isValidMode('dashboard')).toBe(true);
    expect(isValidMode('ai')).toBe(true);
    expect(isValidMode('wwft')).toBe(true);
  });

  it('wijst onbekende modes af', () => {
    expect(isValidMode('onnzin')).toBe(false);
    expect(isValidMode('')).toBe(false);
  });
});

describe('shouldApplyHash', () => {
  it('past de hash toe bij een andere mode', () => {
    expect(shouldApplyHash('planning', 'kanban', 'dossiers', 'kanban')).toBe(
      true,
    );
  });

  it('past de hash toe bij een andere tab binnen dezelfde mode', () => {
    expect(shouldApplyHash('dossiers', 'calendar', 'dossiers', 'kanban')).toBe(
      true,
    );
  });

  it('negeert de echo van onze eigen updateHash (zelfde mode én tab)', () => {
    expect(shouldApplyHash('dossiers', 'kanban', 'dossiers', 'kanban')).toBe(
      false,
    );
    expect(
      shouldApplyHash('mappenstructuur', 'kanban', 'mappenstructuur', 'kanban'),
    ).toBe(false);
  });

  it('negeert ongeldige modes', () => {
    expect(shouldApplyHash('onnzin', 'kanban', 'dossiers', 'kanban')).toBe(
      false,
    );
    expect(shouldApplyHash('', '', 'dossiers', 'kanban')).toBe(false);
  });
});
