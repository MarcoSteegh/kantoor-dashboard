// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  LEGAL_FORM_LABELS: {
    bv: 'B.V.',
    nv: 'N.V.',
    vof: 'V.O.F.',
    cv: 'C.V.',
    maatschap: 'Maatschap',
    eenmanszaak: 'Eenmanszaak',
    stichting: 'Stichting',
    vereniging: 'Vereniging',
    cooperatie: 'Coöperatie',
  },
  legalFormLabel: (form: string | null | undefined) => {
    if (!form) return '';
    const labels: Record<string, string> = {
      bv: 'B.V.',
      nv: 'N.V.',
      vof: 'V.O.F.',
      cv: 'C.V.',
      maatschap: 'Maatschap',
      eenmanszaak: 'Eenmanszaak',
      stichting: 'Stichting',
      vereniging: 'Vereniging',
      cooperatie: 'Coöperatie',
    };
    return labels[form?.toLowerCase()] || form;
  },
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: vi.fn(),
}));

import { apiRequest } from '../assets/api.ts';
import { showNotice } from '../assets/render.ts';
import { generatePdf, generateDocx, generateFilename, osrSearchLogLine } from '../assets/wwft-export.ts';
import type { WwftExportData } from '../assets/wwft-export.ts';
import { KcWwftDetail } from '../assets/components/wwft-detail.ts';
import type { WwftDossierDetail, WwftStep } from '../assets/wwft.ts';

function dossier(overrides: Partial<WwftDossierDetail> = {}): WwftDossierDetail {
  return {
    id: 5,
    client_id: 3,
    client_name: 'Test BV',
    client_number: '1024',
    dossier_status: 'goedgekeurd',
    risk_class: 'hoog',
    risk_override: false,
    risk_reason: null,
    risk_factors: [],
    risk_indicators_reviewed: false,
    kvk_number: '87654321',
    legal_form: 'bv',
    purpose: 'Aanvraag hypotheek',
    conclusion: 'Geen verhoogd risico',
    decision: 'Akkoord',
    next_review_date: '2027-01-01',
    created_at: '2026-09-25 10:00:00',
    updated_at: '2026-09-25 10:00:00',
    steps: [],
    ...overrides,
  };
}

function steps(): WwftStep[] {
  return [
    {
      step_number: 1,
      status: 'gereed',
      reference_folder: 'P0 - WWFT',
      reference_detail: 'paspoort.pdf',
      notes: 'geen afwijkingen',
      data: null,
    },
    { step_number: 2, status: 'open', reference_folder: 'P0 - WWFT', reference_detail: null, notes: null, data: null },
  ];
}

function exportData(overrides: Partial<WwftExportData> = {}): WwftExportData {
  return {
    dossier: dossier(),
    steps: steps(),
    uboStructure: {
      nodes: [{ id: 'Test BV', type: 'ENTITY', name: 'Test BV', ownershipPct: 100 }],
      edges: [],
      determinationStatus: 'DETERMINED',
    },
    screeningFindings: [
      { type: 'PEP_MATCH', details: 'PEP-status geraadpleegd', status: 'CONFIRMED_MATCH', regulatorySource: 'WET' },
    ],
    cddFailures: [
      {
        type: 'UBO_CANNOT_BE_ESTABLISHED',
        details: 'Eigenaren onbekend',
        status: 'OPEN',
        investigationSteps: [{ description: 'Kvk-uittraag opgevraagd', result: 'FAILED' }],
      },
    ],
    mandatoryMeasures: [
      { measureId: 'PEP_ENHANCED_CDD', label: 'Versterkte CDD', status: 'PENDING', blocksCompletion: true },
    ],
    ...overrides,
  };
}

