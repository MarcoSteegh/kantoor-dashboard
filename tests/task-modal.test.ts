// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'IB'],
  defaultMeta: Object.freeze({
    client: '',
    dossierNumber: '',
    dossierType: 'Advies',
    priority: 'Normaal',
    progress: 0,
    note: '',
  }),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: vi.fn(),
  clearModalGuard: vi.fn(),
}));

vi.mock('../assets/confirm.ts', () => ({
  askConfirm: vi.fn(),
}));

import '../assets/components/task-modal.ts';
import type { KcTaskModal } from '../assets/components/task-modal.ts';
import { store, type Task } from '../assets/store.ts';

function makeModal(): KcTaskModal {
  document.body.innerHTML = '';
  const el = document.createElement('kc-task-modal') as KcTaskModal;
  document.body.appendChild(el);
  return el;
}

function optionValues(el: KcTaskModal): string[] {
  const select = el.querySelector('#dossier-client') as HTMLSelectElement;
  return [...select.options].map((o) => o.value);
}

beforeEach(() => {
  vi.clearAllMocks();
  store.users = [];
  store.tasks = [];
  store.planningClients = [
    { id: 1, name: 'Actief BV', is_active: 1 },
    { id: 2, name: 'Inactief BV', is_active: 0 },
  ];
});

describe('KcTaskModal klantkeuze', () => {
  it('toont alleen actieve klanten bij een nieuwe taak', async () => {
    const el = makeModal();
    await el.updateComplete;
    el.show(null);
    await el.updateComplete;
    const values = optionValues(el);
    expect(values).toContain('Actief BV');
    expect(values).not.toContain('Inactief BV');
  });

  it('behoudt de gedeactiveerde klant bij het bewerken van een bestaande taak', async () => {
    const el = makeModal();
    await el.updateComplete;
    const task = {
      id: 1,
      title: 'Bestaande taak',
      status: 'In voorbereiding',
      deadline: '2026-05-01',
      userId: null,
      notes: '',
      meta: {
        client: 'Inactief BV',
        dossierNumber: '',
        dossierType: 'IB',
        priority: 'Normaal',
        progress: 0,
        note: '',
      },
      user: '',
    } as Task;
    el.show(task);
    await el.updateComplete;
    const select = el.querySelector('#dossier-client') as HTMLSelectElement;
    expect(optionValues(el)).toContain('Inactief BV');
    expect(select.value).toBe('Inactief BV');
  });

  it('laat een eerder gekozen gedeactiveerde klant niet terugkomen bij een nieuwe taak', async () => {
    const el = makeModal();
    await el.updateComplete;
    const task = {
      id: 1,
      title: 'Bestaande taak',
      status: 'In voorbereiding',
      deadline: '2026-05-01',
      userId: null,
      notes: '',
      meta: {
        client: 'Inactief BV',
        dossierNumber: '',
        dossierType: 'IB',
        priority: 'Normaal',
        progress: 0,
        note: '',
      },
      user: '',
    } as Task;
    el.show(task);
    await el.updateComplete;
    el.show(null);
    await el.updateComplete;
    expect(optionValues(el)).not.toContain('Inactief BV');
    expect((el.querySelector('#dossier-client') as HTMLSelectElement).value).toBe('');
  });
});
