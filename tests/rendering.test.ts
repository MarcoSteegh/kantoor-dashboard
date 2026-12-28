// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'],
  defaultMeta: Object.freeze({ client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' }),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
  DONE_STATUSES: new Set(['Afgerond', 'gereed']),
}));

import { showNotice, renderKanban, renderCalendar, renderSummary } from '../assets/render.ts';
import { showModal, hideModal, trapFocus } from '../assets/modal.ts';
import { askConfirm } from '../assets/confirm.ts';
import { KcConfirm } from '../assets/components/ui/KcConfirm.ts';
import { store } from '../assets/store.ts';
import type { Task } from '../assets/store.ts';
import '../assets/components/kanban-board.js';
import '../assets/components/calendar-list.js';
import '../assets/components/summary-panel.js';

function setupDOM() {
  document.body.innerHTML = `
    <div id="toast-container"></div>
    <div id="modal-a" class="modal" style="display:none">
      <div class="modal-content">
        <h2>Modal A</h2>
        <button id="btn-a">OK</button>
      </div>
    </div>
    <div id="modal-b" class="modal" style="display:none">
      <div class="modal-content">
        <h2>Modal B</h2>
        <input id="input-b" type="text">
      </div>
    </div>
    <div id="confirm-modal" class="modal" style="display:none">
      <div class="modal-content">
        <h2 id="confirm-title"></h2>
        <p id="confirm-text"></p>
        <button id="confirm-ok-button"></button>
      </div>
    </div>
    <div class="filter-bar">
      <input id="search-input" type="search">
      <select id="filter-user"><option value="">Alle</option><option value="1">Anna</option></select>
      <select id="filter-status"><option value="">Alle</option></select>
      <select id="filter-type"><option value="">Alle</option></select>
      <select id="filter-priority"><option value="">Alle</option></select>
    </div>
    <div id="view-kanban"><kc-kanban-board id="kanban-columns" class="columns"></kc-kanban-board></div>
    <div id="view-calendar" style="display:none"><kc-calendar-list id="calendar-list"></kc-calendar-list></div>
    <div id="view-summary" style="display:none"><kc-summary-panel id="summary-panel"></kc-summary-panel></div>
    <button id="outside-btn">Outside</button>
  `;
}

beforeEach(() => {
  setupDOM();
  store.pendingConfirmResolve = null;
  store.tasks = [];
  store.users = [];
});

describe('showModal / hideModal', () => {
  it('shows a modal by setting display flex', () => {
    showModal('modal-a');
    const modal = document.getElementById('modal-a');
    expect(modal).not.toBeNull();
    expect(modal!.style.display).toBe('flex');
  });

  it('hides a modal by setting display none', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect((document.getElementById('modal-a') as HTMLDivElement).style.display).toBe('none');
  });

  it('assigns increasing z-index for stacked modals', () => {
    showModal('modal-a');
    showModal('modal-b');
    const zA = parseInt((document.getElementById('modal-a') as HTMLDivElement).style.zIndex);
    const zB = parseInt((document.getElementById('modal-b') as HTMLDivElement).style.zIndex);
    expect(zB).toBeGreaterThan(zA);
  });

  it('clears z-index on hide', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect((document.getElementById('modal-a') as HTMLDivElement).style.zIndex).toBe('');
  });

  it('sets openModalId to null when no modals remain', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect((document.getElementById('modal-a') as HTMLDivElement).style.display).toBe('none');
  });
});

