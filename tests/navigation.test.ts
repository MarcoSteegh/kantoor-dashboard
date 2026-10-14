import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  trackUsage: vi.fn(),
  saveTabFilters: vi.fn(),
  applyTabFilters: vi.fn(),
  renderDashboard: vi.fn(),
  refreshDashboardNews: vi.fn(),
  startNewsPolling: vi.fn(),
  stopNewsPolling: vi.fn(),
  renderCredentialsList: vi.fn(),
  loadCredentials: vi.fn(),
  initMappenstructuur: vi.fn(),
  initTemplates: vi.fn(),
  renderAIPrompts: vi.fn(),
  initWwft: vi.fn(),
  renderKanban: vi.fn(),
  renderCalendar: vi.fn(),
  renderSummary: vi.fn(),
  refreshPlanningViews: vi.fn(),
}));

vi.mock('../assets/usage.ts', () => ({ trackUsage: mocks.trackUsage }));
vi.mock('../assets/tab-filters.ts', () => ({
  saveTabFilters: mocks.saveTabFilters,
  applyTabFilters: mocks.applyTabFilters,
}));
vi.mock('../assets/dashboard.ts', () => ({
  renderDashboard: mocks.renderDashboard,
  refreshDashboardNews: mocks.refreshDashboardNews,
  startNewsPolling: mocks.startNewsPolling,
  stopNewsPolling: mocks.stopNewsPolling,
}));
vi.mock('../assets/credentials.ts', () => ({
  renderCredentialsList: mocks.renderCredentialsList,
  loadCredentials: mocks.loadCredentials,
}));
vi.mock('../assets/mappenstructuur.ts', () => ({
  initMappenstructuur: mocks.initMappenstructuur,
}));
vi.mock('../assets/templates.ts', () => ({
  initTemplates: mocks.initTemplates,
}));
vi.mock('../assets/ai.ts', () => ({
  renderAIPrompts: mocks.renderAIPrompts,
}));
vi.mock('../assets/wwft.ts', () => ({
  initWwft: mocks.initWwft,
}));
vi.mock('../assets/components/wwft-overview.ts', () => ({}));
vi.mock('../assets/components/wwft-detail.ts', () => ({}));
vi.mock('../assets/render.ts', () => ({
  renderKanban: mocks.renderKanban,
  renderCalendar: mocks.renderCalendar,
  renderSummary: mocks.renderSummary,
}));

import {
  switchMode,
  switchTab,
  restoreFromHash,
} from '../assets/navigation.ts';
import { store } from '../assets/store.ts';
vi.mock('../assets/planning.ts', () => ({
  refreshPlanningViews: mocks.refreshPlanningViews,
}));

const BASE_HTML = `
  <body>
    <button class="main-tab" data-mode="dashboard">Dashboard</button>
    <button class="main-tab" data-mode="dossiers">Dossiers</button>
    <button class="main-tab" data-mode="planning">Planning</button>
    <button class="main-tab" data-mode="credentials">Credentials</button>
    <button class="main-tab" data-mode="mappenstructuur">Mappen</button>
    <button class="main-tab" data-mode="templates">Modellen</button>
    <button class="main-tab" data-mode="ai">AI</button>
    <button class="main-tab" data-mode="wwft">WWFT/AMLR</button>
    <div id="tabs-dossiers"><button class="tab" data-tab="kanban">Kanban</button></div>
    <div id="tabs-planning">
      <button class="tab" data-tab="planning">Planning</button>
      <button class="tab" data-tab="clients">Klanten</button>
    </div>
    <div class="view" id="view-dashboard"></div>
    <div class="view" id="view-credentials"></div>
    <div class="view" id="view-mappenstructuur"></div>
    <div class="view" id="view-templates"></div>
    <div class="view" id="view-ai"></div>
    <div class="view" id="view-wwft"></div>
    <div class="view" id="view-kanban"></div>
    <div class="view" id="view-planning"></div>
    <div class="view" id="view-planning-year"></div>
  </body>
`;

