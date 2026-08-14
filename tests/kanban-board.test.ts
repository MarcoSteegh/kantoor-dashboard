// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'],
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: vi.fn(),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

vi.mock('../assets/app.ts', () => ({
  refreshViews: vi.fn(),
  refreshAll: vi.fn(),
}));

import { KcKanbanBoard } from '../assets/components/kanban-board.ts';
import { store } from '../assets/store.ts';
import { apiRequest } from '../assets/api.ts';
import { showNotice } from '../assets/render.ts';
import { refreshViews } from '../assets/app.ts';

const mockApi = vi.mocked(apiRequest);
const mockNotice = vi.mocked(showNotice);

function task(overrides: any = {}) {
  return {
    id: overrides.id ?? 1,
    title: overrides.title ?? 'Test taak',
    status: overrides.status ?? 'In voorbereiding',
    deadline: overrides.deadline ?? null,
    userId: overrides.userId ?? null,
    notes: overrides.notes ?? '',
    user: overrides.user ?? '',
    meta: overrides.meta ?? { client: 'X BV', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' },
  };
}

function makeBoard() {
  document.body.innerHTML = '';
  const el = new KcKanbanBoard();
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  store.tasks = [];
  vi.clearAllMocks();
});

describe('render', () => {
  it('toont lege-boodschap zonder taken en zonder store-taken', async () => {
    const el = makeBoard();
    await el.updateComplete;
    expect(el.textContent).toContain('Nog geen taken');
  });

  it('toont filterboodschap als er wel store-taken zijn maar geen resultaten', async () => {
    store.tasks = [task({ id: 1 })];
    const el = makeBoard();
    await el.updateComplete;
    expect(el.textContent).toContain('Geen dossiers gevonden');
  });

  it('rendert kolommen met tellingen en kaartdetails', async () => {
    const el = makeBoard();
    el.tasks = [task({ id: 2, status: 'Uitvoeren' })];
    await el.updateComplete;
    const columns = el.querySelectorAll('.column');
    expect(columns.length).toBe(4);
    expect(el.textContent).toContain('Uitvoeren (1)');
    expect(el.textContent).toContain('X BV');
    expect(el.textContent).toContain('Advies');
    expect(el.textContent).toContain('Normaal');
    expect(el.querySelector('[data-on="edit-task"][data-id="2"]')).toBeTruthy();
    expect(el.querySelector('[data-on="delete-task"][data-id="2"]')).toBeTruthy();
  });

  it('sorteert taken binnen een kolom op deadline', async () => {
    const el = makeBoard();
    el.tasks = [
      task({ id: 1, deadline: '2026-12-31', meta: { client: 'C', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      task({ id: 2, deadline: '2026-06-01', meta: { client: 'A', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
      task({ id: 3, deadline: null, meta: { client: 'B', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    await el.updateComplete;
    const titles = Array.from(el.querySelectorAll('.column:first-child .card-title')).map(c => c.textContent.trim());
    expect(titles).toEqual(['B', 'A', 'C']);
  });

  it('toont dossiernummer en statusselect met alle statussen', async () => {
    const el = makeBoard();
    el.tasks = [task({ id: 1, meta: { client: 'X', dossierNumber: '2026-001', dossierType: 'IB', priority: 'Hoog', progress: 0, note: '' } })];
    await el.updateComplete;
    expect(el.textContent).toContain('2026-001');
    const select = el.querySelector('.card-status-select') as HTMLSelectElement;
    expect(select.options.length).toBe(4);
    expect(select.value).toBe('In voorbereiding');
  });
});

describe('statuswijziging', () => {
  it('roept apiRequest met juiste data en ververst de weergave', async () => {
    mockApi.mockResolvedValue({ ok: true });
    const el = makeBoard();
    store.tasks = [task({ id: 1, status: 'In voorbereiding' })];
    await el._changeStatus(1, 'Uitvoeren');
    expect(store.tasks[0].status).toBe('Uitvoeren');
    expect(mockApi).toHaveBeenCalledWith('PUT', '/kantoor-dashboard/api/tasks.php?id=1', {
      title: 'Test taak', status: 'Uitvoeren', deadline: null, user_id: null, notes: '',
    });
    expect(refreshViews).toHaveBeenCalled();
  });

  it('doet niets voor een onbekende taak of gelijke status', async () => {
    const el = makeBoard();
    await el._changeStatus(999, 'Uitvoeren');
    expect(mockApi).not.toHaveBeenCalled();
    store.tasks = [task({ id: 1, status: 'Uitvoeren' })];
    await el._changeStatus(1, 'Uitvoeren');
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('draait de status terug bij een fout en toont een melding', async () => {
    mockApi.mockRejectedValue(new Error('kapot'));
    const el = makeBoard();
    store.tasks = [task({ id: 1, status: 'In voorbereiding' })];
    await el._changeStatus(1, 'Uitvoeren');
    expect(store.tasks[0].status).toBe('In voorbereiding');
    expect(refreshViews).toHaveBeenCalled();
    expect(mockNotice).toHaveBeenCalledWith('Fout bij status wijzigen: kapot', 'error');
  });

  it('_onStatusChange wijzigt de status via de select', async () => {
    mockApi.mockResolvedValue({ ok: true });
    const el = makeBoard();
    store.tasks = [task({ id: 1, status: 'In voorbereiding' })];
    const select = document.createElement('select');
    select.innerHTML = '<option value="Uitvoeren">Uitvoeren</option>';
    select.value = 'Uitvoeren';
    await el._onStatusChange({ currentTarget: select } as unknown as Event, store.tasks[0]);
    expect(mockApi).toHaveBeenCalled();
    expect(select.disabled).toBe(false);
  });

  it('_onStatusChange negeert een ongewijzigde status', async () => {
    const el = makeBoard();
    store.tasks = [task({ id: 1, status: 'Uitvoeren' })];
    const select = document.createElement('select');
    select.innerHTML = '<option value="Uitvoeren">Uitvoeren</option>';
    select.value = 'Uitvoeren';
    await el._onStatusChange({ currentTarget: select } as unknown as Event, store.tasks[0]);
    expect(mockApi).not.toHaveBeenCalled();
  });
});

describe('drag en drop', () => {
  it('zet task-id in de datatransfer en markeert de kaart', () => {
    const el = makeBoard();
    const card = document.createElement('div');
    const dataTransfer = { setData: vi.fn() };
    el._onDragStart({ dataTransfer, currentTarget: card } as unknown as DragEvent, 42);
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '42');
    expect(card.classList.contains('dragging')).toBe(true);
  });

  it('verwijdert de drag-markering bij dragend', () => {
    const el = makeBoard();
    const card = document.createElement('div');
    card.classList.add('dragging');
    el._onDragEnd({ currentTarget: card } as unknown as DragEvent);
    expect(card.classList.contains('dragging')).toBe(false);
  });

  it('verwerkt een drop door de status te wijzigen', async () => {
    mockApi.mockResolvedValue({ ok: true });
    const el = makeBoard();
    store.tasks = [task({ id: 7, status: 'In voorbereiding' })];
    const col = document.createElement('div');
    const dataTransfer = { getData: vi.fn().mockReturnValue('7') };
    const preventDefault = vi.fn();
    await el._onDrop({ dataTransfer, currentTarget: col, preventDefault } as unknown as DragEvent, 'Afgerond');
    expect(preventDefault).toHaveBeenCalled();
    expect(col.classList.contains('drag-over')).toBe(false);
    expect(store.tasks[0].status).toBe('Afgerond');
  });
});
