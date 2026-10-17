// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

import { apiRequest } from '../assets/api.ts';
import {
  suggestRiskClass,
  fetchWwftDossiers,
  fetchWwftClients,
  fetchWwftDossier,
  fetchWwftOsrResearch,
  fetchWwftSimplicateInfo,
  createWwftDossier,
  updateWwftDossier,
  deleteWwftDossier,
  initWwft,
  wwftAuditActorName,
  WWFT_RISK_FACTORS,
  WWFT_STATUS_LABELS,
} from '../assets/wwft.ts';

function apiOk<T>(data: T) {
  return { ok: true, data } as const;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('suggestRiskClass', () => {
  it('geeft laag bij alleen verlagende omstandigheden', () => {
    expect(suggestRiskClass(['beursgenoteerd'])).toBe('laag');
    expect(suggestRiskClass(['overheidsinstantie', 'eenvoudige_structuur'])).toBe('laag');
  });

  it('geeft standaard bij lege of alleen neutrale selectie', () => {
    expect(suggestRiskClass([])).toBe('normaal');
    expect(suggestRiskClass(['geldintensief'])).toBe('normaal');
    expect(suggestRiskClass(['grensoverschrijdend', 'niet-eu'])).toBe('normaal');
  });

  it('geeft hoog bij een hoog-gewicht indicator, óók met verlagende', () => {
    expect(suggestRiskClass(['sanctie', 'beursgenoteerd'])).toBe('hoog');
    expect(suggestRiskClass(['toezichthouder'])).toBe('hoog');
    expect(suggestRiskClass(['sector'])).toBe('hoog');
    expect(suggestRiskClass(['complex'])).toBe('hoog');
    expect(suggestRiskClass(['offshore'])).toBe('hoog');
    expect(suggestRiskClass(['hoogrisicoland'])).toBe('hoog');
  });

  it('verhoogt PEP niet automatisch naar hoog (verplichte maatregel, geen profielsprong)', () => {
    expect(suggestRiskClass(['pep'])).toBe('normaal');
    expect(suggestRiskClass(['pep', 'beursgenoteerd'])).toBe('laag');
  });

  it('verhoogt adverse media niet automatisch naar hoog (intern beleid, geen AMLR-grondslag)', () => {
    expect(suggestRiskClass(['adverse'])).toBe('normaal');
    expect(suggestRiskClass(['adverse', 'sanctie'])).toBe('hoog');
  });

  it('behandelt combinaties van factorcodes', () => {
    expect(suggestRiskClass(['pep', 'beursgenoteerd', 'niet-eu'])).toBe('normaal');
    expect(suggestRiskClass(['geldintensief', 'beursgenoteerd'])).toBe('normaal');
    expect(suggestRiskClass(['sanctie', 'eenvoudige_structuur'])).toBe('hoog');
  });
});

describe('API-wrappers', () => {
  it('fetchWwftDossiers vraagt de lijst zonder statusfilter', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } }),
    );
    const result = await fetchWwftDossiers();
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=list&page=1&page_size=50',
    );
    expect(result.data).toEqual([]);
  });

  it('fetchWwftDossiers zet een statusfilter', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } }),
    );
    await fetchWwftDossiers('nieuw');
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=list&status=nieuw&page=1&page_size=50',
    );
  });

  it('fetchWwftClients en fetchWwftDossier bouwen de juiste URL', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk([]),
    );
    await fetchWwftClients();
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=clients',
    );

    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ id: 7 }),
    );
    await fetchWwftDossier(7);
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=detail&id=7',
    );
  });

  it('fetchWwftSimplicateInfo bouwt de juiste URL en retourneert de data', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ kvk_number: '12345678', legal_form: 'BV', statutory_name: '  Test BV  ', entity_city: 'Venlo' }),
    );
    const result = await fetchWwftSimplicateInfo(3);
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=simplicate&client_id=3',
    );
    expect(result).toEqual({
      kvk_number: '12345678',
      legal_form: 'BV',
      statutory_name: 'Test BV',
      trade_name: null,
      entity_address_line: null,
      entity_postal_code: null,
      entity_city: 'Venlo',
      entity_country: null,
    });
  });

  it('fetchWwftSimplicateInfo geeft lege waarden bij ontbrekende data', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk(undefined),
    );
    const result = await fetchWwftSimplicateInfo(3);
    expect(result).toEqual({
      kvk_number: null,
      legal_form: null,
      statutory_name: null,
      trade_name: null,
      entity_address_line: null,
      entity_postal_code: null,
      entity_city: null,
      entity_country: null,
    });
  });

  it('createWwftDossier stuurt de client_id', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ id: 9 }),
    );
    const id = await createWwftDossier(3);
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/wwft.php', {
      action: 'create',
      client_id: 3,
    });
    expect(id).toBe(9);
  });

  it('createWwftDossier stuurt vooraf ingevulde Simplicate-gegevens mee', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ id: 9 }),
    );
    await createWwftDossier(3, { kvk_number: '12345678', legal_form: 'BV' });
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/wwft.php', {
      action: 'create',
      client_id: 3,
      kvk_number: '12345678',
      legal_form: 'BV',
    });
  });

  it('createWwftDossier slaat lege prefill-waarden over', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({ id: 9 }),
    );
    await createWwftDossier(3, { kvk_number: null, legal_form: '' });
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/wwft.php', {
      action: 'create',
      client_id: 3,
    });
  });

  it('updateWwftDossier en deleteWwftDossier gebruiken het juiste id', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk(undefined),
    );
    await updateWwftDossier(4, { risk_class: 'hoog' });
    expect(apiRequest).toHaveBeenCalledWith(
      'PUT',
      '/kantoor-dashboard/api/wwft.php?id=4',
      { risk_class: 'hoog' },
    );

    await deleteWwftDossier(4);
    expect(apiRequest).toHaveBeenCalledWith(
      'DELETE',
      '/kantoor-dashboard/api/wwft.php?id=4',
    );
  });

  it('fetchWwftOsrResearch leest de servervorm (camelCase) en verwerpt ongeldige hits', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
      apiOk({
        research: {
          id: 1,
          dossierId: 5,
          status: 'IN_PROGRESS',
          nextSearchAt: '2027-01-01',
          lastRunAt: '2026-09-25 10:00:00',
          lastRunBy: 2,
          reviewedBy: null,
          reviewedAt: null,
          researchLog: [
            {
              at: '2026-10-16 10:00:00',
              by: 2,
              byName: 'Medewerker',
              entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: 'financieel', query: '"Jan Jansen"', outcome: 'NO_HIT' },
            },
            // Oude regel zonder uitkomst blijft geldig; verminkte regel valt weg.
            {
              at: '2026-10-15 09:00:00',
              by: 2,
              byName: null,
              entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: 'financieel', query: '"Jan Jansen"' },
            },
            { at: '2026-10-15 09:00:00', by: 2 },
          ],
        },
        hits: [
          {
            id: 11,
            dossierId: 5,
            subjectType: 'UBO',
            subjectId: 'UBO-1',
            subjectLabel: 'Jan Jansen',
            category: 'strafrechtelijk',
            query: 'Jan Jansen',
            sourceName: 'NRC',
            url: null,
            title: null,
            foundAt: '2026-09-25 10:00:00',
            identityMatch: 'exact',
            sourceType: 'nieuws',
            sourceReliability: 'B',
            wwftRelevance: 'relevant',
            relevanceNote: null,
            riskFactorCategory: 'integriteit',
            outcome: 'PENDING',
            confirmedBy: null,
            confirmedAt: null,
          },
          // Onbekende categorie: wordt weggefilterd, niet getoond.
          { id: 12, dossierId: 5, subjectType: 'UBO', category: 'roddels', outcome: 'PENDING' },
        ],
      }),
    );
    const result = await fetchWwftOsrResearch(5);
    expect(apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/wwft.php?action=open_source_research&dossier_id=5',
    );
    expect(result.research?.nextSearchAt).toBe('2027-01-01');
    expect(result.research?.researchLog).toHaveLength(2);
    expect(result.research?.researchLog[0]).toMatchObject({ byName: 'Medewerker', entry: { outcome: 'NO_HIT' } });
    expect(result.research?.researchLog[1]?.byName).toBeNull();
    expect(result.hits).toHaveLength(1);
    expect(result.hits[0]).toMatchObject({ subjectLabel: 'Jan Jansen', outcome: 'PENDING' });
  });
});

