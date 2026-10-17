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
import { showNotice } from '../assets/render.ts';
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

  it('zet dossiers met openstaande bevindingen in de wachtrij van de reviewer', async () => {
    const el = await makeOverview();
    // De wachtrij geldt voor de reviewer van het dossier (id 7).
    const previousUser = store.currentUser;
    store.currentUser = { id: 7, name: 'Reviewer', role: 'medewerker' } as typeof store.currentUser;
    el.dossiers = [
      {
        id: 1,
        client_id: 1,
        client_name: 'Bouwbedrijf VOF',
        dossier_status: 'in_onderzoek',
        risk_class: 'normaal',
        steps_done: 4,
        steps_total: 8,
        osr_pending: 2,
        reviewer_id: 7,
        updated_at: '2026-09-29 09:00:00',
      },
      {
        id: 2,
        client_id: 2,
        client_name: 'Jan Jansen',
        dossier_status: 'in_onderzoek',
        risk_class: 'laag',
        steps_done: 4,
        steps_total: 8,
        osr_pending: 1,
        reviewer_id: 9,
        updated_at: '2026-09-29 09:00:00',
      },
      {
        id: 3,
        client_id: 3,
        client_name: 'Bakkerij B.V.',
        dossier_status: 'goedgekeurd',
        risk_class: 'laag',
        steps_done: 8,
        steps_total: 8,
        osr_pending: 0,
        reviewer_id: 7,
        updated_at: '2026-09-29 09:00:00',
      },
    ] as WwftDossier[];
    await settle(el);

    // Alleen het dossier waarvan de ingelogde gebruiker reviewer is en dat
    // openstaande bevindingen heeft, staat in de wachtrij.
    const queue = el.querySelector('.wwft-queue');
    expect(queue).not.toBeNull();
    const items = el.querySelectorAll('.wwft-queue-item');
    expect(items).toHaveLength(1);
    const itemText = (items[0].textContent ?? '').replace(/\s+/g, ' ').trim();
    expect(itemText).toContain('Bouwbedrijf VOF');
    expect(itemText).toContain('2 bevindingen te bevestigen');
    // Het andere dossier ligt bij een collega en wordt benoemd, niet geladen.
    expect(queue?.textContent).toContain('waar een collega de reviewer is');
    // In de tabel staat een teller per dossier.
    expect(el.querySelector('.w-badge-attention')?.textContent).toContain('2 te bevestigen');
    store.currentUser = previousUser;
  });

  it('houdt de dossierlijst in een toegankelijke scrollcontainer zonder hard-deleteacties', async () => {
    const el = await makeOverview();
    el.dossiers = [{
      id: 4,
      client_id: 1,
      client_name: 'Bouwbedrijf VOF',
      dossier_status: 'nieuw',
      risk_class: 'normaal',
      steps_done: 0,
      steps_total: 8,
      updated_at: '2026-09-29 09:00:00',
    } as WwftDossier];
    await settle(el);
    const tableWrap = el.querySelector('.wwft-table-wrap');

    expect(tableWrap?.getAttribute('tabindex')).toBe('0');
    // 8 kolommen: Klant, KvK, Status, Risico, Voortgang, Aandacht,
    // Volgende review en de actieknop.
    expect(tableWrap?.querySelectorAll('thead th')).toHaveLength(8);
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
        risk_class: 'normaal',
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
        risk_class: 'normaal',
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
        risk_class: 'normaal',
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
    expect(el.querySelector('.wwft-retention-meta')?.textContent).toContain('Er wordt niets automatisch verwijderd');
    expect(el.textContent).not.toContain('Verwijderen');
  });

  async function openRetention(el: KcWwftOverview) {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockResolvedValueOnce(apiOk(overview));
    el.querySelector('.wwft-retention-overview button')!.dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);
    return api;
  }

  const purgeScope = {
    dossier_id: 8,
    retention_until: '2020-06-15',
    policy_years: 5,
    basis: 'relationship_ended_at',
    tables: { wwft_identity_verifications: 1, wwft_steps: 0 },
    suspicions_anonymized: 1,
    dossier_columns_cleared: ['kvk_number'],
  };

  it('biedt alleen bij een verstreken termijn een purge-preview met bevestiging', async () => {
    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    const api = await openRetention(el);

    // Alleen het verstreken dossier krijgt een Opschonen-knop.
    const purgeButtons = [...el.querySelectorAll('.wwft-retention-table button')].filter((b) =>
      (b.textContent ?? '').includes('Opschonen'),
    );
    expect(purgeButtons).toHaveLength(1);

    api.mockResolvedValueOnce(apiOk({ dry_run: true, purged: false, purge_id: null, scope: purgeScope }));
    purgeButtons[0].dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);

    const lastPost = api.mock.calls.at(-1)?.[2] as Record<string, unknown>;
    expect(lastPost).toMatchObject({ action: 'retention_purge', dossier_id: 8, dry_run: true });
    const preview = el.querySelector('.wwft-purge-preview')!;
    expect(preview.textContent).toContain('Bakkerij B.V.');
    expect(preview.textContent).toContain('nog niets verwijderd');

    // Bevestigen stuurt de termijn uit de preview mee, zodat de server een
    // verouderde bevestiging kan weigeren.
    api.mockResolvedValueOnce(apiOk({ dry_run: false, purged: true, purge_id: 7, scope: purgeScope }));
    api.mockResolvedValueOnce(apiOk(overview));
    api.mockResolvedValueOnce(apiOk({ data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } }));
    api.mockResolvedValueOnce(apiOk(clients));
    api.mockResolvedValueOnce(apiOk([]));
    [...preview.querySelectorAll('button')]
      .find((b) => (b.textContent ?? '').includes('Definitief'))!
      .dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);
    await settle(el);

    const confirmPost = api.mock.calls
      .map((c) => c[2] as Record<string, unknown>)
      .find((body) => body?.action === 'retention_purge' && body?.dry_run === false);
    expect(confirmPost).toMatchObject({ dossier_id: 8, confirm: true, retention_until: '2020-06-15' });
    expect(el.querySelector('.wwft-purge-preview')).toBeNull();
  });

  it('verwerpt de preview bij Annuleren zonder iets te wissen', async () => {    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    const api = await openRetention(el);
    const callsBefore = api.mock.calls.length;

    api.mockResolvedValueOnce(apiOk({ dry_run: true, purged: false, purge_id: null, scope: purgeScope }));
    [...el.querySelectorAll('.wwft-retention-table button')]
      .find((b) => (b.textContent ?? '').includes('Opschonen'))!
      .dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);
    expect(el.querySelector('.wwft-purge-preview')).not.toBeNull();

    [...el.querySelectorAll('.wwft-purge-preview button')]
      .find((b) => (b.textContent ?? '').includes('Annuleren'))!
      .dispatchEvent(new Event('click'));
    await settle(el);

    expect(el.querySelector('.wwft-purge-preview')).toBeNull();
    expect(
      api.mock.calls.slice(callsBefore).some(
        (c) => (c[2] as Record<string, unknown>)?.action === 'retention_purge' && (c[2] as Record<string, unknown>)?.dry_run === false,
      ),
    ).toBe(false);
  });

  it('meldt een fout als de preview niet kan worden geladen', async () => {
    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    await openRetention(el);
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockRejectedValueOnce(new Error('Netwerkstuk'));
    [...el.querySelectorAll('.wwft-retention-table button')]
      .find((b) => (b.textContent ?? '').includes('Opschonen'))!
      .dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);

    expect(el.querySelector('.wwft-purge-preview')).toBeNull();
    expect(vi.mocked(showNotice)).toHaveBeenCalledWith('Netwerkstuk', 'error');
  });

  it('meldt een fout als het bevestigde opschonen mislukt', async () => {
    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    const api = await openRetention(el);

    api.mockResolvedValueOnce(apiOk({ dry_run: true, purged: false, purge_id: null, scope: purgeScope }));
    [...el.querySelectorAll('.wwft-retention-table button')]
      .find((b) => (b.textContent ?? '').includes('Opschonen'))!
      .dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);

    api.mockRejectedValueOnce(new Error('Purge geweigerd'));
    el.querySelector('.wwft-purge-preview button')!.dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);

    expect(vi.mocked(showNotice)).toHaveBeenCalledWith('Purge geweigerd', 'error');
    // De preview blijft staan, zodat de beheerder het opnieuw kan proberen.
    expect(el.querySelector('.wwft-purge-preview')).not.toBeNull();
  });

  it('toont een lege preview zonder tabelregels en een dossiernummer als terugval', async () => {
    store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
    const el = await makeOverview();
    await openRetention(el);

    el.purgeDossierId = 99;
    el.purgePreview = {
      dry_run: true,
      purged: false,
      purge_id: null,
      scope: {
        dossier_id: 99,
        retention_until: '2020-06-15',
        policy_years: 5,
        basis: 'relationship_ended_at',
        tables: {},
        suspicions_anonymized: 0,
        dossier_columns_cleared: [],
      },
    };
    await settle(el);

    const preview = el.querySelector('.wwft-purge-preview')!;
    expect(preview.textContent).toContain('dossier 99');
    expect(preview.textContent).toContain('verdwijnen 0 rijen');
  });
});

