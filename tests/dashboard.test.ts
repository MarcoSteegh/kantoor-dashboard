// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  PLANNING_TYPE_CFG: {},
  DONE_STATUSES: new Set(['Afgerond', 'gereed']),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

import { store } from '../assets/store.ts';
import type { Task, Client, PlanningItem } from '../assets/store.ts';
import { renderDashboard, refreshDashboardNews, startNewsPolling, stopNewsPolling, toggleNewsExpanded } from '../assets/dashboard.ts';
import { apiRequest } from '../assets/api.ts';

function isoUTC(d: Date): string {
  return d.toISOString().split('T')[0];
}

beforeEach(() => {
  document.body.innerHTML = '<div id="dashboard-panel"></div>';
  store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
  store.tasks = [];
  store.news = [];
  store.planningClients = [];
  store.planningItems = [];
  stopNewsPolling();
});

describe('renderDashboard', () => {
  it('toont taken vandaag met klikbare rijen', () => {
    store.tasks = [{ id: 5, title: 'Aangifte indienen', status: 'open', deadline: isoUTC(new Date()), userId: 1, notes: '', user: 'Marco' } as unknown as Task];
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain('Mijn taken vandaag');
    expect(html).toContain('Aangifte indienen');
    expect(html).toContain('data-on="edit-task"');
    expect(html).toContain('data-id="5"');
  });

  it('toont verlopen en komende deadlines met badges', () => {
    const past = new Date();
    past.setDate(past.getDate() - 3);
    const future = new Date();
    future.setDate(future.getDate() + 3);
    store.tasks = [
      { id: 1, title: 'Te laat', status: 'open', deadline: isoUTC(past), userId: 1, notes: '', user: 'Marco' } as unknown as Task,
      { id: 2, title: 'Binnenkort', status: 'bezig', deadline: isoUTC(future), userId: 1, notes: '', user: 'Marco' } as unknown as Task,
    ];
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain('Verlopen taken');
    expect(html).toContain('Komende taken (7 dagen)');
    expect(html).toContain('Te laat');
    expect(html).toContain('Binnenkort');
  });

  it('toont verjaardagen deze week', () => {
    const today = new Date();
    const mmdd = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const birthdate = `1960-${mmdd}`;
    store.planningClients = [{ id: 1, name: 'Janssen', type: 'person', birthdate } as unknown as Client];
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain('Verjaardagen deze week');
    expect(html).toContain('🎂');
    expect(html).toContain('Janssen');
  });

  it('toont planning-statistieken voor het huidige jaar', () => {
    const year = new Date().getFullYear();
    store.planningItems = [
      { id: 1, year, status: 'open', type: 'ib', typeCode: 'IB' } as unknown as PlanningItem,
      { id: 2, year, status: 'bezig', type: 'jaarrekening', typeCode: 'JRK' } as unknown as PlanningItem,
      { id: 3, year, status: 'open', type: 'vpb', typeCode: 'VPB' } as unknown as PlanningItem,
      { id: 4, year: year - 1, status: 'open', type: 'ib', typeCode: 'IB' } as unknown as PlanningItem,
    ];
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain(`Planning ${year}`);
    expect(html).toContain('>2</span>');
    expect(html).toContain('Totaal');
  });

  it('maakt de kaarten aanklikbaar via data-on', () => {
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html.match(/data-on="dashboard-tasks"/g)?.length).toBe(3);
    expect(html).toContain('data-on="dashboard-clients"');
    expect(html).toContain('data-on="dashboard-planning"');
    expect(html).toContain('dash-card-link');
  });

  it('toont empty states zonder data', () => {
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain('Geen taken met deadline vandaag.');
    expect(html).toContain('Geen verlopen taken.');
    expect(html).toContain('Geen taken in de komende 7 dagen.');
    expect(html).toContain('Geen verjaardagen deze week.');
  });

  it('doet niets zonder dashboard-panel', () => {
    document.body.innerHTML = '';
    expect(() => renderDashboard()).not.toThrow();
  });
});

