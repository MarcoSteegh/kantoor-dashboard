import { describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: [],
  PRIORITIES: [],
  dossierTypes: [],
  configReady: Promise.resolve(),
}));

import { nextBirthday, isLeapYear } from '../assets/utils.ts';

describe('isLeapYear', () => {
  it('herkent schrikkeljaren', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2000)).toBe(true); // deelbaar door 400
    expect(isLeapYear(1900)).toBe(false); // deelbaar door 100 maar niet 400
    expect(isLeapYear(2025)).toBe(false);
  });
});

describe('nextBirthday', () => {
  it('geeft vandaag bij een verjaardag die nog moet komen dit jaar', () => {
    const next = nextBirthday('1990-08-14', new Date(2026, 7, 14, 10, 0, 0));
    expect(next.getFullYear()).toBe(2026);
    expect(next.getMonth()).toBe(7);
    expect(next.getDate()).toBe(14);
  });

  it('verschuift naar het volgende jaar als de verjaardag al geweest is', () => {
    const next = nextBirthday('1990-08-14', new Date(2026, 7, 15));
    expect(next.getFullYear()).toBe(2027);
    expect(next.getMonth()).toBe(7);
    expect(next.getDate()).toBe(14);
  });

  it('geeft een verjaardag later dit jaar na de jaarwisseling', () => {
    const next = nextBirthday('1990-08-14', new Date(2026, 0, 1));
    expect(next.getFullYear()).toBe(2026);
  });

  it('geeft 28 februari voor een 29-februari-klant in een schrikkel-vrij jaar', () => {
    const next = nextBirthday('1990-02-29', new Date(2026, 1, 28));
    expect(next.getFullYear()).toBe(2026);
    expect(next.getMonth()).toBe(1);
    expect(next.getDate()).toBe(28);
  });

  it('geeft 29 februari in een schrikkeljaar', () => {
    const next = nextBirthday('1990-02-29', new Date(2028, 1, 28));
    expect(next.getFullYear()).toBe(2028);
    expect(next.getMonth()).toBe(1);
    expect(next.getDate()).toBe(29);
  });

  it('verschuift naar 28 februari van het volgende schrikkel-vrije jaar', () => {
    const next = nextBirthday('1990-02-29', new Date(2028, 2, 1));
    expect(next.getFullYear()).toBe(2029);
    expect(next.getDate()).toBe(28);
  });

  it('gaat in schrikkel-vrije jaren nooit door naar 1 maart', () => {
    const next = nextBirthday('1990-02-29', new Date(2026, 0, 1));
    expect(next.getDate()).toBe(28);
    expect(next.getMonth()).toBe(1);
  });
});