describe('navigation', () => {
  beforeEach(() => {
    document.body.innerHTML = BASE_HTML;
    vi.clearAllMocks();
    store.currentMode = 'dashboard';
    store.currentViewId = 'dashboard';
    location.hash = '';
  });

  it('switchMode(dashboard) toont de dashboard-view en logt gebruik', async () => {
    await switchMode('dashboard');

    expect(document.body.classList.contains('mode-dashboard')).toBe(true);
    expect(mocks.renderDashboard).toHaveBeenCalled();
    expect(mocks.refreshDashboardNews).toHaveBeenCalled();
    expect(mocks.startNewsPolling).toHaveBeenCalled();
    expect(mocks.stopNewsPolling).not.toHaveBeenCalled();
    expect(mocks.trackUsage).toHaveBeenCalledWith('dashboard');
    expect(document.getElementById('view-dashboard')?.style.display).toBe(
      'flex',
    );
    expect(
      document
        .querySelector('.main-tab[data-mode="dashboard"]')
        ?.classList.contains('active'),
    ).toBe(true);
    expect(document.getElementById('tabs-dossiers')?.style.display).toBe(
      'none',
    );
  });

  it('switchMode(credentials) laadt de credentials', async () => {
    await switchMode('credentials');

    expect(document.body.classList.contains('mode-credentials')).toBe(true);
    expect(mocks.loadCredentials).toHaveBeenCalled();
    expect(document.getElementById('view-credentials')?.style.display).toBe(
      'flex',
    );
  });

  it('switchMode(mappenstructuur) initialiseert de mappenstructuur', async () => {
    await switchMode('mappenstructuur');

    expect(document.body.classList.contains('mode-mappenstructuur')).toBe(true);
    expect(mocks.initMappenstructuur).toHaveBeenCalled();
    expect(document.getElementById('view-mappenstructuur')?.style.display).toBe(
      'flex',
    );
  });

  it('switchMode(templates) initialiseert de modellenbank', async () => {
    await switchMode('templates');

    expect(document.body.classList.contains('mode-templates')).toBe(true);
    expect(mocks.initTemplates).toHaveBeenCalled();
    expect(document.getElementById('view-templates')?.style.display).toBe(
      'flex',
    );
  });

  it('switchMode(ai) rendert de voorbeeldprompt', async () => {
    await switchMode('ai');

    expect(document.body.classList.contains('mode-ai')).toBe(true);
    expect(mocks.renderAIPrompts).toHaveBeenCalled();
    expect(document.getElementById('view-ai')?.style.display).toBe('flex');
  });

  it('switchMode(wwft) toont de wwft-view', async () => {
    await switchMode('wwft');

    expect(document.body.classList.contains('mode-wwft')).toBe(true);
    expect(mocks.initWwft).toHaveBeenCalled();
    expect(document.getElementById('view-wwft')?.style.display).toBe('flex');
  });

  it('switchMode(dossiers) activeert de eerste sub-tab zonder dubbele usage-log', async () => {
    await switchMode('dossiers');

    expect(document.body.classList.contains('mode-planning')).toBe(false);
    expect(document.getElementById('tabs-dossiers')?.style.display).not.toBe(
      'none',
    );
    expect(
      document
        .querySelector('#tabs-dossiers .tab')
        ?.classList.contains('active'),
    ).toBe(true);
    expect(store.currentViewId).toBe('kanban');
    expect(document.getElementById('view-kanban')?.style.display).toBe('flex');
    expect(mocks.renderKanban).toHaveBeenCalled();
    expect(mocks.renderCalendar).toHaveBeenCalled();
    expect(mocks.renderSummary).toHaveBeenCalled();
    // Alleen de mode wordt gelogd; de automatisch geopende eerste tab niet.
    expect(mocks.trackUsage).toHaveBeenCalledWith('dossiers');
    expect(mocks.trackUsage).not.toHaveBeenCalledWith('dossiers', 'kanban');
  });

  it('switchMode(planning) toont de planning-tabs en -view', async () => {
    await switchMode('planning');

    expect(document.body.classList.contains('mode-planning')).toBe(true);    expect(document.getElementById('tabs-planning')?.style.display).not.toBe(
      'none',
    );
    expect(store.currentViewId).toBe('planning');
    expect(document.getElementById('view-planning')?.style.display).toBe(
      'flex',
    );
    expect(mocks.refreshPlanningViews).toHaveBeenCalled();
    expect(mocks.stopNewsPolling).toHaveBeenCalled();
    expect(mocks.startNewsPolling).not.toHaveBeenCalled();
  });

  it('switchTab logt de sub-tab en toont de juiste view', async () => {
    await switchMode('planning');
    mocks.trackUsage.mockClear();
    const tab = document.querySelector<HTMLElement>(
      '#tabs-planning .tab[data-tab="clients"]',
    )!;

    switchTab('clients', tab);

    expect(mocks.trackUsage).toHaveBeenCalledWith('planning', 'clients');
    expect(tab.classList.contains('active')).toBe(true);
    expect(store.currentViewId).toBe('clients');
    expect(document.getElementById('view-clients')).toBeNull();
  });

  it('switchTab bewaart en past filters toe bij dossiers', async () => {
    await switchMode('dossiers');
    vi.clearAllMocks();
    const tab = document.createElement('button');
    tab.dataset.tab = 'calendar';

    switchTab('calendar', tab);

    expect(mocks.saveTabFilters).toHaveBeenCalledWith('kanban');
    expect(mocks.applyTabFilters).toHaveBeenCalledWith('calendar');
  });

  it('updateHash zet de hash in het juiste formaat', async () => {
    await switchMode('planning');
    switchTab('clients', null);
    expect(location.hash).toBe('#/planning/clients');
  });

  it('restoreFromHash schakelt naar de mode en sub-tab uit de hash', async () => {
    location.hash = '#/planning/clients';

    await restoreFromHash();

    expect(store.currentMode).toBe('planning');
    expect(store.currentViewId).toBe('clients');
    expect(
      document
        .querySelector('#tabs-planning .tab[data-tab="clients"]')
        ?.classList.contains('active'),
    ).toBe(true);
  });

  it('restoreFromHash past een ongeldige mode niet toe', async () => {
    store.currentMode = 'dashboard';
    location.hash = '#/onbekend/xyz';

    await restoreFromHash();

    expect(store.currentMode).toBe('dashboard');
  });
});