describe('wwft-export', () => {
  describe('generatePdf', () => {
    it('levert een geldig PDF-document', async () => {
      const bytes = await generatePdf(exportData());
      expect(bytes.length).toBeGreaterThan(500);
      // PDF magic bytes: %PDF-
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('overleeft een dossier zonder UBO, screening of CDD-gegevens', async () => {
      const bytes = await generatePdf(
        exportData({ uboStructure: null, screeningFindings: null, cddFailures: null, mandatoryMeasures: null }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('accepteert meerdere bevindingen, failures en maatregelen', async () => {
      const bytes = await generatePdf(
        exportData({
          screeningFindings: [
            { type: 'PEP_MATCH', details: 'een', status: 'POTENTIAL_MATCH' },
            { type: 'ADVERSE_MEDIA', details: 'twee', status: 'CLEARED' },
            { type: 'SANCTIONS_MATCH', details: 'drie', status: 'FALSE_POSITIVE' },
          ],
          cddFailures: [
            { type: 'SOURCE_OF_FUNDS_UNCLEAR', details: 'a', status: 'OPEN', investigationSteps: [] },
            { type: 'PEP_NO_EXPLANATION', details: 'b', status: 'RESOLVED', investigationSteps: [] },
            { type: 'SENIOR_OFFICIAL_DESIGNATED', details: 'c', status: 'OPEN', investigationSteps: [] },
          ],
          mandatoryMeasures: [
            { measureId: 'PEP_ENHANCED_CDD', label: 'A', status: 'PENDING', blocksCompletion: true },
            { measureId: 'X', label: 'B', status: 'COMPLETED', blocksCompletion: false },
            { measureId: 'Y', label: 'C', status: 'WAIVED', blocksCompletion: true },
          ],
        }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('verwerkt een verouderd dossier zonder optionele velden', async () => {
      const bytes = await generatePdf(
        exportData({
          dossier: dossier({
            client_number: null,
            dossier_status: 'nieuw' as WwftDossierDetail['dossier_status'],
            risk_class: 'normaal',
            kvk_number: null,
            legal_form: null,
            purpose: null,
            conclusion: null,
            decision: null,
            next_review_date: null,
            risk_factors: [],
          }),
          steps: [{ step_number: 1, status: 'open', reference_folder: null, reference_detail: null, notes: null, data: null }],
          uboStructure: null,
          screeningFindings: null,
          cddFailures: null,
          mandatoryMeasures: null,
        }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('toont de ruwe code bij een onbekende dossierstatus of risicoklasse', async () => {
      const bytes = await generatePdf(
        exportData({
          dossier: dossier({
            dossier_status: 'toekomstige_status' as WwftDossierDetail['dossier_status'],
            risk_class: 'onbekend' as WwftDossierDetail['risk_class'],
          }),
        }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('neemt de risk-override, risicofactoren en UBO-velden over', async () => {
      const bytes = await generatePdf(
        exportData({
          dossier: dossier({ risk_override: true, risk_reason: 'omgekeerd beslist', risk_factors: ['pep', 'high_risk_country'] }),
          uboStructure: {
            nodes: [
              { id: 'A', type: 'ENTITY', name: 'A BV', isUbo: true, ownershipPct: 100, controlPct: 75, controlType: 'stemrecht' },
              { id: 'B', type: 'PERSON', name: 'B', controlPct: 50 },
            ],
            // 'C' staat niet in nodes: de export moet dan de id zelf tonen.
            edges: [{ from: 'A', to: 'C', ownershipPct: 100, controlPct: 100, controlType: 'eigendom' }],
            determinationStatus: 'SENIOR_OFFICIAL_DESIGNATED',
          },
          screeningFindings: [{ type: 'ADVERSE_MEDIA', details: 'krantenartikel' }],
          cddFailures: [
            { type: 'PEP_NO_EXPLANATION', investigationSteps: [{ description: 'geen verklaring' }, { description: 'herhaald', performedAt: '2026-09-25T10:00:00Z' }] },
          ],
          mandatoryMeasures: [],
        }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it('verwerkt een dossier zonder UBO-determinaties', async () => {
      const bytes = await generatePdf(
        exportData({ uboStructure: { nodes: [], edges: [], determinationStatus: null } }),
      );
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });

    it(' breekt de pagina af bij veel inhoud', async () => {
      const long: WwftStep[] = Array.from({ length: 60 }, (_, i) => ({
        step_number: i + 1,
        status: 'gereed',
        reference_folder: `Map ${i}`,
        reference_detail: `bestand-${i}.pdf`,
        notes: 'x'.repeat(120),
        data: null,
      }));
      const bytes = await generatePdf(exportData({ steps: long }));
      expect(bytes.length).toBeGreaterThan(500);
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    });
  });

  describe('generateDocx', () => {
    it('levert een niet-lege ZIP-container (PK-signatuur)', async () => {
      const blob = await generateDocx(exportData());
      expect(blob).toBeInstanceOf(Blob);
      expect(blob.size).toBeGreaterThan(500);
      const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      expect(head[0]).toBe(0x50); // 'P'
      expect(head[1]).toBe(0x4b); // 'K'
    });

    it('overleeft een dossier zonder optionele onderdelen', async () => {
      const blob = await generateDocx(
        exportData({ uboStructure: null, screeningFindings: null, cddFailures: null, mandatoryMeasures: null }),
      );
      expect(blob.size).toBeGreaterThan(500);
    });

    it('verwerkt een verouderd dossier zonder optionele velden', async () => {
      const blob = await generateDocx(
        exportData({
          dossier: dossier({
            client_number: null,
            dossier_status: 'toekomstige_status' as WwftDossierDetail['dossier_status'],
            risk_class: 'onbekend' as WwftDossierDetail['risk_class'],
            kvk_number: null,
            legal_form: null,
            purpose: null,
            conclusion: null,
            decision: null,
            next_review_date: null,
            risk_override: true,
            risk_reason: 'omgekeerd beslist',
            risk_factors: ['pep'],
          }),
          steps: [{ step_number: 1, status: 'open', reference_folder: null, reference_detail: null, notes: null, data: null }],
        }),
      );
      expect(blob.size).toBeGreaterThan(500);
    });

    it('neemt UBO-knooppunten, losse edges en lege maatregelenlijst over', async () => {
      const blob = await generateDocx(
        exportData({
          dossier: dossier({ risk_factors: [] }),
          uboStructure: {
            nodes: [
              { id: 'A', type: 'ENTITY', name: 'A BV', isUbo: true, ownershipPct: 100, controlPct: 75 },
              { id: 'B', type: 'PERSON', name: 'B' },
            ],
            edges: [{ from: 'A', to: 'C', ownershipPct: 100, controlPct: 100, controlType: 'eigendom' }],
            determinationStatus: null,
          },
          screeningFindings: [{ type: 'ADVERSE_MEDIA', details: 'krant' }],
          cddFailures: [{ type: 'PEP_NO_EXPLANATION', investigationSteps: [{ description: 'geen verklaring' }] }],
          mandatoryMeasures: [],
        }),
      );
      expect(blob.size).toBeGreaterThan(500);
    });

    it('verwerkt derden-onderzoek met en zonder motivering', async () => {      const withThirdParty = exportData({
        dossier: dossier({
          cdd_third_party: {
            type: 'reliance',
            institution: 'Bank NV',
            date: '2026-08-15',
            motivation: 'Huisbankonderzoek overgenomen.',
            responsibleId: 3,
          },
        }),
        identityVerifications: [
          {
            role: 'CLIENT',
            fullName: 'Bakker, J.',
            documentType: 'PASSPORT',
            documentNumber: 'NXT123456',
            documentValidUntil: '2030-01-01',
            identifiedAt: '2026-09-25',
            identificationMode: 'taken_over',
            modeReason: 'Overgenomen van de huisbank.',
          },
        ],
      });
      const blob = await generateDocx(withThirdParty);
      expect(blob.size).toBeGreaterThan(500);
      const bytes = await generatePdf(withThirdParty);
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');

      const withoutMotivation = exportData({
        dossier: dossier({
          cdd_third_party: {
            type: 'outsourcing',
            institution: 'Derdenkantoor BV',
            date: '2026-09-01',
            motivation: '',
            responsibleId: null,
          },
        }),
      });
      expect((await generateDocx(withoutMotivation)).size).toBeGreaterThan(500);
    });

    it('neemt Open Source Research met bevindingen over', async () => {
      const withOsr = exportData({
        osrResearch: {
          dossierId: 5,
          status: 'HIT',
          nextSearchAt: '2027-01-15',
          lastRunAt: '2026-09-25 10:00:00',
          lastRunBy: null,
          reviewedBy: 3,
          reviewedAt: '2026-09-26 11:00:00',
          hits: [],
          researchLog: [
            {
              at: '2026-10-16 10:00:00',
              by: 2,
              byName: 'Medewerker',
              entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: 'financieel', query: '"Jan Jansen"', outcome: 'NO_HIT' },
            },
          ],
        },
        osrHits: [
          {
            dossierId: 5,
            subjectType: 'UBO',
            subjectId: 'UBO-1',
            subjectLabel: 'Jan Jansen',
            category: 'strafrechtelijk',
            query: 'Jan Jansen fraude',
            sourceName: 'Nieuwsblad',
            url: 'https://example.nl/artikel',
            title: 'Vonnis Jan Jansen',
            foundAt: '2026-09-25 10:00:00',
            foundByName: 'Medewerker',
            identityMatch: 'waarschijnlijk',
            sourceType: 'nieuws',
            sourceReliability: 'C',
            wwftRelevance: 'relevant',
            relevanceNote: 'Mogelijk dezelfde persoon.',
            riskFactorCategory: 'integriteit',
            outcome: 'HIT',
            confirmedBy: 3,
            confirmedAt: '2026-09-26 11:00:00',
          },
        ],
      });
      const blob = await generateDocx(withOsr);
      expect(blob.size).toBeGreaterThan(500);
      const bytes = await generatePdf(withOsr);
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');

      // Zonder onderzoek en zonder bevindingen geen OSR-sectie, wel geldig.
      const withoutOsr = exportData({ osrResearch: null, osrHits: [] });
      expect((await generateDocx(withoutOsr)).size).toBeGreaterThan(500);
    });

    it('formateert het zoeklogboek met uitvoerder, moment en uitkomst', () => {
      expect(
        osrSearchLogLine({
          at: '2026-10-16 10:00:00',
          byName: 'Medewerker',
          entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: 'financieel', outcome: 'NO_HIT' },
        }),
      ).toContain('Jan Jansen (Financieel-economische criminaliteit): Geen bevinding, 16-10-2026 10:00 door Medewerker');
      expect(
        osrSearchLogLine({
          at: '2026-10-16 10:00:00',
          byName: null,
          entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: 'financieel' },
        }),
      ).toContain('uitkomst niet vastgelegd');
      expect(
        osrSearchLogLine({
          at: '2026-10-16 11:00:00',
          byName: 'Medewerker',
          entry: { subjectType: 'UBO', subjectId: 'UBO-1', subjectLabel: 'Jan Jansen', category: '', query: 'Jan Jansen', outcome: 'NO_HIT', engine: 'opensanctions' },
        }),
      ).toContain('Jan Jansen (OpenSanctions): Geen bevinding, 16-10-2026 11:00 door Medewerker');
    });
  });

  describe('generateFilename', () => {
    it('sanitizeert de klantnaam en voegt extensie/datum toe', () => {
      const name = generateFilename({ client_name: 'Test BV / Jan Jansen', client_number: '1024' }, 'pdf');
      expect(name).toMatch(/^WWFT_Test_BV___Jan_Jansen_1024_\d{4}-\d{2}-\d{2}\.pdf$/);
    });

    it('werkt zonder klantnummer', () => {
      const name = generateFilename({ client_name: 'Test BV', client_number: null }, 'docx');
      expect(name).toMatch(/^WWFT_Test_BV_\d{4}-\d{2}-\d{2}\.docx$/);
    });
  });
});

describe('KcWwftDetail export-acties', () => {
  async function makeDetail(): Promise<KcWwftDetail> {
    vi.mocked(apiRequest).mockImplementation((async (method: string, url: string) => {
      if (url.includes('action=ubo_structure')) return { ok: true, data: null } as never;
      if (url.includes('action=users')) return { ok: true, data: [{ id: 1, name: 'Test User' }] } as never;
      if (url.includes('action=screening_findings')) {
        return { ok: true, data: [{ type: 'PEP_MATCH', details: 'x' }] } as never;
      }
      if (url.includes('action=cdd_failures')) {
        return {
          ok: true,
          data: [
            { type: 'PEP_NO_EXPLANATION', details: 'y', status: 'OPEN', investigationSteps: [] },
          ],
        } as never;
      }
      if (url.includes('action=mandatory_measures')) {
        return {
          ok: true,
          data: [{ measureId: 'PEP_ENHANCED_CDD', label: 'Versterkte CDD', status: 'PENDING', blocksCompletion: true }],
        } as never;
      }
      if (method === 'POST') return { ok: true, data: {} } as never;
      return { ok: true, data: dossier() } as never;
    }) as never);

    document.body.innerHTML = '';
    const el = new KcWwftDetail();
    el.dossierId = 5;
    document.body.appendChild(el);
    await new Promise((r) => setTimeout(r, 0));
    await el.updateComplete;
    return el;
  }

  beforeEach(() => {
    vi.mocked(showNotice).mockClear();
  });

  it('toont PDF- en DOCX-knop', async () => {
    const el = await makeDetail();
    const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(buttons).toContain('PDF');
    expect(buttons).toContain('DOCX');
  });

  it('haalt ook de beoordelingsonderdelen op voor de export', async () => {
    const el = await makeDetail();
    const urls: string[] = [];
    vi.mocked(apiRequest).mockImplementation((async (method: string, url: string) => {
      urls.push(url);
      if (url.includes('action=ubo_structure')) return { ok: true, data: null } as never;
      if (url.includes('action=users')) return { ok: true, data: [] } as never;
      if (url.includes('action=screening_findings')) return { ok: true, data: [{
        finding_id: 'screen-1',
        type: 'PEP_MATCH',
        status: 'CONFIRMED_MATCH',
        details: 'PEP-match bevestigd',
        screened_at: '2026-09-25 10:00:00',
        screened_by: 1,
        source: 'register',
      }] } as never;
      if (url.includes('action=cdd_failures')) return { ok: true, data: [] } as never;
      if (url.includes('action=mandatory_measures')) return { ok: true, data: [{
        measureId: 'PEP_ENHANCED_CDD',
        label: 'PEP-maatregel',
        status: 'COMPLETED',
        blocksCompletion: true,
        requiresSeniorApproval: true,
        legalBasis: 'AMLR Art. 42',
        requiredActions: ['SENIOR_APPROVAL'],
        seniorApproval: { approvedBy: 3, approvedAt: '2026-09-25 11:00:00', note: 'Goedgekeurd' },
      }] } as never;
      if (url.includes('action=suspicions')) return { ok: true, data: [{
        suspicion_id: 'str-1',
        type: 'ML_SUSPICION',
        description: 'GEHEIME MELDINGSINHOUD',
        status: 'REPORTED',
        str_reported_at: '2026-09-25 12:00:00',
        str_reference: 'FIU-REF-1',
        legal_basis: 'Wwft art. 16',
        trigger: 'failed_cdd',
      }] } as never;
      if (url.includes('action=audit_trail')) {
        const offset = Number(new URL(url, 'http://test').searchParams.get('offset'));
        const row = (id: number) => ({
          id,
          dossier_id: 5,
          timestamp: '2026-09-25 13:00:00',
          user_id: 3,
          action: 'approve',
          entity: 'wwft_senior_approvals',
          entity_id: String(id),
          field: null,
          old_value_json: null,
          new_value_json: '{"approved_by":3}',
          source: 'USER',
          regime: 'AMLR',
          workflow_version: 'v1',
          calculation_version: null,
          ip_address: null,
          user_agent: null,
        });
        const page = offset === 0
          ? Array.from({ length: 100 }, (_, index) => row(index + 1))
          : [row(101)];
        return { ok: true, data: page } as never;
      }
      if (method === 'POST') return { ok: true, data: {} } as never;
      return { ok: true, data: dossier() } as never;
    }) as never);

    const data = await (
      el as unknown as { _exportData: () => Promise<WwftExportData | null> }
    )._exportData();

    expect(urls.some((u) => u.includes('action=screening_findings'))).toBe(true);
    expect(urls.some((u) => u.includes('action=cdd_failures'))).toBe(true);
    expect(urls.some((u) => u.includes('action=mandatory_measures'))).toBe(true);
    expect(urls.some((u) => u.includes('action=suspicions'))).toBe(true);
    expect(urls.some((u) => u.includes('action=audit_trail'))).toBe(true);
    expect(data?.mandatoryMeasures?.[0].seniorApproval?.approvedBy).toBe(3);
    expect(data?.screeningFindings?.[0].screenedAt).toBe('2026-09-25 10:00:00');
    expect(data?.suspicions?.[0]).toMatchObject({
      strReference: 'FIU-REF-1',
      legalBasis: 'Wwft art. 16',
      trigger: 'failed_cdd',
    });
    expect(data?.suspicions?.[0]).not.toHaveProperty('description');
    expect(data?.auditTrail).toHaveLength(101);
    expect(urls.filter((u) => u.includes('action=audit_trail'))).toHaveLength(2);
    expect(urls.some((u) => u.includes('offset=100'))).toBe(true);
  });

  it('start een download met de juiste bestandsnaam', async () => {
    const el = await makeDetail();

    const created: string[] = [];
    const clicks: string[] = [];
    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const node = origCreate(tag);
      if (tag === 'a') {
        created.push('a');
        node.click = () => clicks.push((node as HTMLAnchorElement).download);
      }
      return node;
    }) as never);
    URL.createObjectURL = vi.fn(() => 'blob:test');
    URL.revokeObjectURL = vi.fn();

    // De URL wordt pas na 1s ingetrokken (browsers breken anders de download af).
    vi.useFakeTimers();
    await (el as unknown as { _exportPdf: () => Promise<void> })._exportPdf();
    await vi.advanceTimersByTimeAsync(1100);
    vi.useRealTimers();

    expect(created).toContain('a');
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toMatch(/^WWFT_Test_BV_1024_\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  });

  it('meldt een exportfout in plaats van stil te falen', async () => {
    const el = await makeDetail();
    (
      el as unknown as { _exportData: () => Promise<WwftExportData | null> }
    )._exportData = async () => {
      throw new Error('netwerkstoring');
    };

    await (el as unknown as { _exportPdf: () => Promise<void> })._exportPdf();

    expect(showNotice).toHaveBeenCalledWith('netwerkstoring', 'error');
  });
});