describe('initWwft', () => {
  it('voegt het overzicht-component idempotent toe', () => {
    document.body.innerHTML = `
      <div id="view-wwft">
        <div id="wwft-host"></div>
      </div>`;
    if (!customElements.get('kc-wwft-overview')) {
      class Stub extends HTMLElement {}
      customElements.define('kc-wwft-overview', Stub);
    }
    initWwft();
    initWwft();
    const host = document.getElementById('wwft-host');
    expect(host?.querySelectorAll('kc-wwft-overview').length).toBe(1);
  });

  it('doet niets zonder view-wwft', () => {
    document.body.innerHTML = '<div></div>';
    expect(() => initWwft()).not.toThrow();
  });
});

describe('labels', () => {
  it('definieert labels voor elke status en elke risico-indicator', () => {
    expect(Object.keys(WWFT_STATUS_LABELS)).toHaveLength(6);
    expect(WWFT_RISK_FACTORS.some((f) => f.code === 'pep')).toBe(true);
    expect(WWFT_RISK_FACTORS.every((f) => f.code && f.label && f.group)).toBe(true);
  });
});

describe('wwftAuditActorName', () => {
  it('toont de naam, Systeem bij user_id 0 en een terugval bij verwijderde gebruikers', () => {
    expect(wwftAuditActorName({ user_id: 3, user_name: 'Marco' })).toBe('Marco');
    expect(wwftAuditActorName({ user_id: 0, user_name: null })).toBe('Systeem');
    expect(wwftAuditActorName({ user_id: 99, user_name: null })).toBe('Gebruiker 99');
  });
});
