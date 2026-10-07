// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: vi.fn(),
}));

import { apiRequest } from '../assets/api.ts';
import { KcWwftOverview } from '../assets/components/wwft-overview.ts';
import { store } from '../assets/store.ts';
import type { WwftClient, WwftDossier, WwftRetentionOverview } from '../assets/wwft.ts';

function apiOk<T>(data: T) {
  return { ok: true, data } as const;
}

const clients: WwftClient[] = [
  { id: 1, name: 'Bouwbedrijf VOF', type: 'organization' },
  { id: 2, name: 'Jan Jansen', type: 'person' },
  { id: 3, name: 'Bakkerij B.V.', type: 'organization' },
];

async function settle(el: KcWwftOverview): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  await el.updateComplete;
}

async function makeOverview(): Promise<KcWwftOverview> {
  const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
  api.mockResolvedValueOnce(apiOk({ data: [] as WwftDossier[], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } }));
  api.mockResolvedValueOnce(apiOk(clients));
  document.body.innerHTML = '';
  const el = new KcWwftOverview();
  document.body.appendChild(el);
  await settle(el);
  return el;
}

function clientOptions(el: KcWwftOverview): string[] {
  return Array.from(el.querySelectorAll('.wwft-new-client option') as NodeListOf<HTMLOptionElement>)
    .filter((o) => o.value !== '')
    .map((o) => o.textContent?.trim() ?? '');
}

function toStringState(el: KcWwftOverview): { newClientId: number | '' } {
  return el as unknown as { newClientId: number | '' };
}

describe('KcWwftOverview klantfilter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // De filter wordt in localStorage bewaard; testvolgorde mag niet doorlopen.
    localStorage.removeItem('wwft-client-filter');
  });

  it('overleeft een dossier zonder risicoklasse met een eigen badge', async () => {
    // De server accepteert een lege risicoklasse (dan blijft de jaarlijkse
    // reviewtermijn gelden); de lijst mag daar niet op klappen.
    const el = await makeOverview();
    el.dossiers = [{
      id: 9,
      client_id: 1,
      client_name: 'Bouwbedrijf VOF',
      dossier_status: 'nieuw',
      risk_class: null,
      steps_done: 0,
      steps_total: 8,
      updated_at: '2026-09-29 09:00:00',
    } as unknown as WwftDossier];
    await settle(el);

    expect(el.textContent).toContain('Niet beoordeeld');
    expect(el.querySelector('.w-risk-onbekend')).not.toBeNull();
    expect(el.querySelector('.wwft-table tbody tr')).not.toBeNull();
  });

  it('toont alle klanten bij "Alles"', async () => {
    const el = await makeOverview();
    expect(clientOptions(el)).toEqual(['Bouwbedrijf VOF', 'Jan Jansen', 'Bakkerij B.V.']);
  });

  it('houdt de dossierlijst in een toegankelijke scrollcontainer zonder hard-deleteacties', async () => {
    const el = await makeOverview();
    el.dossiers = [{
      id: 4,
      client_id: 1,
      client_name: 'Bouwbedrijf VOF',
      dossier_status: 'nieuw',
      risk_class: 'standaard',
      steps_done: 0,
      steps_total: 8,
      updated_at: '2026-09-29 09:00:00',
    } as WwftDossier];
    await settle(el);
    const tableWrap = el.querySelector('.wwft-table-wrap');

    expect(tableWrap?.getAttribute('tabindex')).toBe('0');
    expect(tableWrap?.querySelectorAll('thead th')).toHaveLength(7);
    expect(el.querySelector('.wwft-head-actions')).not.toBeNull();
    expect(tableWrap?.querySelector('table.wwft-table')).not.toBeNull();
    expect(el.querySelector('tbody input[type="checkbox"]')).toBeNull();
    expect(el.querySelector('.w-btn-danger')).toBeNull();
    expect(el.querySelector('tbody button')?.textContent).toContain('Bekijk');
  });

  it('filtert op ondernemingen', async () => {
    const el = await makeOverview();
    const filter = el.querySelector('.wwft-filter-select')! as HTMLSelectElement;
    filter.value = 'organization';
    filter.dispatchEvent(new Event('change'));
    await settle(el);
    expect(clientOptions(el)).toEqual(['Bouwbedrijf VOF', 'Bakkerij B.V.']);
  });

  it('filtert op personen en reset de geselecteerde klant', async () => {
    const el = await makeOverview();
    const clientSel = el.querySelector('.wwft-new-client')! as HTMLSelectElement;
    clientSel.value = '1';
    clientSel.dispatchEvent(new Event('change'));
    await settle(el);
    expect(toStringState(el).newClientId).toBe(1);

    const filter = el.querySelector('.wwft-filter-select')! as HTMLSelectElement;
    filter.value = 'person';
    filter.dispatchEvent(new Event('change'));
    await settle(el);
    expect(toStringState(el).newClientId).toBe('');
    expect(clientOptions(el)).toEqual(['Jan Jansen']);
  });

  it('filtert de dossierlijst op het klanttype van het dossier', async () => {
    // Regressie: de filter mat ooit op de cliëntenlijst (alleen klanten zonder
    // dossier), waardoor elke filter behalve "Alles" een lege lijst gaf.
    const el = await makeOverview();
    el.dossiers = [
      {
        id: 1,
        client_id: 1,
        client_name: 'Bouwbedrijf VOF',
        client_type: 'organization',
        dossier_status: 'nieuw',
        risk_class: 'standaard',
        steps_done: 0,
        steps_total: 8,
        updated_at: '2026-09-29 09:00:00',
      },
      {
        id: 2,
        client_id: 2,
        client_name: 'Jan Jansen',
        client_type: 'person',
        dossier_status: 'nieuw',
        risk_class: 'standaard',
        steps_done: 0,
        steps_total: 8,
        updated_at: '2026-09-29 09:00:00',
      },
    ] as WwftDossier[];
    await settle(el);

    const rowNames = () =>
      Array.from(el.querySelectorAll('.wwft-table tbody .wwft-client-link') as NodeListOf<HTMLElement>)
        .map((a) => a.textContent?.trim());

    expect(rowNames()).toEqual(['Bouwbedrijf VOF', 'Jan Jansen']);

    const filter = el.querySelector('.wwft-filter-select')! as HTMLSelectElement;
    filter.value = 'organization';
    filter.dispatchEvent(new Event('change'));
    await settle(el);
    expect(rowNames()).toEqual(['Bouwbedrijf VOF']);

    filter.value = 'person';
    filter.dispatchEvent(new Event('change'));
    await settle(el);
    expect(rowNames()).toEqual(['Jan Jansen']);
  });
});