describe('Nieuw voor jou', () => {
  it('toont toegewezen taken en planning met badge', () => {
    store.news = [
      { kind: 'task', id: 7, title: 'Aangifte controleren', deadline: isoUTC(new Date()), status: 'open' },
      { kind: 'planning', id: 9, type: 'ib', year: 2026, client_name: 'Jansen', deadline: isoUTC(new Date()), status: 'open' },
    ];
    renderDashboard();
    const html = document.getElementById('dashboard-panel')!.innerHTML;
    expect(html).toContain('Nieuw voor jou');
    expect(html).toContain('Aangifte controleren');
    expect(html).toContain('Jansen');
  });

  it('labelt de soort en linkt naar de juiste tab', () => {
    store.news = [
      { kind: 'task', id: 7, title: 'Taak', deadline: null, status: 'open' },
      { kind: 'planning', id: 9, type: 'ib', year: 2026, client_name: 'Jansen', deadline: null, status: 'open' },
    ];
    renderDashboard();
    const panel = document.getElementById('dashboard-panel')!;
    expect(panel.innerHTML).toContain('>Taak<');
    expect(panel.innerHTML).toContain('>Planning<');
    expect(panel.querySelector('.task-row[data-on="edit-task"]')).not.toBeNull();
    expect(panel.querySelector('.task-row[data-on="dashboard-planning"]')).not.toBeNull();
  });

  it('verbergt de kaart zonder nieuws', () => {
    store.news = [];
    renderDashboard();
    expect(document.getElementById('dashboard-panel')!.innerHTML).not.toContain('Nieuw voor jou');
  });

  it('houdt een grote batch nieuws compact en laat die optioneel uitklappen', () => {
    store.news = Array.from({ length: 25 }, (_, i) => ({
      kind: 'task' as const, id: i + 1, title: `Taak ${i + 1}`, deadline: null, status: 'open',
    }));
    renderDashboard();
    const panel = document.getElementById('dashboard-panel')!;
    expect(panel.querySelectorAll('.news-list .task-row')).toHaveLength(25);
    expect(panel.querySelector('.news-list--expanded')).toBeNull();
    expect(panel.querySelector('[data-on="toggle-news"]')?.textContent).toContain('Toon alles (25)');

    toggleNewsExpanded();
    expect(panel.querySelector('.news-list--expanded')).not.toBeNull();
    expect(panel.querySelector('[data-on="toggle-news"]')?.textContent).toContain('Toon minder');

    toggleNewsExpanded();
    expect(panel.querySelector('.news-list--expanded')).toBeNull();
  });

  it('toont geen Toon alles-knop bij weinig nieuws en reset na wissen', () => {
    store.news = [{ kind: 'task', id: 1, title: 'Klein', deadline: null, status: 'open' }];
    renderDashboard();
    const panel = document.getElementById('dashboard-panel')!;
    expect(panel.querySelector('[data-on="toggle-news"]')).toBeNull();
    expect(panel.querySelector('.news-list')).not.toBeNull();

    store.news = Array.from({ length: 25 }, (_, i) => ({
      kind: 'task' as const, id: i + 1, title: `Taak ${i + 1}`, deadline: null, status: 'open',
    }));
    renderDashboard();
    toggleNewsExpanded();
    expect(panel.querySelector('.news-list--expanded')).not.toBeNull();
    store.news = [];
    renderDashboard();
    store.news = [{ kind: 'task', id: 99, title: 'Nieuw', deadline: null, status: 'open' }];
    renderDashboard();
    expect(panel.querySelector('.news-list--expanded')).toBeNull();
  });

  it('plaatst het dashboardpaneel in een scroll-container', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf-8');
    expect(html).toContain('<div id="dashboard-panel" class="view-scroll"></div>');
  });

  it('ververst het nieuws en tekent opnieuw bij wijziging', async () => {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockResolvedValueOnce({
      ok: true,
      data: {
        items: [{ kind: 'task', id: 3, title: 'Vers toegewezen', deadline: null, status: 'open' }],
        has_more: false,
      },
    });
    store.news = [];
    await refreshDashboardNews();
    expect(store.news).toHaveLength(1);
    expect(document.getElementById('dashboard-panel')!.innerHTML).toContain('Vers toegewezen');
  });

  it('breekt het dashboard niet bij een nieuwsfout', async () => {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockRejectedValueOnce(new Error('netwerk'));
    store.news = [];
    await refreshDashboardNews();
    expect(store.news).toHaveLength(0);
    expect(document.getElementById('dashboard-panel')!.innerHTML).not.toContain('Nieuw voor jou');
  });

  it('haalt het nieuws bij elk bezoek op en voegt samen met getoond nieuws', async () => {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockClear();
    api.mockResolvedValue({ ok: true, data: { items: [], has_more: false } });
    store.news = [{ kind: 'task', id: 1, title: 'Eerder', deadline: null, status: 'open' }];
    await refreshDashboardNews();
    await refreshDashboardNews();
    // Beide bezoeken halen op (geen eenmalige vlag meer); getoond nieuws blijft staan.
    expect(api).toHaveBeenCalledTimes(2);
    expect(store.news.map((entry) => entry.id)).toEqual([1]);
  });

  it('zet vers nieuws vooraan en werkt gewijzigde items bij', async () => {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockResolvedValueOnce({
      ok: true,
      data: {
        items: [
          { kind: 'task', id: 2, title: 'Nieuw', deadline: null, status: 'open', updated_at: '2026-10-14 20:00:00' },
          { kind: 'task', id: 1, title: 'Eerder (aangepast)', deadline: null, status: 'open', updated_at: '2026-10-14 19:00:00' },
        ],
        has_more: false,
      },
    });
    store.news = [{ kind: 'task', id: 1, title: 'Eerder', deadline: null, status: 'open', updated_at: '2026-10-14 18:00:00' }];
    await refreshDashboardNews();
    expect(store.news.map((entry) => entry.id)).toEqual([2, 1]);
    expect(store.news[1]?.title).toBe('Eerder (aangepast)');
    expect(document.getElementById('dashboard-panel')!.innerHTML).toContain('Nieuw voor jou');
  });

  it('polt het nieuws alleen bij een zichtbaar dashboard', async () => {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockClear();
    api.mockResolvedValue({ ok: true, data: { items: [], has_more: false } });
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    vi.useFakeTimers();
    try {
      store.currentMode = 'planning';
      startNewsPolling();
      await vi.advanceTimersByTimeAsync(90_000);
      expect(api).not.toHaveBeenCalled();
      store.currentMode = 'dashboard';
      await vi.advanceTimersByTimeAsync(30_000);
      expect(api).toHaveBeenCalledTimes(1);
    } finally {
      stopNewsPolling();
      vi.useRealTimers();
    }
  });
});
