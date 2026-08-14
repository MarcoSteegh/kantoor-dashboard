// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { saveTabFilters, applyTabFilters, clearTabFilters } from '../assets/tab-filters.ts';

function setFilterDom(): void {
  document.body.innerHTML = `
    <select id="filter-user"><option value="">Alle</option><option value="2">Anna</option></select>
    <select id="filter-status"><option value="">Alle statussen</option><option value="bezig">Bezig</option><option value="open">Open</option><option value="gereed">Gereed</option></select>
    <select id="filter-type"><option value="">Alle</option><option value="ib">IB</option></select>
    <select id="filter-priority"><option value="">Alle</option><option value="hoog">Hoog</option></select>
    <input id="search-input">
  `;
}

function value(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value;
}

function setValue(id: string, v: string): void {
  (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value = v;
}

beforeEach(() => {
  setFilterDom();
  clearTabFilters();
  setValue('filter-user', '');
  setValue('filter-status', '');
  setValue('filter-type', '');
  setValue('filter-priority', '');
  setValue('search-input', '');
});

describe('tab-filters', () => {
  it('bewaart de filters per tab', () => {
    setValue('filter-user', '2');
    setValue('filter-status', 'bezig');
    setValue('search-input', 'Brouwer');
    saveTabFilters('kanban');
    setValue('filter-user', '');
    setValue('filter-status', '');
    setValue('search-input', '');
    applyTabFilters('kanban');
    expect(value('filter-user')).toBe('2');
    expect(value('filter-status')).toBe('bezig');
    expect(value('search-input')).toBe('Brouwer');
  });

  it('bewaart filters onafhankelijk per tab', () => {
    setValue('filter-status', 'bezig');
    saveTabFilters('kanban');
    setValue('filter-status', 'open');
    saveTabFilters('calendar');
    applyTabFilters('kanban');
    expect(value('filter-status')).toBe('bezig');
    applyTabFilters('calendar');
    expect(value('filter-status')).toBe('open');
  });

  it('past niets toe als er geen filters zijn opgeslagen', () => {
    setValue('search-input', 'blijf staan');
    applyTabFilters('calendar');
    expect(value('search-input')).toBe('blijf staan');
  });

  it('doet niets voor niet-dossiers tabs', () => {
    setValue('filter-status', 'bezig');
    saveTabFilters('planning');
    setValue('filter-status', '');
    applyTabFilters('planning');
    expect(value('filter-status')).toBe('');
  });

  it('overschrijft eerdere filters bij opnieuw opslaan', () => {
    setValue('filter-status', 'bezig');
    saveTabFilters('kanban');
    setValue('filter-status', 'gereed');
    saveTabFilters('kanban');
    applyTabFilters('kanban');
    expect(value('filter-status')).toBe('gereed');
  });
});
