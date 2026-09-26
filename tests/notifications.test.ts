// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../assets/render.ts', () => ({
  showNotice: vi.fn(),
}));

import { showNotice } from '../assets/render.ts';
import { store } from '../assets/store.ts';
import type { Task } from '../assets/store.ts';
import { checkDeadlines } from '../assets/notifications.ts';

const mockNotice = vi.mocked(showNotice);

function task(id: number, deadline: string, userId = 1, status = 'open') {
  return { id, title: `Taak ${id}`, status, deadline, userId, notes: '', user: '' } as unknown as Task;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-14T10:00:00'));
  store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
  store.tasks = [];
  mockNotice.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('checkDeadlines', () => {
  it('toont één verlopen-melding en combineert de rest in één toast', () => {
    store.tasks = [
      task(1, '2026-08-01'),
      task(2, '2026-08-14'),
      task(3, '2026-08-15'),
      task(4, '2026-08-18'),
      task(5, '2026-08-19'),
    ];

    checkDeadlines();

    expect(mockNotice).toHaveBeenCalledTimes(2);
    expect(mockNotice).toHaveBeenCalledWith('1 taak verlopen!', 'error');
    expect(mockNotice).toHaveBeenCalledWith('Deadlines: 1 vandaag, 1 morgen, 2 deze week.', 'info');
  });

  it('toont alleen de verlopen-melding zonder verdere deadlines', () => {
    store.tasks = [task(1, '2026-07-20'), task(2, '2026-07-01')];

    checkDeadlines();

    expect(mockNotice).toHaveBeenCalledTimes(1);
    expect(mockNotice).toHaveBeenCalledWith('2 taken verlopen!', 'error');
  });

  it('toont alleen de samenvatting zonder verlopen taken', () => {
    store.tasks = [task(1, '2026-08-14'), task(2, '2026-08-15')];

    checkDeadlines();

    expect(mockNotice).toHaveBeenCalledTimes(1);
    expect(mockNotice).toHaveBeenCalledWith('Deadlines: 1 vandaag, 1 morgen.', 'info');
  });

  it('doet niets zonder taken of deadlines', () => {
    store.tasks = [task(1, '2026-09-01'), task(2, '2026-08-01', 1, 'Afgerond')];

    checkDeadlines();

    expect(mockNotice).not.toHaveBeenCalled();
  });

  it('doet niets zonder ingelogde gebruiker', () => {
    store.currentUser = null;
    store.tasks = [task(1, '2026-08-01')];

    checkDeadlines();

    expect(mockNotice).not.toHaveBeenCalled();
  });

  it('telt alleen taken van de ingelogde gebruiker mee', () => {
    store.tasks = [task(1, '2026-08-01', 1), task(2, '2026-08-01', 2)];

    checkDeadlines();

    expect(mockNotice).toHaveBeenCalledTimes(1);
    expect(mockNotice).toHaveBeenCalledWith('1 taak verlopen!', 'error');
  });
});
