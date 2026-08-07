// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  PLANNING_TYPE_CFG: {
    jaarrekening: { code: 'JRK', label: 'Jaarrekening' },
    ib: { code: 'IB', label: 'Aangifte IB' },
    vpb: { code: 'VPB', label: 'Aangifte VPB' },
    btw_q1: { code: 'BTW Q1', label: 'BTW Q1' },
  },
  PLANNING_STATUS_CFG: {
    open: { label: 'Open', class: 'p-status-open' },
    bezig: { label: 'Bezig', class: 'p-status-bezig' },
    concept: { label: 'Concept', class: 'p-status-concept' },
    wacht: { label: 'Wacht op klant', class: 'p-status-wacht' },
    gereed: { label: 'Gereed', class: 'p-status-gereed' },
  },
}));

vi.mock('../assets/render.js', () => ({
  showNotice: vi.fn(),
  showModal: vi.fn(),
  hideModal: vi.fn(),
  askConfirm: vi.fn(),
  apiCall: vi.fn(),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

import { planningCard, planningStatusHTML, planningStatusLit, renderPlanningYearGrid, buildPlanningTabs, refreshPlanningViews, openPlanningBatch, savePlanningBatch } from '../assets/planning.ts';
import '../assets/components/planning-list.js';
import '../assets/components/planning-overview.js';
import '../assets/components/planning-year-grid.js';
import { store } from '../assets/store.ts';
import { apiRequest } from '../assets/api.ts';
import { apiCall } from '../assets/render.ts';

function setupDOM() {
  document.body.innerHTML = `
    <div id="planning-year-title"></div>
    <kc-planning-year-grid id="planning-year-grid"></kc-planning-year-grid>
    <div id="planning-year-select" style="width:auto"><option value="2026" selected>2026</option></div>
    <kc-planning-list id="planning-list"></kc-planning-list>
    <div id="planning-filter-user"><option value="">Alle</option></div>
    <div id="planning-filter-status"><option value="">Alle</option></div>
    <select id="planning-year-year"><option value="2026">2026</option></select>
    <select id="planning-year-ovw"><option value="2026">2026</option></select>
    <div id="birthday-banner" style="display:none"></div>
    <kc-clients-list id="clients-list"></kc-clients-list>
    <div id="client-detail-content"></div>
    <kc-planning-overview id="planning-overview-content"></kc-planning-overview>
    <select id="planning-client"></select>
    <div id="planning-type"></div>
    <div id="planning-status"></div>
    <div id="client-modal-id"></div>
    <div id="client-name"></div>
    <div id="client-number"></div>
    <div id="client-birthdate"></div>
    <div id="client-contact-name"></div>
    <div id="client-contact-email"></div>
    <div id="client-contact-role"></div>
    <div id="client-modal-title"></div>
    <div id="planning-modal-id"></div>
    <div id="planning-modal-title"></div>
    <div id="planning-deadline"></div>
    <div id="planning-notes"></div>
    <div id="planning-user"></div>
    <div id="client-detail-modal" class="modal" style="display:none"></div>
  `;
}

beforeEach(() => {
  setupDOM();
  store.users = [{ id: 1, name: 'Marco' }, { id: 2, name: 'Anna' }];
  store.planningClients = [
    { id: 1, name: 'Brouwer BV', client_number: 'CLI-001' },
    { id: 2, name: 'Dijkstra & Zn', client_number: null },
  ];
  store.planningItems = [];
  store.planningYear = 2026;
  store.currentViewId = 'planning-year';
});

describe('planningCard', () => {
  it('adds typeCode, typeLabel, statusLabel and month', () => {
    const result = planningCard({ id: 1, type: 'jaarrekening', status: 'bezig', deadline: '2026-03-31' } as any);
    expect(result.typeCode).toBe('JRK');
    expect(result.typeLabel).toBe('Jaarrekening');
    expect(result.statusLabel).toBe('Bezig');
    expect(result.month).toBe(2);
  });

  it('falls back to raw values for unknown type/status', () => {
    const result = planningCard({ id: 2, type: 'onbekend', status: 'onbekend', deadline: null } as any);
    expect(result.typeCode).toBe('onbekend');
    expect(result.typeLabel).toBe('onbekend');
    expect(result.month).toBe(-1);
  });
});

describe('planningStatusHTML', () => {
  it('returns HTML span for known status', () => {
    const html = planningStatusHTML('open');
    expect(html).toContain('p-status-dot');
    expect(html).toContain('p-status-open');
    expect(html).toContain('Open');
  });

  it('escapes unknown status text', () => {
    expect(planningStatusHTML('status&quot;')).toContain('status&amp;quot;');
  });
});

describe('planningStatusLit', () => {
  it('returns Lit template for known status', () => {
    const result = planningStatusLit('bezig');
    expect(result.strings).toBeDefined();
    expect(result.values).toBeDefined();
  });
});

describe('renderPlanningYearGrid', () => {
  it('shows empty state when no items for user', async () => {
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as any;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Geen klanten');
  });

  it('renders grid rows for clients with planning items', async () => {
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig' },
      { id: 2, client_id: 2, user_id: 2, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', notes: '', month: 4, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open' },
    ];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as any;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
    expect(grid.innerHTML).not.toContain('Dijkstra');
    expect(grid.innerHTML).toContain('JRK');
    expect(grid.innerHTML).toContain('p-grid-cell');
  });

  it('shows year in title', async () => {
    store.planningItems = [{ id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig' }];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as any;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
    const title = document.getElementById('planning-year-title');
    expect(title?.textContent).toContain('Marco');
    expect(title?.textContent).toContain('2026');
  });
});

describe('buildPlanningTabs', () => {
  it('creates tab buttons for each user', () => {
    document.body.innerHTML += '<div id="tabs-planning"></div>';
    buildPlanningTabs();
    const tabs = document.getElementById('tabs-planning') as any;
    // 1 separator + 3 view tabs + 1 separator + 2 user tabs = 7 children
    expect(tabs.children.length).toBeGreaterThanOrEqual(2);
    const userTabs = [...tabs.children].filter((el: HTMLElement) => el.dataset.on === 'planning-user-tab');
    expect(userTabs.length).toBe(2);
    expect(userTabs[0].textContent).toBe('Anna');
    expect(userTabs[1].textContent).toBe('Marco');
  });
});

describe('refreshPlanningViews', () => {
  it('renders planning year grid when viewId is planning-year', async () => {
    document.body.innerHTML = `
      <div id="view-planning-year" data-user-id="1" data-user-name="Marco">
        <kc-planning-year-grid id="planning-year-grid"></kc-planning-year-grid>
      </div>
    `;
    store.currentViewId = 'planning-year';
    store.planningItems = [{ id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig' }];
    refreshPlanningViews();
    const grid = document.getElementById('planning-year-grid') as any;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
  });
});

describe('kc-planning-list', () => {
  it('shows empty state when no items', async () => {
    const el = document.getElementById('planning-list') as any;
    el.userId = 0;
    el.statusFilter = '';
    await el.updateComplete;
    expect(el.innerHTML).toContain('Geen planningitems');
  });

  it('renders items with correct data', async () => {
    store.planningItems = [{
      id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31',
      status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig',
      client_name: 'Brouwer BV',
    }];
    const el = document.getElementById('planning-list') as any;
    el.userId = 0;
    el.statusFilter = '';
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('Brouwer BV');
    expect(el.innerHTML).toContain('JRK');
  });

  it('filters by userId', async () => {
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig', client_name: 'Brouwer BV' },
      { id: 2, client_id: 2, user_id: 2, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', notes: '', month: 4, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open', client_name: 'Dijkstra & Zn' },
    ];
    const el = document.getElementById('planning-list') as any;
    el.userId = 1;
    el.statusFilter = '';
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('Brouwer');
    expect(el.innerHTML).not.toContain('Dijkstra');
  });

  it('groups items by deadline horizon', async () => {
    function iso(d: Date): string {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    const later = new Date(today.getFullYear(), today.getMonth() + 1, 10);

    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: iso(yesterday), status: 'bezig', notes: '', month: 0, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig', client_name: 'KlantA' },
      { id: 2, client_id: 2, user_id: 1, type: 'ib', year: 2026, deadline: iso(today), status: 'open', notes: '', month: 0, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open', client_name: 'KlantB' },
      { id: 3, client_id: 1, user_id: 1, type: 'vpb', year: 2026, deadline: iso(later), status: 'open', notes: '', month: 0, typeCode: 'VPB', typeLabel: 'Aangifte VPB', statusLabel: 'Open', client_name: 'KlantC' },
    ];
    const el = document.getElementById('planning-list') as any;
    el.userId = 0;
    el.statusFilter = '';
    el.requestUpdate();
    await el.updateComplete;

    const html = el.innerHTML as string;
    expect(html).toContain('Verlopen');
    expect(html).toContain('Deze week');
    expect(html).toContain('Later');
    expect(html.indexOf('Verlopen')).toBeLessThan(html.indexOf('KlantA'));
    expect(html.indexOf('KlantA')).toBeLessThan(html.indexOf('Deze week'));
    expect(html.indexOf('Deze week')).toBeLessThan(html.indexOf('KlantB'));
    expect(html.indexOf('KlantB')).toBeLessThan(html.indexOf('Later'));
    expect(html.indexOf('Later')).toBeLessThan(html.indexOf('KlantC'));
  });
});

describe('kc-planning-overview', () => {
  it('shows empty state when no items', async () => {
    const el = document.getElementById('planning-overview-content') as any;
    await el.updateComplete;
    expect(el.innerHTML).toContain('Geen planningitems');
  });

  it('renders totals table', async () => {
    store.planningItems = [
      { id: 1, type: 'jaarrekening', status: 'bezig', typeCode: 'JRK', statusLabel: 'Bezig' } as any,
      { id: 2, type: 'jaarrekening', status: 'bezig', typeCode: 'JRK', statusLabel: 'Bezig' } as any,
      { id: 3, type: 'ib', status: 'open', typeCode: 'IB', statusLabel: 'Open' } as any,
    ];
    const el = document.getElementById('planning-overview-content') as any;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('JRK');
    expect(el.innerHTML).toContain('IB');
    expect(el.innerHTML).toContain('2');
    expect(el.innerHTML).toContain('1');
  });
});

describe('openPlanningBatch / savePlanningBatch', () => {
  it('builds type rows, shows preview and submits batch creation', async () => {
    document.body.innerHTML += `
      <div id="planning-batch-modal" class="modal" style="display:none">
        <div class="modal-content">
          <select id="planning-batch-year"></select>
          <select id="planning-batch-client-type">
            <option value="">Alle klanten</option>
            <option value="person">Personen</option>
            <option value="organization">Organisaties</option>
          </select>
          <select id="planning-batch-user"></select>
          <div id="planning-batch-types"></div>
          <div id="planning-batch-preview" style="display:none"></div>
          <div id="planning-batch-result" style="display:none"></div>
        </div>
      </div>
    `;
    (apiCall as unknown as ReturnType<typeof vi.fn>).mockImplementation((fn: () => Promise<unknown>) => fn());
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockReset();
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, data: [] });
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { clients: 3, plannedClients: 3, created: 5, skipped: 2, skippedNoForm: 0, byType: { jaarrekening: 5 }, byUser: { Marco: 5 } } });

    openPlanningBatch();
    const checkboxes = [...document.querySelectorAll<HTMLInputElement>('#planning-batch-types input[type="checkbox"]')];
    expect(checkboxes.length).toBe(4);
    expect(checkboxes.every(cb => cb.checked)).toBe(true);

    await new Promise(r => setTimeout(r, 300));
    const previewEl = document.getElementById('planning-batch-preview') as HTMLDivElement;
    expect(previewEl.style.display).toBe('block');
    expect(previewEl.textContent).toContain('5 items voor 3 klanten');
    expect(previewEl.textContent).toContain('Jaarrekening: 5');
    expect(previewEl.textContent).toContain('Toewijzing: Marco: 5');

    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { created: 5, skipped: 2, skippedNoForm: 0, clients: 3, plannedClients: 3 } });
    await savePlanningBatch();
    const resultEl = document.getElementById('planning-batch-result') as HTMLDivElement;
    expect(resultEl.style.display).toBe('block');
    expect(resultEl.textContent).toContain('5 items aangemaakt voor 3 klanten');
    expect(resultEl.textContent).toContain('2 bestaande items overgeslagen');
  });
});