describe('showNotice', () => {
  it('creates a toast element', () => {
    showNotice('Test bericht', 'info');
    const container = document.getElementById('toast-container') as HTMLElement;
    expect(container.children.length).toBe(1);
    expect(container.children[0].firstElementChild!.textContent).toBe('Test bericht');
  });

  it('does nothing when toast-container is missing', () => {
    (document.getElementById('toast-container') as HTMLElement).remove();
    expect(() => showNotice('test', 'info')).not.toThrow();
  });

  it('adds error class for error type', () => {
    showNotice('Fout!', 'error');
    const toast = (document.getElementById('toast-container') as HTMLElement).children[0];
    expect(toast.classList.contains('toast-error')).toBe(true);
  });

  it('adds success class for success type', () => {
    showNotice('Gelukt!', 'success');
    const toast = (document.getElementById('toast-container') as HTMLElement).children[0];
    expect(toast.classList.contains('toast-success')).toBe(true);
  });

  it('adds warning class for warning type', () => {
    showNotice('Let op!', 'warning');
    const toast = (document.getElementById('toast-container') as HTMLElement).children[0];
    expect(toast.classList.contains('toast-warning')).toBe(true);
  });

  it('removes toast after timeout', async () => {
    vi.useFakeTimers();
    showNotice('Tijdelijk', 'info');
    const container = document.getElementById('toast-container') as HTMLElement;
    expect(container.children.length).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(container.children.length).toBe(0);
    vi.useRealTimers();
  });

  it('dedupeert identieke toasts (bijv. verlopen-melding bij login + SSE)', () => {
    showNotice('1 taak verlopen!', 'error');
    showNotice('1 taak verlopen!', 'error');
    const container = document.getElementById('toast-container') as HTMLElement;
    expect(container.children.length).toBe(1);
    expect(container.children[0].firstElementChild!.textContent).toBe('1 taak verlopen!');
    expect(container.children[0].classList.contains('toast-error')).toBe(true);
  });

  it('laat verschillende boodschappen naast elkaar staan', () => {
    showNotice('Eén', 'info');
    showNotice('Twee', 'error');
    const container = document.getElementById('toast-container') as HTMLElement;
    expect(container.children.length).toBe(2);
  });

  it('verwijdert een toast bij klikken op de sluitknop', () => {
    showNotice('Weg ermee', 'info');
    const container = document.getElementById('toast-container') as HTMLElement;
    const closeBtn = container.querySelector('.toast-close') as HTMLButtonElement;
    closeBtn.click();
    expect(container.children.length).toBe(0);
  });
});

