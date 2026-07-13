// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'IB', 'VPB'],
}));

import { store } from '../assets/store.ts';
import {
  fillDossierTypeSelects,
  fillPrioritySelects,
  fillStatusSelects,
  fillUserSelects,
  rebuildReassignSelect,
} from '../assets/selects.ts';

function setupDOM(): void {
  document.body.innerHTML = `
    <select id="task-user"></select>
    <select id="filter-user"></select>
    <select id="remove-user-select"></select>
    <select id="planning-filter-user"></select>
    <select id="filter-type"></select>
    <select id="dossier-type"></select>
    <select id="filter-status"></select>
    <select id="task-status"></select>
    <select id="filter-priority"></select>
    <select id="task-priority"></select>
  `;
}

function optionTexts(selectId: string): string[] {
  return [...document.querySelectorAll(`#${selectId} option`)].map(option => option.textContent || '');
}

function optionValues(selectId: string): string[] {
  return [...document.querySelectorAll(`#${selectId} option`)].map(option => (option as HTMLOptionElement).value);
}

describe('selects', () => {
  beforeEach(() => {
    setupDOM();
    store.users = [
      { id: 2, name: 'Zoe' },
      { id: 1, name: 'Anna' },
      { id: 3, name: 'Bram' },
    ];
  });

  it('fills user selects with sorted users and placeholders', () => {
    fillUserSelects();

    expect(optionTexts('task-user')).toEqual(['Anna', 'Bram', 'Zoe']);
    expect(optionTexts('filter-user')).toEqual(['Alle medewerkers', 'Anna', 'Bram', 'Zoe']);
    expect(optionTexts('remove-user-select')).toEqual(['Kies een medewerker', 'Anna', 'Bram', 'Zoe']);
    expect(optionTexts('planning-filter-user')).toEqual(['Alle medewerkers', 'Anna', 'Bram', 'Zoe']);
  });

  it('keeps previous user selections when those users still exist', () => {
    fillUserSelects();
    (document.getElementById('task-user') as HTMLSelectElement).value = '3';
    (document.getElementById('filter-user') as HTMLSelectElement).value = '1';
    (document.getElementById('remove-user-select') as HTMLSelectElement).value = '2';

    store.users = [
      { id: 3, name: 'Bram' },
      { id: 1, name: 'Anna' },
      { id: 2, name: 'Zoe' },
    ];

    fillUserSelects();

    expect((document.getElementById('task-user') as HTMLSelectElement).value).toBe('3');
    expect((document.getElementById('filter-user') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('remove-user-select') as HTMLSelectElement).value).toBe('2');
  });

  it('resets selections when the previously selected user no longer exists', () => {
    fillUserSelects();
    (document.getElementById('task-user') as HTMLSelectElement).value = '2';
    (document.getElementById('filter-user') as HTMLSelectElement).value = '2';
    (document.getElementById('remove-user-select') as HTMLSelectElement).value = '2';

    store.users = [{ id: 1, name: 'Anna' }];

    fillUserSelects();

    expect((document.getElementById('task-user') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('filter-user') as HTMLSelectElement).value).toBe('');
    expect((document.getElementById('remove-user-select') as HTMLSelectElement).value).toBe('');
  });

  it('rebuilds the reassign select and preserves the current value when possible', () => {
    fillUserSelects();
    const removeSelect = document.getElementById('remove-user-select') as HTMLSelectElement;
    removeSelect.value = '3';

    store.users = [
      { id: 3, name: 'Bram' },
      { id: 4, name: 'Chris' },
    ];

    rebuildReassignSelect();

    expect(optionTexts('remove-user-select')).toEqual(['Kies een medewerker', 'Bram', 'Chris']);
    expect(removeSelect.value).toBe('3');
  });

  it('fills dossier type, status and priority selects with placeholders where expected', () => {
    fillDossierTypeSelects();
    fillStatusSelects();
    fillPrioritySelects();

    expect(optionValues('filter-type')).toEqual(['', 'Advies', 'IB', 'VPB']);
    expect(optionTexts('filter-type')).toEqual(['Alle types', 'Advies', 'IB', 'VPB']);
    expect(optionValues('dossier-type')).toEqual(['Advies', 'IB', 'VPB']);

    expect(optionValues('filter-status')).toEqual(['', 'In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond']);
    expect(optionTexts('filter-status')[0]).toBe('Alle statussen');
    expect(optionValues('task-status')).toEqual(['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond']);

    expect(optionValues('filter-priority')).toEqual(['', 'Hoog', 'Normaal', 'Laag']);
    expect(optionTexts('filter-priority')[0]).toBe('Alle prioriteiten');
    expect(optionValues('task-priority')).toEqual(['Hoog', 'Normaal', 'Laag']);
  });
});