// Simplicate-prefill: entiteitsgegevens zijn een bewerkbare default; het
// dossier ontstaat pas na expliciete verificatie (reviewer verantwoordelijk).
describe('KcWwftOverview Simplicate-prefill', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Filter en mocks mogen niet doorlekken uit eerdere tests: zonder reset
    // staat de dropdown op het vorige klanttype en mist de testklant.
    localStorage.removeItem('wwft-client-filter');
  });

  const info = {
    kvk_number: '12345678',
    legal_form: 'bv',
    statutory_name: 'Prefill BV',
    trade_name: 'Prefill BV',
    entity_address_line: 'Hoofdstraat 12 A',
    entity_postal_code: '1234 AB',
    entity_city: 'Venlo',
    entity_country: 'Nederland',
  };

  async function selectClient(el: KcWwftOverview) {
    const api = apiRequest as unknown as ReturnType<typeof vi.fn>;
    api.mockResolvedValueOnce(apiOk(info));
    const sel = el.querySelector('.wwft-new-client')! as HTMLSelectElement;
    sel.value = '1';
    sel.dispatchEvent(new Event('change'));
    await settle(el);
    await settle(el);
    return api;
  }

  it('toont de ingeladen entiteitsgegevens en eist verificatie voor aanmaak', async () => {
    const el = await makeOverview();
    const api = await selectClient(el);
    expect(String(api.mock.calls.at(-1)?.[1])).toContain('action=simplicate');

    const verify = el.querySelector('.wwft-simplicate-verify')!;
    expect(verify.textContent).toContain('KvK 12345678');
    expect(verify.textContent).toContain('statutaire naam Prefill BV');
    expect(verify.textContent).toContain('Hoofdstraat 12 A');

    // Zonder verificatie geen dossier.
    el.querySelector('.wwft-new-dossier button')!.dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);
    expect(vi.mocked(showNotice)).toHaveBeenCalledWith(
      'Verifieer eerst de Simplicate-gegevens voordat u het dossier aanmaakt.',
      'warning',
    );
    expect(
      api.mock.calls.some(
        (c) => (c[2] as Record<string, unknown>)?.action === 'create',
      ),
    ).toBe(false);

    // Na verificatie gaan alle velden mee, met de herkomst erbij.
    api.mockResolvedValueOnce(apiOk({ id: 42 }));
    api.mockResolvedValueOnce(apiOk({ data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } }));
    api.mockResolvedValueOnce(apiOk(clients));
    const box = verify.querySelector('input[type="checkbox"]')! as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await settle(el);
    el.querySelector('.wwft-new-dossier button')!.dispatchEvent(new Event('click'));
    await settle(el);
    await settle(el);
    await settle(el);

    const post = api.mock.calls
      .map((c) => c[2] as Record<string, unknown>)
      .find((body) => body?.action === 'create');
    expect(post).toMatchObject({
      client_id: 1,
      kvk_number: '12345678',
      legal_form: 'bv',
      statutory_name: 'Prefill BV',
      trade_name: 'Prefill BV',
      entity_address_line: 'Hoofdstraat 12 A',
      entity_postal_code: '1234 AB',
      entity_city: 'Venlo',
      entity_country: 'Nederland',
      entity_data_source: 'Simplicate',
    });
  });
});