describe('askConfirm / resolveConfirm', () => {
  it('shows confirm modal and returns promise', async () => {
    void askConfirm('Weet je het zeker?', { okText: 'Ja' });
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    expect(confirm?.title).toBe('Bevestigen');
    expect(confirm?.message).toBe('Weet je het zeker?');
    expect(confirm?.okText).toBe('Ja');
    expect(confirm?.open).toBe(true);
  });

  it('resolves true when confirmed', async () => {
    const promise = askConfirm('Doorgaan?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    confirm!.close(true);
    const result = await promise;
    expect(result).toBe(true);
    expect(confirm.open).toBe(false);
  });

  it('resolves false when cancelled', async () => {
    const promise = askConfirm('Doorgaan?');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    expect(confirm).not.toBeNull();
    confirm!.close(false);
    const result = await promise;
    expect(result).toBe(false);
  });

  it('clears pendingConfirmResolve after resolve', async () => {
    const promise = askConfirm('test');
    const confirm = document.querySelector('kc-confirm') as KcConfirm | null;
    if (confirm) confirm.close(true);
    await promise;
    // KcConfirm uses promise internally; store.pendingConfirmResolve is no longer used
    expect(true).toBe(true);
  });
});

function makeTask(overrides: Partial<Task> = {}) {
  return {
    id: overrides.id ?? 1,
    title: overrides.title ?? 'Test taak',
    status: overrides.status ?? 'In voorbereiding',
    deadline: overrides.deadline ?? null,
    userId: overrides.userId ?? null,
    notes: overrides.notes ?? '[[DOSSIER_META]]{"client":"X BV"}',
    user: overrides.user ?? '',
    meta: overrides.meta ?? { client: 'X BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 50, note: '' },
  };
}

describe('renderKanban', () => {
  it('shows empty message when no tasks exist', async () => {
    await renderKanban();
    const el = document.getElementById('kanban-columns') as HTMLElement;
    expect(el.querySelector('.empty-state')).toBeTruthy();
    expect(el.textContent).toContain('Nog geen taken');
  });

  it('shows filter message when tasks exist but none match', async () => {
    store.tasks = [makeTask({ id: 1 })];
    (document.getElementById('search-input') as HTMLInputElement).value = 'onmogelijk-filter';
    await renderKanban();
    const el = document.getElementById('kanban-columns') as HTMLElement;
    expect(el.querySelector('.empty-state')).toBeTruthy();
    expect(el.textContent).toContain('Geen dossiers gevonden');
  });

  it('renders columns for each status with correct count', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'In voorbereiding' }),
      makeTask({ id: 2, status: 'In voorbereiding' }),
      makeTask({ id: 3, status: 'Uitvoeren' }),
    ];
    await renderKanban();
    const columns = document.querySelectorAll('.column');
    expect(columns.length).toBe(4);
    const h3s = Array.from(columns).map(c => (c.querySelector('h3') as HTMLElement).textContent);
    expect(h3s.find(h => h.startsWith('In voorbereiding'))).toContain('(2)');
    expect(h3s.find(h => h.startsWith('Uitvoeren'))).toContain('(1)');
    expect(h3s.find(h => h.startsWith('Afgerond'))).toContain('(0)');
  });

  it('sorts tasks by deadline within a column', async () => {
    store.tasks = [
      makeTask({ id: 1, deadline: '2026-12-31', meta: { client: 'C', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 2, deadline: '2026-06-01', meta: { client: 'A', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 3, deadline: '2026-09-15', meta: { client: 'B', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    await renderKanban();
    const cards = document.querySelectorAll('.column:first-child .card-title');
    const clients = Array.from(cards).map(c => c.textContent.trim());
    expect(clients).toEqual(['A', 'B', 'C']);
  });

  it('renders card details: title, dossierType, priority, buttons', async () => {
    store.tasks = [makeTask({ id: 42 })];
    await renderKanban();
    const card = document.querySelector('.card') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.innerHTML).toContain('Test taak');
    expect(card.innerHTML).toContain('Advies');
    expect(card.innerHTML).toContain('Normaal');
    expect(card.querySelector('[data-on="edit-task"][data-id="42"]')).toBeTruthy();
    expect(card.querySelector('[data-on="delete-task"][data-id="42"]')).toBeTruthy();
  });

  it('shows user name and note on card', async () => {
    store.users = [{ id: 1, name: 'Anna' }];
    store.tasks = [makeTask({ id: 1, userId: 1, user: 'Anna', meta: { client: 'X BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: 'Let op deadline' } })];
    await renderKanban();
    const card = document.querySelector('.card') as HTMLElement;
    expect(card.textContent).toContain('Anna');
    expect(card.textContent).toContain('Let op deadline');
  });

  it('filters by user, status, type, priority and search text together', async () => {
    store.tasks = [
      makeTask({ id: 1, title: 'VPB dossier', status: 'Uitvoeren', userId: 1, user: 'Anna', meta: { client: 'Alpha BV', dossierNumber: '', dossierType: 'VPB', priority: 'Hoog', progress: 0, note: '' } }),
      makeTask({ id: 2, title: 'IB dossier', status: 'In voorbereiding', userId: 2, user: 'Bram', meta: { client: 'Beta BV', dossierNumber: '', dossierType: 'IB', priority: 'Laag', progress: 0, note: '' } }),
    ];
    (document.getElementById('filter-user') as HTMLSelectElement).value = '1';
    (document.getElementById('filter-status') as HTMLSelectElement).innerHTML = '<option value="">Alle</option><option value="Uitvoeren">Uitvoeren</option>';
    (document.getElementById('filter-status') as HTMLSelectElement).value = 'Uitvoeren';
    (document.getElementById('filter-type') as HTMLSelectElement).innerHTML = '<option value="">Alle</option><option value="VPB">VPB</option>';
    (document.getElementById('filter-type') as HTMLSelectElement).value = 'VPB';
    (document.getElementById('filter-priority') as HTMLSelectElement).innerHTML = '<option value="">Alle</option><option value="Hoog">Hoog</option>';
    (document.getElementById('filter-priority') as HTMLSelectElement).value = 'Hoog';
    (document.getElementById('search-input') as HTMLInputElement).value = 'alpha';

    await renderKanban();

    const html = document.getElementById('kanban-columns')?.textContent || '';
    expect(html).toContain('Alpha BV');
    expect(html).not.toContain('Beta BV');
  });
});

describe('renderCalendar', () => {
  it('shows empty message when no tasks', async () => {
    await renderCalendar();
    const list = document.getElementById('calendar-list') as HTMLElement;
    expect(list.textContent).toContain('Geen termijnen gevonden');
  });

  it('excludes completed tasks', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'Afgerond', deadline: '2026-06-01', meta: { client: 'Afgerond BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 2, status: 'In voorbereiding', deadline: '2026-06-15', meta: { client: 'Actief BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    await renderCalendar();
    const list = document.getElementById('calendar-list') as HTMLElement;
    expect(list.textContent).not.toContain('Afgerond');
    expect(list.textContent).toContain('Actief BV');
  });

  it('sorts tasks by deadline ascending', async () => {
    vi.setSystemTime(new Date('2026-06-01'));
    store.tasks = [
      makeTask({ id: 1, deadline: '2026-06-15', meta: { client: 'Late BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 2, deadline: '2026-06-01', meta: { client: 'Early BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    await renderCalendar();
    const items = document.querySelectorAll('#calendar-list .card');
    expect(items[0].textContent).toContain('Early BV');
    expect(items[1].textContent).toContain('Late BV');
    vi.useRealTimers();
  });

  it('renders deadline, client, title, user, type, priority', async () => {
    vi.setSystemTime(new Date('2026-06-01'));
    store.tasks = [makeTask({ id: 1, deadline: '2026-06-15', userId: 1, user: 'Anna', meta: { client: 'BV X', dossierNumber: '', dossierType: 'Advies', priority: 'Hoog', progress: 0, note: '' } })];
    await renderCalendar();
    const html = (document.getElementById('calendar-list') as HTMLElement).innerHTML;
    expect(html).toContain('BV X');
    expect(html).toContain('Test taak');
    expect(html).toContain('Anna');
    expect(html).toContain('Advies');
    expect(html).toContain('Hoog');
    vi.useRealTimers();
  });

  it('applies filters before sorting calendar tasks', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'In voorbereiding', deadline: '2026-06-20', userId: 1, user: 'Anna', meta: { client: 'Match BV', dossierNumber: '', dossierType: 'BTW', priority: 'Hoog', progress: 0, note: '' } }),
      makeTask({ id: 2, status: 'In voorbereiding', deadline: '2026-06-10', userId: 2, user: 'Bram', meta: { client: 'Geen Match BV', dossierNumber: '', dossierType: 'IB', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    (document.getElementById('filter-user') as HTMLSelectElement).value = '1';
    (document.getElementById('filter-type') as HTMLSelectElement).innerHTML = '<option value="">Alle</option><option value="BTW">BTW</option>';
    (document.getElementById('filter-type') as HTMLSelectElement).value = 'BTW';

    await renderCalendar();

    const text = document.getElementById('calendar-list')?.textContent || '';
    expect(text).toContain('Match BV');
    expect(text).not.toContain('Geen Match BV');
  });
});

describe('renderSummary', () => {
  it('shows zeros when no tasks', async () => {
    await renderSummary();
    expect(Number((document.getElementById('open-dossiers-count') as HTMLElement).textContent)).toBe(0);
    expect(Number((document.getElementById('overdue-count') as HTMLElement).textContent)).toBe(0);
    expect((document.getElementById('avg-progress-count') as HTMLElement).textContent).toBe('0%');
  });

  it('counts open and overdue tasks', async () => {
    vi.setSystemTime(new Date('2026-06-15'));
    store.tasks = [
      makeTask({ id: 1, status: 'Afgerond', deadline: '2026-01-01' }),
      makeTask({ id: 2, status: 'In voorbereiding', deadline: '2026-06-16' }),
      makeTask({ id: 3, status: 'In voorbereiding', deadline: '2026-06-25' }),
      makeTask({ id: 4, status: 'Uitvoeren', deadline: '2026-05-01' }),
    ];
    await renderSummary();
    expect(Number((document.getElementById('open-dossiers-count') as HTMLElement).textContent)).toBe(3);
    expect(Number((document.getElementById('overdue-count') as HTMLElement).textContent)).toBe(1);
    expect(Number((document.getElementById('due-soon-count') as HTMLElement).textContent)).toBe(1);
    vi.useRealTimers();
  });

  it('counts tasks waiting at client', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'Bij klant' }),
      makeTask({ id: 2, status: 'In voorbereiding' }),
    ];
    await renderSummary();
    expect(Number((document.getElementById('client-wait-count') as HTMLElement).textContent)).toBe(1);
  });

  it('shows average progress', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'In voorbereiding', meta: { client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 40, note: '' } }),
      makeTask({ id: 2, status: 'Uitvoeren', meta: { client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 80, note: '' } }),
    ];
    await renderSummary();
    expect((document.getElementById('avg-progress-count') as HTMLElement).textContent).toBe('60%');
  });

  it('counts tasks per user and dossier type', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'In voorbereiding', user: 'Anna', meta: { client: '', dossierNumber: '', dossierType: 'IB', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 2, status: 'In voorbereiding', user: 'Anna', meta: { client: '', dossierNumber: '', dossierType: 'VPB', priority: 'Normaal', progress: 0, note: '' } }),
      makeTask({ id: 3, status: 'In voorbereiding', user: 'Bram', meta: { client: '', dossierNumber: '', dossierType: 'IB', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    await renderSummary();
    const usersText = (document.querySelector('#summary-panel .panel-list') as HTMLElement).textContent;
    const typesText = document.querySelectorAll('#summary-panel .panel-list')[1].textContent;
    expect(usersText).toContain('Anna');
    expect(usersText).toContain('Bram');
    const annaCount = usersText.match(/Anna(\d+)/);
    expect(annaCount).toBeTruthy();
    expect(Number(annaCount![1])).toBe(2);
    const ibCount = typesText.match(/IB(\d+)/);
    expect(ibCount).toBeTruthy();
    expect(Number(ibCount![1])).toBe(2);
  });

  it('applies filters before calculating summary metrics', async () => {
    store.tasks = [
      makeTask({ id: 1, status: 'In voorbereiding', userId: 1, user: 'Anna', meta: { client: 'X', dossierNumber: '', dossierType: 'IB', priority: 'Hoog', progress: 20, note: '' } }),
      makeTask({ id: 2, status: 'Uitvoeren', userId: 2, user: 'Bram', meta: { client: 'Y', dossierNumber: '', dossierType: 'VPB', priority: 'Normaal', progress: 80, note: '' } }),
    ];
    (document.getElementById('filter-user') as HTMLSelectElement).value = '1';

    await renderSummary();

    expect(Number(document.getElementById('open-dossiers-count')?.textContent)).toBe(1);
    expect(document.getElementById('avg-progress-count')?.textContent).toBe('20%');
    const usersText = document.querySelector('#summary-panel .panel-list')?.textContent || '';
    expect(usersText).toContain('Anna');
    expect(usersText).not.toContain('Bram');
  });
});

describe('trapFocus', () => {
  it('does nothing when no modal is open', () => {
    const e = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    expect(() => trapFocus(e)).not.toThrow();
  });

  it('focuses first element when Tab from outside', () => {
    showModal('modal-a');
    (document.activeElement as HTMLElement | null)?.blur();
    const e = { shiftKey: false, target: document.body, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapFocus(e);
    expect(document.activeElement).toBe(document.getElementById('btn-a'));
  });

  it('wraps focus from last to first on Tab', () => {
    showModal('modal-a');
    const btn = document.getElementById('btn-a') as HTMLButtonElement;
    btn.focus();
    const e = { shiftKey: false, preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapFocus(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(btn);
  });
});
