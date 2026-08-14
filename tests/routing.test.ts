// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { parseHash, buildHash, isValidMode } from '../assets/routing.ts';

describe('parseHash', () => {
  it('parst mode en tab', () => {
    expect(parseHash('#/dossiers/kanban')).toEqual({ mode: 'dossiers', tab: 'kanban' });
  });

  it('parst zonder voorafgaande slash', () => {
    expect(parseHash('#dossiers/kanban')).toEqual({ mode: 'dossiers', tab: 'kanban' });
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
  });

  it('wijst onbekende modes af', () => {
    expect(isValidMode('onnzin')).toBe(false);
    expect(isValidMode('')).toBe(false);
  });
});
