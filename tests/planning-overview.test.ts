// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  LEGAL_FORM_LABELS: { bv: 'B.V.', nv: 'N.V.', vof: 'V.O.F.', cv: 'C.V.', maatschap: 'Maatschap', eenmanszaak: 'Eenmanszaak', stichting: 'Stichting', vereniging: 'Vereniging', cooperatie: 'Coöperatie' },
  legalFormLabel: (form: string) => (({ bv: 'B.V.', nv: 'N.V.', vof: 'V.O.F.', cv: 'C.V.', maatschap: 'Maatschap', eenmanszaak: 'Eenmanszaak', stichting: 'Stichting', vereniging: 'Vereniging', cooperatie: 'Coöperatie' } as Record<string,string>)[form] || form),
  PLANNING_TYPE_CFG: {
    ib: { code: 'IB', label: 'Aangifte IB' },
    vpb: { code: 'VPB', label: 'Aangifte VPB' },
  },
  PLANNING_STATUS_CFG: {
    open: { label: 'Open', class: 'p-status-open' },
    bezig: { label: 'Bezig', class: 'p-status-bezig' },
    gereed: { label: 'Gereed', class: 'p-status-gereed' },
  },
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: vi.fn(),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

import { KcPlanningOverview } from '../assets/components/planning-overview.ts';
import { store } from '../assets/store.ts';
import type { PlanningItem } from '../assets/store.ts';

function item(overrides: Partial<PlanningItem> = {}): PlanningItem {
  return {
    id: overrides.id ?? 1,
    type: overrides.type ?? 'ib',
    typeCode: overrides.typeCode ?? 'IB',
    status: overrides.status ?? 'open',
    deadline: overrides.deadline ?? '2026-06-15',
    user_id: overrides.user_id ?? null,
    statusLabel: overrides.statusLabel,
    ...overrides,
  } as unknown as PlanningItem;
}

function makeOverview() {
  document.body.innerHTML = '';
  const el = new KcPlanningOverview();
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  store.planningItems = [];
  store.planningClients = [];
  store.users = [{ id: 1, name: 'Anna' }];
  vi.clearAllMocks();
});