// F7: het bewaartermijn-overzicht toont verstreekte termijnen en verwijdert
// niets. Alleen de rol beheerder krijgt de optie.
describe('KcWwftOverview bewaartermijn (F7)', () => {
  const overview: WwftRetentionOverview = {
    policy_years: 5,
    total: 3,
    eligible: 2,
    overdue: 1,
    dossiers: [
      {
        dossier_id: 8,
        client_name: 'Bakkerij B.V.',
        dossier_status: 'afgerond',
        risk_class: 'laag',
        handler_id: 1,
        next_review_date: null,
        base_date: '2015-06-15',
        basis: 'relationship_ended_at',
        retention_until: '2020-06-15',
        eligible: true,
        overdue: true,
        days_remaining: null,
      },
      {
        dossier_id: 9,
        client_name: 'Bouwbedrijf VOF',
        dossier_status: 'geweigerd',
        risk_class: 'hoog',
        handler_id: 2,
        next_review_date: null,
        base_date: '2026-02-10',
        basis: 'relationship_refused_at',
        retention_until: '2031-02-10',
        eligible: true,
        overdue: false,
        days_remaining: 900,
      },
      {
        dossier_id: 10,
        client_name: 'Jan Jansen',
        dossier_status: 'nieuw',
        risk_class: 'standaard',
        handler_id: null,
        next_review_date: null,
        base_date: null,
        basis: null,
        retention_until: null,
        eligible: false,
        overdue: false,
        days_remaining: null,
      },
    ],
  };

  const previousUser = store.currentUser;

  afterEach(() => {
    store.currentUser = previousUser;
  });

  it('blijft verborgen voor een medewerker', async () => {
    store.currentUser = { id: 3, name: 'Medewerker', role: 'medewerker' };
    const el = await makeOverview();
    expect(el.querySelector('.wwft-retention-overview')).toBeNull();
  });

  it('toont dossiers met een einddatum en vermeldt dat er niets wordt verwijderd', async () => {
    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    const panel = el.querySelector('.wwft-retention-overview')!;
    expect(panel).not.toBeNull();

    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockResolvedValueOnce(apiOk(overview));
    panel.querySelector('button')!.dispatchEvent(new Event('click'));
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;

    expect(String(api.mock.calls.at(-1)?.[1])).toContain('action=retention_overview');
    const table = el.querySelector('.wwft-retention-table')!;
    expect(table).not.toBeNull();
    // Alleen dossiers met een einddatum hebben een bewaartermijn.
    expect(table.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(table.querySelector('tr.is-overdue')?.textContent).toContain('verstreken');
    expect(el.querySelector('.wwft-retention-meta')?.textContent).toContain('Er wordt niets verwijderd');
    expect(el.textContent).not.toContain('Verwijderen');
  });
});