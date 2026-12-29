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

import { planningCard, planningStatusHTML, planningStatusLit, renderPlanningYearGrid, buildPlanningTabs, refreshPlanningViews, openPlanningBatch, savePlanningBatch, initPlanning, resolveSimilar } from '../assets/planning.ts';
import { resolveConfirm } from '../assets/confirm.ts';
import { isModalDirty } from '../assets/modal.ts';
import '../assets/components/planning-list.js';
import '../assets/components/planning-overview.js';
import '../assets/components/planning-year-grid.js';
import { store } from '../assets/store.ts';
import type { Client, PlanningItem } from '../assets/store.ts';
import type { KcPlanningList } from '../assets/components/planning-list.ts';
import type { KcPlanningOverview } from '../assets/components/planning-overview.ts';
import type { KcPlanningYearGrid } from '../assets/components/planning-year-grid.ts';
import type { KcClientsList } from '../assets/components/clients-list.ts';
import { apiRequest } from '../assets/api.ts';
import { apiCall, showNotice } from '../assets/render.ts';

interface ClientDetailView extends HTMLElement {
  client: { id: number };
  planningItems: PlanningItem[];
  planningYear: number;
  showAllYears: boolean;
}

function setupDOM() {
  document.body.innerHTML = `
    <div id="planning-year-title"></div>
    <kc-planning-year-grid id="planning-year-grid"></kc-planning-year-grid>
    <select id="planning-year-select"><option value="2026" selected>2026</option></select>
    <kc-planning-list id="planning-list"></kc-planning-list>
    <select id="planning-filter-user"><option value="">Alle</option></select>
    <select id="planning-filter-status"><option value="">Alle</option></select>
    <select id="planning-year-year"><option value="2026">2026</option></select>
    <select id="planning-year-ovw"><option value="2026">2026</option></select>
    <div id="birthday-banner" style="display:none"></div>
    <kc-clients-list id="clients-list"></kc-clients-list>
    <div id="client-detail-content"></div>
    <kc-planning-overview id="planning-overview-content"></kc-planning-overview>
    <select id="planning-client"></select>
    <select id="planning-type"></select>
    <select id="planning-status"></select>
    <input id="client-modal-id">
    <input id="client-name">
    <input id="client-number">
    <input id="client-birthdate">
    <input id="client-contact-name">
    <input id="client-contact-email">
    <input id="client-contact-role">
    <h3 id="client-modal-title"></h3>
    <input id="planning-modal-id">
    <h3 id="planning-modal-title"></h3>
    <input type="date" id="planning-deadline">
    <input type="checkbox" id="planning-auto-deadline">
    <textarea id="planning-notes"></textarea>
    <select id="planning-user"></select>
    <div id="client-detail-modal" class="modal" style="display:none"></div>
    <div id="btw-series-modal" class="modal" style="display:none">
      <input type="hidden" id="btw-series-client-id">
      <select id="btw-series-year"></select>
      <input type="checkbox" id="btw-series-update">
      <div id="btw-series-preview"></div>
      <p id="btw-series-info"></p>
    </div>
    <select id="planning-year"><option value="2025">2025</option><option value="2026" selected>2026</option><option value="2027">2027</option><option value="2028">2028</option><option value="2029">2029</option></select>
    <select id="client-legal-form"><option value="">—</option><option value="bv">B.V.</option></select>
    <select id="planning-filter-client"></select>
    <select id="planning-filter-client-type"></select>
    <input id="planning-search">
    <input id="clients-search">
    <select id="clients-type-filter"></select>
    <input id="client-contact-phone">
    <div id="clients-recent-section" style="display:none"></div>
    <div id="clients-recent-grid"></div>
    <div id="client-modal" class="modal" style="display:none"></div>
    <div id="planning-modal" class="modal" style="display:none"></div>
    <div id="similar-clients-modal" class="modal" style="display:none"></div>
    <div id="similar-clients-list"></div>
    <input type="checkbox" id="similar-always-allow">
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
  store.pendingSimilarResolve = null;
  store.pendingConfirmResolve = null;
  localStorage.clear();
  (apiCall as unknown as ReturnType<typeof vi.fn>).mockReset();
  (apiCall as unknown as ReturnType<typeof vi.fn>).mockImplementation((fn: () => Promise<unknown>) => fn());
  (apiRequest as unknown as ReturnType<typeof vi.fn>).mockReset();
  (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, data: [] });
});

describe('planningCard', () => {
  it('adds typeCode, typeLabel, statusLabel and month', () => {
    const result = planningCard({ id: 1, type: 'jaarrekening', status: 'bezig', deadline: '2026-03-31' } as unknown as PlanningItem);
    expect(result.typeCode).toBe('JRK');
    expect(result.typeLabel).toBe('Jaarrekening');
    expect(result.statusLabel).toBe('Bezig');
    expect(result.month).toBe(2);
  });

  it('falls back to raw values for unknown type/status', () => {
    const result = planningCard({ id: 2, type: 'onbekend', status: 'onbekend', deadline: null } as unknown as PlanningItem);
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
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Geen klanten');
  });

  it('renders grid rows for clients with planning items', async () => {
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig' },
      { id: 2, client_id: 2, user_id: 2, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', notes: '', month: 4, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open' },
    ];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
    expect(grid.innerHTML).not.toContain('Dijkstra');
    expect(grid.innerHTML).toContain('JRK');
    expect(grid.innerHTML).toContain('p-grid-cell');
  });

  it('shows year in title', async () => {
    store.planningItems = [{ id: 1, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31', status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig' }];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
    const title = document.getElementById('planning-year-title');
    expect(title?.textContent).toContain('Marco');
    expect(title?.textContent).toContain('2026');
  });

  it('verbergt gedeactiveerde klanten met historische planningitems uit het jaarrooster', async () => {
    store.planningClients = [
      { id: 1, name: 'F. Spijksma Beheer B.V.', client_number: null, is_active: 0 },
      { id: 2, name: 'F. Spijksma Beheer B.V.', client_number: null, is_active: 1 },
    ] as unknown as Client[];
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'btw_q4', year: 2026, deadline: '2027-01-31', status: 'open', notes: '', month: 0, typeCode: 'BTW', typeLabel: 'BTW-aangifte', statusLabel: 'Open' },
      { id: 2, client_id: 2, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-05-31', status: 'open', notes: '', month: 4, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Open' },
    ];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    const links = grid.querySelectorAll('.p-grid-client a');
    expect(links.length).toBe(1);
    expect((links[0] as HTMLElement).dataset.id).toBe('2');
  });
});

describe('buildPlanningTabs', () => {
  it('creates tab buttons for each user', () => {
    document.body.innerHTML += '<div id="tabs-planning"></div>';
    buildPlanningTabs();
    const tabs = document.getElementById('tabs-planning') as HTMLElement;
    // 1 separator + 3 view tabs + 1 separator + 2 user tabs = 7 children
    expect(tabs.children.length).toBeGreaterThanOrEqual(2);
    const userTabs = [...tabs.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el.dataset.on === 'planning-user-tab');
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
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    expect(grid.innerHTML).toContain('Brouwer');
  });
});

describe('kc-planning-list', () => {
  it('shows empty state when no items', async () => {
    const el = document.getElementById('planning-list') as KcPlanningList;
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
    const el = document.getElementById('planning-list') as KcPlanningList;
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
    const el = document.getElementById('planning-list') as KcPlanningList;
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
    const el = document.getElementById('planning-list') as KcPlanningList;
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

  it('groepeert volgens kalenderweek en markeert weekenddeadlines zonder ze te verschuiven', async () => {
    const originalNow = Date;
    class FixedDate extends originalNow {
      constructor(...args: ConstructorParameters<typeof Date>) {
        // ConstructorParameters<typeof Date> is een unie van tuple-overloads;
        // TS narrowt args.length naar een literal en noemt de check op 0
        // "ongebruikelijk". Runtime is de vergelijking correct, dus via
        // unknown[] kijken we naar de werkelijke lengte.
        if ((args as unknown[]).length === 0) super('2026-10-26T12:00:00');
        else super(...args);
      }
      static now() { return new originalNow('2026-10-26T12:00:00').getTime(); }
    }
    vi.stubGlobal('Date', FixedDate);
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 1, type: 'ib', year: 2026, deadline: '2026-11-01', status: 'open', notes: '', month: 10, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open', client_name: 'Vakwerk BV' },
      { id: 2, client_id: 2, user_id: 1, type: 'vpb', year: 2026, deadline: '2026-11-02', status: 'open', notes: '', month: 10, typeCode: 'VPB', typeLabel: 'Aangifte VPB', statusLabel: 'Open', client_name: 'Maandag BV' },
    ];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.statusFilter = '';
    el.requestUpdate();
    await el.updateComplete;

    const html = el.innerHTML as string;
    expect(html.indexOf('Deze week')).toBeLessThan(html.indexOf('Vakwerk BV'));
    expect(html.indexOf('Vakwerk BV')).toBeLessThan(html.indexOf('Later'));
    expect(html.indexOf('Later')).toBeLessThan(html.indexOf('Maandag BV'));
    expect(html.match(/Vakwerk BV/g)).toHaveLength(1);
    expect(html).toContain('01-11-2026');
    expect(html).toContain('Weekend');
    expect(html).toContain('02-11-2026');
    vi.unstubAllGlobals();
  });

  it('toont een totaal-footer als alle items zichtbaar zijn', async () => {
    store.planningItems = [
      { id: 1, client_id: 1, user_id: 0, type: 'jaarrekening', year: 2026, deadline: '2027-03-31', status: 'open', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Open', client_name: 'KlantA' },
      { id: 2, client_id: 2, user_id: 0, type: 'ib', year: 2026, deadline: '2027-05-01', status: 'open', notes: '', month: 4, typeCode: 'IB', typeLabel: 'Aangifte IB', statusLabel: 'Open', client_name: 'KlantB' },
    ];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.statusFilter = '';
    el.requestUpdate();
    await el.updateComplete;
    expect(el.textContent).toContain('2 items');
  });
});

describe('kc-planning-overview', () => {
  it('shows empty state when no items', async () => {
    const el = document.getElementById('planning-overview-content') as KcPlanningOverview;
    await el.updateComplete;
    expect(el.innerHTML).toContain('Geen planningitems');
  });

  it('renders totals table', async () => {
    store.planningItems = [
      { id: 1, type: 'jaarrekening', status: 'bezig', typeCode: 'JRK', statusLabel: 'Bezig' } as unknown as PlanningItem,
      { id: 2, type: 'jaarrekening', status: 'bezig', typeCode: 'JRK', statusLabel: 'Bezig' } as unknown as PlanningItem,
      { id: 3, type: 'ib', status: 'open', typeCode: 'IB', statusLabel: 'Open' } as unknown as PlanningItem,
    ];
    const el = document.getElementById('planning-overview-content') as KcPlanningOverview;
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
            <option value="organization">Ondernemingen</option>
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
    expect(checkboxes.length).toBe(3);
    expect(checkboxes.every(cb => cb.checked)).toBe(true);
    const btwRegime = document.getElementById('planning-batch-btw-regime') as HTMLSelectElement;
    expect(btwRegime).not.toBeNull();
    expect(btwRegime.value).toBe('client');

    await new Promise(r => setTimeout(r, 300));
    const previewEl = document.getElementById('planning-batch-preview') as HTMLDivElement;
    expect(previewEl.style.display).toBe('block');
    expect(previewEl.textContent).toContain('5 items voor 3 klanten');
    expect(previewEl.textContent).toContain('Jaarrekening: 5');
    expect(previewEl.textContent).toContain('Toewijzing: Marco: 5');
    const previewCall = (apiRequest as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => (c[2] as { action?: string })?.action === 'batch_preview');
    expect((previewCall?.[2] as { btw_regime?: string }).btw_regime).toBe('client');

    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { created: 5, skipped: 2, skippedNoForm: 0, clients: 3, plannedClients: 3 } });
    await savePlanningBatch();
    const saveCall = (apiRequest as unknown as ReturnType<typeof vi.fn>).mock.calls.find((c: unknown[]) => (c[2] as { action?: string })?.action === 'batch_create');
    expect((saveCall?.[2] as { btw_regime?: string }).btw_regime).toBe('client');
    const resultEl = document.getElementById('planning-batch-result') as HTMLDivElement;
    expect(resultEl.style.display).toBe('block');
    expect(resultEl.textContent).toContain('5 items aangemaakt voor 3 klanten');
    expect(resultEl.textContent).toContain('2 bestaande items overgeslagen');
  });
});

describe('initPlanning', () => {
  it('vult jaar-, type- en status-selects', () => {
    initPlanning();
    const yearSel = document.getElementById('planning-year-year') as HTMLSelectElement;
    expect(yearSel.options.length).toBe(5);
    expect(yearSel.value).toBe('2026');
    const typeSel = document.getElementById('planning-type') as HTMLSelectElement;
    expect(typeSel.options.length).toBe(4);
    expect(typeSel.options[0].value).toBe('jaarrekening');
    const statusSel = document.getElementById('planning-status') as HTMLSelectElement;
    expect(statusSel.options[0].value).toBe('open');
    const filterStatus = document.getElementById('planning-filter-status') as HTMLSelectElement;
    expect(filterStatus.options[0].value).toBe('');
    expect(filterStatus.options.length).toBe(6);
  });

  it('werkt de planninglijst bij bij filter-wijziging', () => {
    initPlanning();
    const userFilter = document.getElementById('planning-filter-user') as HTMLSelectElement;
    userFilter.innerHTML = '<option value="">Alle</option><option value="2">Anna</option>';
    userFilter.value = '2';
    const list = document.getElementById('planning-list') as KcPlanningList;
    userFilter.dispatchEvent(new Event('change'));
    expect(list.userId).toBe(2);

    const statusFilter = document.getElementById('planning-filter-status') as HTMLSelectElement;
    statusFilter.innerHTML = '<option value="">Alle statussen</option><option value="bezig">Bezig</option>';
    statusFilter.value = 'bezig';
    statusFilter.dispatchEvent(new Event('change'));
    expect(list.statusFilter).toBe('bezig');

    const clientType = document.getElementById('planning-filter-client-type') as HTMLSelectElement;
    clientType.innerHTML = '<option value="">Alle</option><option value="organization">Ondernemingen</option>';
    clientType.value = 'organization';
    clientType.dispatchEvent(new Event('change'));
    expect(list.clientType).toBe('organization');
    expect(list.clientId).toBe(0);
  });

  it('vult ook de jaar-select van de planning-modal', () => {
    initPlanning();
    const modalYear = document.getElementById('planning-year') as HTMLSelectElement;
    expect(modalYear.options.length).toBe(5);
    expect(modalYear.options[modalYear.options.length - 1].value).toBe(String(new Date().getFullYear() + 3));
    expect(modalYear.value).toBe(String(new Date().getFullYear()));
  });

  it('vult ook de jaar-select van de BTW-reeks-modal', () => {
    initPlanning();
    const seriesYear = document.getElementById('btw-series-year') as HTMLSelectElement;
    expect(seriesYear.options.length).toBe(5);
    expect(seriesYear.value).toBe(String(new Date().getFullYear()));
  });

  it('werkt het jaartal bij via de jaar-select', async () => {
    initPlanning();
    const yearSel = document.getElementById('planning-year-year') as HTMLSelectElement;
    yearSel.value = '2025';
    yearSel.dispatchEvent(new Event('change'));
    expect(store.planningYear).toBe(2025);
    await new Promise(r => setTimeout(r, 10));
    expect(apiRequest).toHaveBeenCalled();
  });

  it('houdt alle jaarselecties in sync bij wijzigen van één select', () => {
    initPlanning();
    const selects = (['planning-year-select', 'planning-year-year', 'planning-year-ovw'] as const)
      .map(id => document.getElementById(id) as HTMLSelectElement);
    selects[1].value = '2027';
    selects[1].dispatchEvent(new Event('change'));
    expect(store.planningYear).toBe(2027);
    selects.forEach(sel => expect(sel.value).toBe('2027'));
    selects[2].value = '2028';
    selects[2].dispatchEvent(new Event('change'));
    expect(store.planningYear).toBe(2028);
    selects.forEach(sel => expect(sel.value).toBe('2028'));
  });
});

describe('refreshPlanningViews views', () => {
  it('ververst de planninglijst-filters bij viewId planning', () => {
    store.currentViewId = 'planning';
    const userFilter = document.getElementById('planning-filter-user') as HTMLSelectElement;
    userFilter.innerHTML = '<option value="">Alle</option><option value="2">Anna</option>';
    userFilter.value = '2';
    const statusFilter = document.getElementById('planning-filter-status') as HTMLSelectElement;
    statusFilter.innerHTML = '<option value="">Alle statussen</option><option value="bezig">Bezig</option>';
    statusFilter.value = 'bezig';
    const list = document.getElementById('planning-list') as KcPlanningList;
    refreshPlanningViews();
    expect(list.userId).toBe(2);
    expect(list.statusFilter).toBe('bezig');
  });

  it('ververst het planning-overzicht bij viewId planning-overview', () => {
    store.currentViewId = 'planning-overview';
    const ovw = document.getElementById('planning-overview-content') as KcPlanningOverview;
    const spy = vi.spyOn(ovw, 'requestUpdate');
    refreshPlanningViews();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('rendert de klantenlijst bij viewId clients', async () => {
    store.currentViewId = 'clients';
    store.planningClients = [{ id: 1, name: 'Brouwer BV', client_number: 'CLI-001' }];
    refreshPlanningViews();
    const list = document.getElementById('clients-list') as KcClientsList;
    await list.updateComplete;
    expect(list.innerHTML).toContain('Brouwer BV');
  });

  it('verbergt gedeactiveerde klanten in de klantenlijst en recente klanten', async () => {
    store.currentViewId = 'clients';
    store.planningClients = [
      { id: 1, name: 'Actief BV', is_active: 1 },
      { id: 2, name: 'Inactief BV', is_active: 0 },
    ] as unknown as Client[];
    localStorage.setItem('recentClientIds', '[2]');
    refreshPlanningViews();
    const list = document.getElementById('clients-list') as KcClientsList;
    await list.updateComplete;
    expect(list.innerHTML).toContain('Actief BV');
    expect(list.innerHTML).not.toContain('Inactief BV');
    expect((document.getElementById('clients-recent-section') as HTMLDivElement).style.display).toBe('none');
  });

  it('laat gedeactiveerde klanten weg uit het klantfilter', () => {
    store.planningClients = [
      { id: 1, name: 'Actief BV', is_active: 1 },
      { id: 2, name: 'Inactief BV', is_active: 0 },
    ] as unknown as Client[];
    initPlanning();
    const filter = document.getElementById('planning-filter-client') as HTMLSelectElement;
    const options = [...filter.options].map((o) => o.value);
    expect(options).toContain('1');
    expect(options).not.toContain('2');
  });
});

describe('renderBirthdayBanner', () => {
  it('toont vandaag en morgen bij komende verjaardagen', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 14));
    store.currentViewId = 'clients';
    store.planningClients = [
      { id: 1, name: 'Jarig BV', birthdate: '1990-08-14', contacts: [{ name: 'Jan', role: 'Test' }] },
      { id: 2, name: 'Later BV', birthdate: '1990-08-15', contacts: [] },
      { id: 3, name: 'Geen BV', birthdate: null },
    ] as unknown as Client[];
    refreshPlanningViews();
    const banner = document.getElementById('birthday-banner') as HTMLDivElement;
    expect(banner.style.display).toBe('');
    expect(banner.className).toContain('today');
    expect(banner.textContent).toContain('Vandaag');
    expect(banner.textContent).toContain('Morgen');
    expect(banner.textContent).toContain('Jan');
    expect(banner.textContent).toContain('Later BV');
    expect(banner.textContent).toContain('36 jaar');
    vi.useRealTimers();
  });

  it('negeert verjaardagen van gedeactiveerde klanten', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 14));
    store.currentViewId = 'clients';
    store.planningClients = [
      { id: 1, name: 'Inactief Jarig BV', birthdate: '1990-08-14', is_active: 0, contacts: [] },
    ] as unknown as Client[];
    refreshPlanningViews();
    const banner = document.getElementById('birthday-banner') as HTMLDivElement;
    expect(banner.style.display).toBe('none');
    vi.useRealTimers();
  });

  it('verbergt de banner zonder verjaardagen in de komende 7 dagen', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 14));
    store.currentViewId = 'clients';
    store.planningClients = [{ id: 1, name: 'Brouwer BV', birthdate: '1980-01-01' }] as unknown as Client[];
    refreshPlanningViews();
    const banner = document.getElementById('birthday-banner') as HTMLDivElement;
    expect(banner.style.display).toBe('none');
    expect(banner.innerHTML).toBe('');
    vi.useRealTimers();
  });

  it('toont een 29-februari-klant op 28 februari in een schrikkel-vrij jaar', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 28));
    store.currentViewId = 'clients';
    store.planningClients = [{ id: 1, name: 'Sprong BV', birthdate: '1990-02-29', contacts: [] }] as unknown as Client[];
    refreshPlanningViews();
    const banner = document.getElementById('birthday-banner') as HTMLDivElement;
    expect(banner.style.display).toBe('');
    expect(banner.className).toContain('today');
    expect(banner.textContent).toContain('Sprong BV');
    expect(banner.textContent).toContain('36 jaar');
    vi.useRealTimers();
  });

  it('toont een 29-februari-klant op 29 februari in een schrikkeljaar', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2028, 1, 29));
    store.currentViewId = 'clients';
    store.planningClients = [{ id: 1, name: 'Sprong BV', birthdate: '1990-02-29', contacts: [] }] as unknown as Client[];
    refreshPlanningViews();
    const banner = document.getElementById('birthday-banner') as HTMLDivElement;
    expect(banner.style.display).toBe('');
    expect(banner.className).toContain('today');
    expect(banner.textContent).toContain('Sprong BV');
    expect(banner.textContent).toContain('38 jaar');
    vi.useRealTimers();
  });
});

describe('viewClient / recente klanten', () => {
  it('toont klantgegevens en onthoudt recente klanten', async () => {
    store.planningClients = [{ id: 1, name: 'Brouwer BV', client_number: 'CLI-001' }];
    store.planningItems = [{ id: 1, client_id: 1, year: 2026, deadline: '2026-03-31' } as unknown as PlanningItem];
    await window.viewClient(1);
    const content = document.getElementById('client-detail-content') as ClientDetailView;
    expect(content.client.id).toBe(1);
    expect(content.planningItems.length).toBe(1);
    expect(content.planningYear).toBe(2026);
    expect((document.getElementById('client-detail-modal') as HTMLDivElement).style.display).toBe('flex');
    expect(JSON.parse(localStorage.getItem('recentClientIds') as string)).toEqual([1]);
  });

  it('gebruikt store.planningYear ook als planning-year-select achterloopt', async () => {
    store.planningYear = 2027;
    store.planningClients = [{ id: 1, name: '100% vakwerk B.V.' }];
    store.planningItems = [
      { id: 10, client_id: 1, year: 2027, deadline: '2027-02-28' } as unknown as PlanningItem,
    ];
    (document.getElementById('planning-year-select') as HTMLSelectElement).value = '2026';
    await window.viewClient(1);
    const content = document.getElementById('client-detail-content') as ClientDetailView;
    expect(content.planningYear).toBe(2027);
    expect(content.planningItems.length).toBe(1);
    expect(content.planningItems[0].id).toBe(10);
  });

  it('laadt bij "Alle jaren" alle planningitems van de klant ongeacht het jaar', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      data: [
        { id: 10, client_id: 1, type: 'btw_q4', year: 2026, deadline: '2027-01-31', status: 'open' },
        { id: 11, client_id: 1, type: 'btw_q1', year: 2027, deadline: '2027-04-30', status: 'open' },
      ],
    });
    store.planningYear = 2027;
    store.planningClients = [{ id: 1, name: '100% vakwerk B.V.', btw_regime: 'quarter' }];
    store.planningItems = [];
    await window.viewClient(1, false, true);
    expect(apiRequest).toHaveBeenCalledWith('GET', '/kantoor-dashboard/api/planning.php?action=list&client_id=1');
    const content = document.getElementById('client-detail-content') as ClientDetailView;
    expect(content.showAllYears).toBe(true);
    expect(content.planningItems.map((pi) => pi.id)).toEqual([10, 11]);
  });

  it('doet niets voor een onbekende klant', async () => {
    await window.viewClient(999);
    expect((document.getElementById('client-detail-modal') as HTMLDivElement).style.display).toBe('none');
    expect(localStorage.getItem('recentClientIds')).toBe(null);
  });

  it('toont recente klanten bovenaan de klantenlijst', async () => {
    store.currentViewId = 'clients';
    store.planningClients = [
      { id: 1, name: 'Brouwer BV' },
      { id: 2, name: 'Dijkstra & Zn' },
    ] as unknown as Client[];
    localStorage.setItem('recentClientIds', '[2]');
    refreshPlanningViews();
    const grid = document.getElementById('clients-recent-grid');
    expect(grid?.textContent).toContain('Dijkstra');
    expect((document.getElementById('clients-recent-section') as HTMLDivElement).style.display).toBe('');
  });

  it('verbergt recente klanten bij een zoekterm', () => {
    store.currentViewId = 'clients';
    store.planningClients = [{ id: 2, name: 'Dijkstra & Zn' }] as unknown as Client[];
    localStorage.setItem('recentClientIds', '[2]');
    (document.getElementById('clients-search') as HTMLInputElement).value = 'dij';
    refreshPlanningViews();
    expect((document.getElementById('clients-recent-section') as HTMLDivElement).style.display).toBe('none');
  });
});

describe('openClientModal / saveClient', () => {
  it('vult het formulier voor een bestaande klant', () => {
    store.planningClients = [{
      id: 2, name: 'Dijkstra & Zn', client_number: 'CLI-002', legal_form: 'bv', birthdate: '1980-05-05',
      contacts: [{ name: 'Piet', email: 'p@x.nl', phone: '0612345678', role: 'directeur' }],
    }] as unknown as Client[];
    window.openClientModal(2);
    expect((document.getElementById('client-modal-id') as HTMLInputElement).value).toBe('2');
    expect((document.getElementById('client-name') as HTMLInputElement).value).toBe('Dijkstra & Zn');
    expect((document.getElementById('client-number') as HTMLInputElement).value).toBe('CLI-002');
    expect((document.getElementById('client-legal-form') as HTMLSelectElement).value).toBe('bv');
    expect((document.getElementById('client-birthdate') as HTMLInputElement).value).toBe('1980-05-05');
    expect((document.getElementById('client-contact-name') as HTMLInputElement).value).toBe('Piet');
    expect((document.getElementById('client-contact-email') as HTMLInputElement).value).toBe('p@x.nl');
    expect((document.getElementById('client-contact-phone') as HTMLInputElement).value).toBe('0612345678');
    expect((document.getElementById('client-contact-role') as HTMLInputElement).value).toBe('directeur');
    expect((document.getElementById('client-modal-title') as HTMLElement).textContent).toBe('Klant bewerken');
    expect((document.getElementById('client-modal') as HTMLDivElement).style.display).toBe('flex');
  });

  it('maakt een leeg nieuw formulier', () => {
    window.openClientModal();
    expect((document.getElementById('client-modal-id') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('client-modal-title') as HTMLElement).textContent).toBe('Nieuwe klant');
  });

  it('toont een validatiefout zonder naam', async () => {
    await window.saveClient();
    expect(showNotice).toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('slaat een nieuwe klant op zonder vergelijkbare namen', async () => {
    (document.getElementById('client-name') as HTMLInputElement).value = 'Nieuwe BV';
    await window.saveClient();
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/clients.php', expect.objectContaining({ name: 'Nieuwe BV' }));
    expect((document.getElementById('client-modal') as HTMLDivElement).style.display).toBe('none');
  });

  it('vraagt bevestiging bij vergelijkbare namen en stuurt force', async () => {
    (document.getElementById('client-name') as HTMLInputElement).value = 'Brouwer BV';
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { similar_clients: [{ id: 9, name: 'Brouwer BV', similarity: 0.95 }] } });
    const promise = window.saveClient();
    await new Promise(r => setTimeout(r, 0));
    expect((document.getElementById('similar-clients-modal') as HTMLDivElement).style.display).toBe('flex');
    expect((document.getElementById('similar-clients-list') as HTMLElement).textContent).toContain('95% gelijk');
    resolveSimilar(true);
    await promise;
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/clients.php', expect.objectContaining({ force: true }));
  });

  it('annuleert opslaan als de bevestiging wordt afgewezen', async () => {
    window.openClientModal();
    (document.getElementById('client-name') as HTMLInputElement).value = 'Brouwer BV';
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { similar_clients: [{ id: 9, name: 'Brouwer BV', similarity: 0.9 }] } });
    const promise = window.saveClient();
    await new Promise(r => setTimeout(r, 0));
    resolveSimilar(false);
    await promise;
    const posts = (apiRequest as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c: unknown[]) => c[0] === 'POST');
    expect(posts.length).toBe(1);
    expect((document.getElementById('client-modal') as HTMLDivElement).style.display).toBe('flex');
    expect((apiRequest as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c: unknown[]) => c[0] === 'POST').some((c: unknown[]) => (c[2] as { force?: boolean } | undefined)?.force === true)).toBe(false);
  });

  it('werkt een bestaande klant bij', async () => {
    (document.getElementById('client-modal-id') as HTMLInputElement).value = '5';
    (document.getElementById('client-name') as HTMLInputElement).value = 'Bestaande BV';
    (document.getElementById('client-contact-name') as HTMLInputElement).value = 'Kees';
    await window.saveClient();
    expect(apiRequest).toHaveBeenCalledWith('PUT', '/kantoor-dashboard/api/clients.php?id=5', expect.objectContaining({ name: 'Bestaande BV' }));
  });

  it('slaat de naam op bij aangevinkt "voortaan altijd"', async () => {
    localStorage.removeItem('similar-clients-always-allow');
    window.openClientModal();
    (document.getElementById('client-name') as HTMLInputElement).value = 'Brouwer BV';
    (document.getElementById('similar-always-allow') as HTMLInputElement).checked = true;
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, data: { similar_clients: [{ id: 9, name: 'Brouwer BV', similarity: 0.95 }] } });
    const promise = window.saveClient();
    await new Promise(r => setTimeout(r, 0));
    resolveSimilar(true);
    await promise;
    const allow = JSON.parse(localStorage.getItem('similar-clients-always-allow') || '[]');
    expect(allow).toContain('brouwer bv');
  });

  it('vraagt niet opnieuw om bevestiging bij eerder goedgekeurde naam', async () => {
    localStorage.setItem('similar-clients-always-allow', JSON.stringify(['brouwer bv']));
    window.openClientModal();
    (document.getElementById('client-name') as HTMLInputElement).value = 'Brouwer BV';
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, data: [] });
    await window.saveClient();
    const posts = (apiRequest as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c: unknown[]) => c[0] === 'POST');
    expect(posts.length).toBe(1);
    expect((posts[0][2] as { force?: boolean }).force).toBe(true);
    expect((document.getElementById('similar-clients-modal') as HTMLDivElement).style.display).toBe('none');
  });
});

describe('openPlanningModal / savePlanningItem / deletePlanningItem', () => {
  it('vult het formulier voor een bestaand planningitem', () => {
    initPlanning();
    store.planningClients = [{ id: 1, name: 'Brouwer BV' }];
    store.planningItems = [{ id: 3, client_id: 1, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', user_id: 2, notes: 'Noot' } as unknown as PlanningItem];
    window.openPlanningModal(3);
    expect((document.getElementById('planning-modal-id') as HTMLInputElement).value).toBe('3');
    expect((document.getElementById('planning-client') as HTMLSelectElement).value).toBe('1');
    expect((document.getElementById('planning-client') as HTMLSelectElement).disabled).toBe(true);
    expect((document.getElementById('planning-type') as HTMLSelectElement).value).toBe('ib');
    expect((document.getElementById('planning-year') as HTMLSelectElement).value).toBe('2026');
    expect((document.getElementById('planning-deadline') as HTMLInputElement).value).toBe('2026-05-01');
    expect((document.getElementById('planning-status') as HTMLSelectElement).value).toBe('open');
    expect((document.getElementById('planning-user') as HTMLSelectElement).value).toBe('2');
    expect((document.getElementById('planning-notes') as HTMLTextAreaElement).value).toBe('Noot');
    expect((document.getElementById('planning-modal-title') as HTMLElement).textContent).toBe('Planningitem bewerken');
    expect((document.getElementById('planning-modal') as HTMLDivElement).style.display).toBe('flex');
  });

  it('maakt een leeg nieuw planningitem met standaardwaarden', () => {
    initPlanning();
    store.planningClients = [
      { id: 1, name: 'Actief BV', is_active: 1 },
      { id: 2, name: 'Inactief BV', is_active: 0 },
    ];
    window.openPlanningModal();
    expect((document.getElementById('planning-modal-id') as HTMLInputElement).value).toBe('');
    expect((document.getElementById('planning-client') as HTMLSelectElement).disabled).toBe(false);
    expect((document.getElementById('planning-type') as HTMLSelectElement).value).toBe('jaarrekening');
    expect((document.getElementById('planning-status') as HTMLSelectElement).value).toBe('open');
    expect((document.getElementById('planning-year') as HTMLSelectElement).value).toBe('2026');
    const options = [...(document.getElementById('planning-client') as HTMLSelectElement).options].map((o) => o.value);
    expect(options).toContain('1');
    expect(options).not.toContain('2');
  });

  it('selecteert de vooraf gekozen klant zonder de modal als gewijzigd te markeren', () => {
    initPlanning();
    store.planningClients = [
      { id: 1, name: 'Actief BV', is_active: 1 },
      { id: 2, name: 'Ander BV', is_active: 1 },
    ];
    const modal = document.getElementById('planning-modal') as HTMLDivElement;
    [
      'planning-modal-id',
      'planning-client',
      'planning-type',
      'planning-year',
      'planning-deadline',
      'planning-user',
      'planning-status',
      'planning-notes',
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) modal.appendChild(el);
    });
    window.openPlanningModal(undefined, 2);
    expect((document.getElementById('planning-client') as HTMLSelectElement).value).toBe('2');
    expect(isModalDirty('planning-modal')).toBe(false);
  });

  it('behoudt bij bewerken de gedeactiveerde klant van een bestaand item', () => {
    initPlanning();
    store.planningClients = [
      { id: 1, name: 'Actief BV', is_active: 1 },
      { id: 2, name: 'Inactief BV', is_active: 0 },
    ];
    store.planningItems = [{ id: 3, client_id: 2, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', user_id: 2, notes: '' } as unknown as PlanningItem];
    window.openPlanningModal(3);
    expect((document.getElementById('planning-client') as HTMLSelectElement).value).toBe('2');
  });

  it('werkt het jaartal bij wanneer de deadline verandert', () => {
    initPlanning();
    window.openPlanningModal();
    const deadline = document.getElementById('planning-deadline') as HTMLInputElement;
    const yearSel = document.getElementById('planning-year') as HTMLSelectElement;
    deadline.value = '2027-06-15';
    deadline.dispatchEvent(new Event('change'));
    expect(yearSel.value).toBe('2027');
    expect((document.getElementById('planning-auto-deadline') as HTMLInputElement).checked).toBe(false);
  });

  it('vult bij een nieuw item de fiscale standaarddeadline in en past die bij type/jaar aan', () => {
    initPlanning();
    const typeSel0 = document.getElementById('planning-type') as HTMLSelectElement;
    ['btw_q2', 'btw_q4', 'btw_m01'].forEach((key) => {
      const opt = document.createElement('option');
      opt.value = key;
      typeSel0.appendChild(opt);
    });
    store.planningYear = 2026;
    window.openPlanningModal();
    const auto = document.getElementById('planning-auto-deadline') as HTMLInputElement;
    const typeSel = document.getElementById('planning-type') as HTMLSelectElement;
    const yearSel = document.getElementById('planning-year') as HTMLSelectElement;
    const deadline = document.getElementById('planning-deadline') as HTMLInputElement;
    expect(auto.checked).toBe(true);
    expect(deadline.value).toBe('2026-05-31');

    typeSel.value = 'btw_q4';
    typeSel.dispatchEvent(new Event('change'));
    expect(deadline.value).toBe('2027-01-31');

    yearSel.value = '2027';
    yearSel.dispatchEvent(new Event('change'));
    expect(deadline.value).toBe('2028-01-31');

    typeSel.value = 'btw_m01';
    typeSel.dispatchEvent(new Event('change'));
    expect(deadline.value).toBe('2027-02-28');

    // Handmatige datum schakelt de automatische deadline uit.
    deadline.value = '2027-03-15';
    deadline.dispatchEvent(new Event('change'));
    expect(auto.checked).toBe(false);
    typeSel.value = 'btw_q2';
    typeSel.dispatchEvent(new Event('change'));
    expect(deadline.value).toBe('2027-03-15');

    // Opnieuw aanvinken herstelt de standaarddeadline.
    auto.checked = true;
    auto.dispatchEvent(new Event('change'));
    expect(deadline.value).toBe('2027-07-31');
  });

  it('laat bij bewerken de handmatige deadline van een bestaand item intact', () => {
    initPlanning();
    store.planningItems = [{ id: 3, client_id: 1, type: 'btw_q4', year: 2026, deadline: '2027-02-05', status: 'open' } as unknown as PlanningItem];
    window.openPlanningModal(3);
    expect((document.getElementById('planning-auto-deadline') as HTMLInputElement).checked).toBe(false);
    expect((document.getElementById('planning-deadline') as HTMLInputElement).value).toBe('2027-02-05');
  });

  it('editPlanningItem opent de modal', () => {
    initPlanning();
    store.planningItems = [{ id: 3, client_id: 1, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', user_id: 2, notes: '' } as unknown as PlanningItem];
    window.editPlanningItem(3);
    expect((document.getElementById('planning-modal-id') as HTMLInputElement).value).toBe('3');
  });

  it('valideert ontbrekende velden', async () => {
    initPlanning();
    await window.savePlanningItem();
    expect(showNotice).toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('slaat een nieuw planningitem op', async () => {
    initPlanning();
    (document.getElementById('planning-client') as HTMLSelectElement).innerHTML = '<option value="1">Brouwer BV</option>';
    (document.getElementById('planning-deadline') as HTMLInputElement).value = '2026-06-15';
    await window.savePlanningItem();
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/planning.php', expect.objectContaining({ client_id: 1, deadline: '2026-06-15', type: 'jaarrekening', year: 2026, status: 'open' }));
    expect((document.getElementById('planning-modal') as HTMLDivElement).style.display).toBe('none');
  });

  it('werkt een bestaand planningitem bij', async () => {
    initPlanning();
    (document.getElementById('planning-modal-id') as HTMLInputElement).value = '7';
    (document.getElementById('planning-client') as HTMLSelectElement).innerHTML = '<option value="1">Brouwer BV</option>';
    (document.getElementById('planning-deadline') as HTMLInputElement).value = '2026-06-15';
    await window.savePlanningItem();
    expect(apiRequest).toHaveBeenCalledWith('PUT', '/kantoor-dashboard/api/planning.php?id=7', expect.objectContaining({ client_id: 1 }));
  });

  it('verwijdert een planningitem na bevestiging', async () => {
    const promise = window.deletePlanningItem(3);
    resolveConfirm(true);
    await promise;
    expect(apiRequest).toHaveBeenCalledWith('DELETE', '/kantoor-dashboard/api/planning.php?id=3');
  });

  it('verwijdert niet bij afwijzen', async () => {
    const promise = window.deletePlanningItem(3);
    resolveConfirm(false);
    await promise;
    expect(apiRequest).not.toHaveBeenCalled();
  });
});

describe('planning batch preview paden', () => {
  function setupBatchDOM() {
    document.body.innerHTML += `
      <div id="planning-batch-modal" class="modal" style="display:none">
        <div class="modal-content">
          <select id="planning-batch-year"></select>
          <select id="planning-batch-client-type"><option value="">Alle klanten</option></select>
          <select id="planning-batch-user"></select>
          <div id="planning-batch-types"></div>
          <div id="planning-batch-preview" style="display:none"></div>
          <div id="planning-batch-result" style="display:none"></div>
        </div>
      </div>
    `;
  }

  it('waarschuwt als er geen type gekozen is', async () => {
    setupBatchDOM();
    openPlanningBatch();
    document.querySelectorAll<HTMLInputElement>('#planning-batch-types input[type="checkbox"]').forEach(cb => { cb.checked = false; });
    const btw = document.getElementById('planning-batch-btw-regime') as HTMLSelectElement;
    btw.value = 'none';
    await savePlanningBatch();
    expect(showNotice).toHaveBeenCalledWith('Selecteer minstens één type of een BTW-regime.', 'error');
    expect(apiRequest).not.toHaveBeenCalled();
  });


  it('toont een lege preview zonder gekozen types', async () => {
    setupBatchDOM();
    openPlanningBatch();
    document.querySelectorAll<HTMLInputElement>('#planning-batch-types input[type="checkbox"]').forEach(cb => { cb.checked = false; });
    const btw = document.getElementById('planning-batch-btw-regime') as HTMLSelectElement;
    btw.value = 'none';
    await new Promise(r => setTimeout(r, 300));
    expect((document.getElementById('planning-batch-preview') as HTMLDivElement).style.display).toBe('none');
  });


  it('verbergt de preview bij een api-fout', async () => {
    setupBatchDOM();
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail'));
    openPlanningBatch();
    await new Promise(r => setTimeout(r, 300));
    expect((document.getElementById('planning-batch-preview') as HTMLDivElement).style.display).toBe('none');
  });

  it('stuurt de gekozen toewijzing mee in de preview', async () => {
    setupBatchDOM();
    openPlanningBatch();
    (document.getElementById('planning-batch-user') as HTMLSelectElement).value = '2';
    await new Promise(r => setTimeout(r, 300));
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/planning.php', expect.objectContaining({ assign: 'all', user_id: 2 }));
  });

  it('negeert een verouderde preview-response die ná de nieuwste binnenkomt', async () => {
    setupBatchDOM();
    let resolve1!: (v: unknown) => void;
    let resolve2!: (v: unknown) => void;
    const def1 = new Promise<unknown>(res => { resolve1 = res; });
    const def2 = new Promise<unknown>(res => { resolve2 = res; });
    // Refresh #1 (originele deadline) versus refresh #2 (aangepaste deadline).
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockImplementation((_method: string, _url: string, body: { deadlines?: Record<string, string> }) => {
      if (body?.deadlines?.ib === '2030-01-01') return def2;
      return def1;
    });

    openPlanningBatch();
    await new Promise(r => setTimeout(r, 300)); // refresh #1 in flight

    // Formulier wijzigen -> debounce -> refresh #2.
    const ibDeadline = document.querySelector<HTMLInputElement>('#planning-batch-types input[data-type-deadline="ib"]');
    ibDeadline!.value = '2030-01-01';
    ibDeadline!.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 300)); // refresh #2 in flight

    // Nieuwste response eerst, de verouderde landt daarna alsnog.
    resolve2({ ok: true, data: { clients: 5, plannedClients: 5, created: 9, skipped: 0, skippedNoForm: 0, byType: { ib: 9 }, byUser: { Anna: 9 } } });
    await new Promise(r => setTimeout(r, 50));
    resolve1({ ok: true, data: { clients: 5, plannedClients: 5, created: 7, skipped: 0, skippedNoForm: 0, byType: { ib: 7 }, byUser: { Marco: 7 } } });
    await new Promise(r => setTimeout(r, 50));

    const preview = document.getElementById('planning-batch-preview') as HTMLDivElement;
    expect(preview.style.display).toBe('block');
    expect(preview.textContent).toContain('9 items');
    expect(preview.textContent).toContain('Anna');
    expect(preview.textContent).not.toContain('7 items');
    expect(preview.textContent).not.toContain('Marco');
  });
});

describe('kc-planning-list filters', () => {
  function item(id: number, clientId: number, over: Partial<Record<string, unknown>> = {}) {
    return {
      id, client_id: clientId, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-03-31',
      status: 'bezig', notes: '', month: 2, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Bezig',
      client_name: 'Klant ' + id, ...over,
    } as unknown as PlanningItem;
  }

  it('filtert op status', async () => {
    store.planningItems = [item(1, 1, { status: 'open', statusLabel: 'Open' }), item(2, 1, { status: 'bezig' })];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.statusFilter = 'bezig';
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('Klant 2');
    expect(html).not.toContain('Klant 1');
  });

  it('filtert op klant-id', async () => {
    store.planningItems = [item(1, 1), item(2, 2)];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.clientId = 2;
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('Klant 2');
    expect(html).not.toContain('Klant 1');
  });

  it('filtert op klantsoort en slaat onbekende klanten over', async () => {
    store.planningClients = [
      { id: 1, name: 'Brouwer BV', type: 'organization' },
      { id: 2, name: 'Jan', type: 'person' },
    ] as unknown as Client[];
    store.planningItems = [item(1, 1), item(2, 2), item(3, 99)];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.clientType = 'organization';
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('Klant 1');
    expect(html).not.toContain('Klant 2');
    expect(html).not.toContain('Klant 3');
  });

  it('zoekt op naam, notities en typecode', async () => {
    store.planningItems = [
      item(1, 1, { notes: 'belangrijke noot', client_name: 'KlantA' }),
      item(2, 1, { typeCode: 'IB', typeLabel: 'Aangifte IB', client_name: 'KlantB' }),
    ];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    const check = async (search: string, expectName: string) => {
      el.search = search;
      el.requestUpdate();
      await el.updateComplete;
      expect(el.innerHTML).toContain(expectName);
    };
    await check('noot', 'KlantA');
    await check('ib', 'KlantB');
    await check('klanta', 'KlantA');
    el.search = 'zzz';
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('Geen planningitems gevonden');
  });

  it('toont de toegewezen gebruiker, een onbekende of geen toewijzing', async () => {
    store.planningItems = [
      item(1, 1, { user_id: 1, client_name: 'KlantA' }),
      item(2, 1, { user_id: 99, client_name: 'KlantB' }),
      item(3, 1, { user_id: 0, client_name: 'KlantC' }),
    ];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('Marco');
    expect(html).toContain('Onbekend');
    expect(html).toContain('Nog niet toegewezen');
  });

  it('toont deadline-meta bij een verlopen item', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 14));
    store.planningItems = [item(1, 1, { deadline: '2026-08-10' })];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('dagen geleden');
    expect(html).toContain('overdue');
    vi.useRealTimers();
  });

  it('groepeert items in deze maand en later', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 7, 14));
    store.planningItems = [
      item(1, 1, { deadline: '2026-08-01', client_name: 'KlantA' }),
      item(2, 1, { deadline: '2026-08-25', client_name: 'KlantB' }),
      item(3, 1, { deadline: '2026-09-10', client_name: 'KlantC' }),
    ];
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.requestUpdate();
    await el.updateComplete;
    const html = el.innerHTML as string;
    expect(html).toContain('Verlopen');
    expect(html).toContain('Deze maand');
    expect(html).toContain('Later');
    expect(html).not.toContain('Deze week');
    expect(html.indexOf('KlantA')).toBeLessThan(html.indexOf('KlantB'));
    expect(html.indexOf('KlantB')).toBeLessThan(html.indexOf('KlantC'));
    vi.useRealTimers();
  });

  it('toont een laad-hint bij meer dan 50 items', async () => {
    store.planningItems = Array.from({ length: 55 }, (_, i) => item(i + 1, 1, { client_name: 'Klant ' + i }));
    const el = document.getElementById('planning-list') as KcPlanningList;
    el.userId = 0;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('scroll naar beneden');
  });

  it('laadt meer items bij scrollen naar de onderkant', async () => {
    store.planningItems = Array.from({ length: 55 }, (_, i) => item(i + 1, 1, { client_name: 'Klant ' + i }));
    const sc = document.createElement('div');
    sc.className = 'view-scroll';
    document.body.appendChild(sc);
    const el = document.createElement('kc-planning-list') as KcPlanningList;
    sc.appendChild(el);
    el.userId = 0;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.innerHTML).toContain('scroll naar beneden');

    Object.defineProperty(sc, 'scrollTop', { value: 400, configurable: true });
    Object.defineProperty(sc, 'clientHeight', { value: 500, configurable: true });
    Object.defineProperty(sc, 'scrollHeight', { value: 1000, configurable: true });
    sc.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(el.innerHTML).not.toContain('scroll naar beneden');
  });
});

describe('kc-planning-year-grid statussen', () => {
  function gridItem(id: number, month: number, status: string) {
    return {
      id, client_id: 1, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-01-31',
      status, notes: '', month, typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: status,
    } as unknown as PlanningItem;
  }

  it('kleurt de maand op de zwaarste status en lege maanden leeg', async () => {
    store.planningItems = [
      gridItem(1, 1, 'open'),
      gridItem(2, 1, 'bezig'),
      gridItem(3, 2, 'bezig'),
      gridItem(4, 3, 'concept'),
      gridItem(5, 4, 'wacht'),
      gridItem(6, 5, 'gereed'),
    ];
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    const html = grid.innerHTML as string;
    expect(html).toContain('p-cell-open');
    expect(html).toContain('p-cell-bezig');
    expect(html).toContain('p-cell-concept');
    expect(html).toContain('p-cell-wacht');
    expect(html).toContain('p-cell-gereed');
    expect(html).toContain('p-cell-empty');
  });

  it('toont het klantnummer in het grid-label', async () => {
    store.planningClients = [
      { id: 1, name: 'Brouwer BV', client_number: 'CLI-001' },
      { id: 2, name: 'Dijkstra & Zn', client_number: null },
    ] as unknown as Client[];
    store.planningItems = [gridItem(1, 1, 'open'), gridItem(2, 1, 'open')];
    store.planningItems[1].client_id = 2;
    renderPlanningYearGrid(1, 'Marco');
    const grid = document.getElementById('planning-year-grid') as KcPlanningYearGrid;
    await grid.updateComplete;
    const html = grid.innerHTML as string;
    expect(html).toContain('#CLI-001 Brouwer BV');
    expect(html).toContain('Dijkstra &amp; Zn');
    expect(html).not.toContain('#Dijkstra');
  });
});

describe('refreshPlanningData (race bij jaarwisseling)', () => {
  function deferred() {
    let resolve!: (v: unknown) => void;
    const promise = new Promise<unknown>(res => { resolve = res; });
    return { promise, resolve };
  }

  it('negeert een verouderde jaarrespons die ná de nieuwere binnenkomt', async () => {
    initPlanning();
    const yearSel = document.getElementById('planning-year-year') as HTMLSelectElement;

    const def2025 = deferred();
    const def2026 = deferred();
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockImplementation((_method: string, url: string) => {
      if (url.includes('year=2025')) return def2025.promise;
      if (url.includes('year=2026')) return def2026.promise;
      return Promise.resolve({ ok: true, data: [] }); // clients.php
    });

    // Twee overlappende refreshes: eerst 2025, meteen daarna 2026.
    yearSel.value = '2025';
    yearSel.dispatchEvent(new Event('change'));
    yearSel.value = '2026';
    yearSel.dispatchEvent(new Event('change'));

    // De nieuwste (2026) komt als eerste terug.
    def2026.resolve({
      ok: true,
      data: [{ id: 201, type: 'ib', status: 'open', deadline: '2026-05-01', client_id: 2, year: 2026, notes: '', client_name: 'Dijkstra & Zn' }],
    });
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));

    // De verouderde (2025) response landt daarna alsnog.
    def2025.resolve({
      ok: true,
      data: [{ id: 101, type: 'jaarrekening', status: 'open', deadline: '2026-12-31', client_id: 1, year: 2025, notes: '', client_name: 'Brouwer BV' }],
    });
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));

    const ids = store.planningItems.map(pi => pi.id);
    expect(ids).toContain(201);
    expect(ids).not.toContain(101);
  });

  it('past een latere jaarwisseling gewoon toe als die eerder binnenkomt', async () => {
    initPlanning();
    const yearSel = document.getElementById('planning-year-year') as HTMLSelectElement;

    const def2025 = deferred();
    const def2026 = deferred();
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockImplementation((_method: string, url: string) => {
      if (url.includes('year=2025')) return def2025.promise;
      if (url.includes('year=2026')) return def2026.promise;
      return Promise.resolve({ ok: true, data: [] }); // clients.php
    });

    yearSel.value = '2025';
    yearSel.dispatchEvent(new Event('change'));
    yearSel.value = '2026';
    yearSel.dispatchEvent(new Event('change'));

    // 2025 landt als eerste (natuurlijke volgorde)...
    def2025.resolve({
      ok: true,
      data: [{ id: 101, type: 'jaarrekening', status: 'open', deadline: '2026-12-31', client_id: 1, year: 2025, notes: '', client_name: 'Brouwer BV' }],
    });
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));

    // ...gevolgd door de nieuwste 2026.
    def2026.resolve({
      ok: true,
      data: [{ id: 201, type: 'ib', status: 'open', deadline: '2026-05-01', client_id: 2, year: 2026, notes: '', client_name: 'Dijkstra & Zn' }],
    });
    await new Promise(r => setTimeout(r, 0));
    await new Promise(r => setTimeout(r, 0));

    const ids = store.planningItems.map(pi => pi.id);
    expect(ids).toEqual([201]);
  });
});