describe('KcPlanningOverview', () => {
  it('toont een lege-melding zonder planningitems', async () => {
    const el = makeOverview();
    await el.updateComplete;
    expect(el.textContent).toContain('Geen planningitems met deadline');
  });

  it('toont totalen per type en status met percentages', async () => {
    store.planningItems = [
      item({ id: 1, type: 'ib', typeCode: 'IB', status: 'open' }),
      item({ id: 2, type: 'ib', typeCode: 'IB', status: 'open' }),
      item({ id: 3, type: 'ib', typeCode: 'IB', status: 'gereed' }),
      item({ id: 4, type: 'vpb', typeCode: 'VPB', status: 'bezig' }),
    ];
    const el = makeOverview();
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('>IB<');
    expect(html).toContain('>VPB<');
    expect(html).toContain('Open');
    expect(html).toContain('Bezig');
    expect(html).toContain('Gereed');
    const rows = Array.from(el.querySelectorAll('tbody tr'));
    const ibRows = rows.filter(r => r.textContent.includes('IB'));
    expect(ibRows.length).toBe(2);
    expect(ibRows[0].textContent).toContain('33%');
    expect(ibRows[1].textContent).toContain('67%');
  });

  it('toont unieke klanten per rechtsvorm en deadline-maand, met Onbekend apart', async () => {
    store.planningClients = [
      { id: 1, name: 'BV Klant', legal_form: 'B.V.' },
      { id: 2, name: 'Onbekend Klant', legal_form: null },
    ];
    store.planningItems = [
      item({ id: 1, client_id: 1, year: 2026, deadline: '2026-10-03' }),
      item({ id: 2, client_id: 1, year: 2026, deadline: '2026-10-28', type: 'vpb' }),
      item({ id: 3, client_id: 2, year: 2026, deadline: '2026-11-12' }),
      item({ id: 4, client_id: 1, year: 2027, deadline: '2027-10-15' }),
    ];
    const el = makeOverview();
    el.year = 2026;
    await el.updateComplete;
    await el.updateComplete;
    const rows = Array.from(el.querySelectorAll('.planning-legal-form-grid tbody tr'));
    expect(rows.map(row => row.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('B.V.'), expect.stringContaining('Onbekend / niet ingevuld')]));
    const bvRow = rows.find(row => row.querySelector('.p-grid-client')?.textContent?.trim() === 'B.V.');
    const unknownRow = rows.find(row => row.querySelector('.p-grid-client')?.textContent?.trim() === 'Onbekend / niet ingevuld');
    expect(bvRow?.querySelectorAll('td')[10]?.textContent).toContain('1');
    expect(bvRow?.lastElementChild?.textContent).toBe('1');
    expect(unknownRow?.textContent).toContain('Onbekend / niet ingevuld');
    expect(unknownRow?.lastElementChild?.textContent).toBe('1');
  });

  it('herkent eenmanszaak/vereniging en groepeert personen zonder rechtsvorm als Particulier', async () => {
    store.planningClients = [
      { id: 1, name: 'Vereniging X', legal_form: 'vereniging', type: 'organization' },
      { id: 2, name: 'Jan Jansen', legal_form: null, type: 'person' },
      { id: 3, name: 'Piet Eenmanszaak', legal_form: 'eenmanszaak', type: 'organization' },
      { id: 4, name: 'Onbekende BV', legal_form: null, type: 'organization' },
    ] as typeof store.planningClients;
    store.planningItems = [
      item({ id: 1, client_id: 1, year: 2026, deadline: '2026-03-01' }),
      item({ id: 2, client_id: 2, year: 2026, deadline: '2026-03-01' }),
      item({ id: 3, client_id: 3, year: 2026, deadline: '2026-03-01' }),
      item({ id: 4, client_id: 4, year: 2026, deadline: '2026-03-01' }),
    ];
    const el = makeOverview();
    el.year = 2026;
    await el.updateComplete;
    await el.updateComplete;
    const labels = Array.from(el.querySelectorAll('.planning-legal-form-grid tbody tr .p-grid-client')).map((td) => td.textContent?.trim());
    expect(labels).toContain('Vereniging');
    expect(labels).toContain('Eenmanszaak');
    expect(labels).toContain('Particulier');
    expect(labels).toContain('Onbekend / niet ingevuld');
    expect(labels).not.toContain('vereniging');
    expect(labels).not.toContain('eenmanszaak');
  });

  it('dispatches details for the clicked legal-form month', async () => {
    store.planningClients = [{ id: 1, name: 'BV Klant', legal_form: 'bv' }];
    store.planningItems = [item({ id: 1, client_id: 1, year: 2026, deadline: '2026-10-15' })];
    const el = makeOverview();
    el.year = 2026;
    await el.updateComplete;
    await el.updateComplete;
    expect((el as unknown as { _monthlyLegalFormTotals: unknown[] })._monthlyLegalFormTotals).toHaveLength(1);
    const onDetail = vi.fn();
    el.addEventListener('show-legal-form-month-detail', onDetail);
    (el as unknown as { _onLegalFormMonthClick: (form: string, month: number) => void })._onLegalFormMonthClick('B.V.', 9);
    expect(onDetail).toHaveBeenCalledTimes(1);
    expect(onDetail.mock.calls[0][0].detail).toMatchObject({ form: 'B.V.', month: 9, year: 2026, items: [expect.objectContaining({ id: 1 })] });
  });

  it('dispatched show-type-detail met totalen per status en medewerker', () => {
    store.planningItems = [
      item({ id: 1, user_id: 1 }),
      item({ id: 2, status: 'gereed', user_id: 1 }),
      item({ id: 3, user_id: null }),
    ];
    const el = makeOverview();
    const onDetail = vi.fn();
    el.addEventListener('show-type-detail', onDetail);
    (el as unknown as { _onTypeClick: (type: string, typeCode: string) => void })._onTypeClick('ib', 'IB');
    expect(onDetail).toHaveBeenCalledTimes(1);
    const detail = onDetail.mock.calls[0][0].detail;
    expect(detail.type).toBe('ib');
    expect(detail.typeCode).toBe('IB');
    expect(detail.total).toBe(3);
    expect(detail.byStatus).toEqual({ open: 2, bezig: 0, concept: 0, wacht: 0, gereed: 1 });
    expect(detail.byUser[1].name).toBe('Anna');
    expect(detail.byUser[0].name).toBe('Niet toegewezen');
  });
});
