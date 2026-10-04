// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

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
import { KcWwftDetail } from '../assets/components/wwft-detail.ts';
import { reviewEngine } from '../assets/wwft-workflow-engine.js';
import { RiskFactorRegistry } from '../assets/wwft-registries.ts';
import { store } from '../assets/store.ts';
import type { WwftDossierDetail, WwftMandatoryMeasure, WwftRiskFactorRecord, WwftStep } from '../assets/wwft.ts';

function detail(overrides: Partial<WwftDossierDetail> = {}): WwftDossierDetail {
  return {
    id: 5,
    client_id: 3,
    client_name: 'Test BV',
    client_number: '1024',
    dossier_status: 'nieuw',
    risk_class: 'standaard',
    risk_override: false,
    risk_reason: null,
    risk_factors: [],
    kvk_number: null,
    legal_form: null,
    purpose: null,
    conclusion: null,
    decision: null,
    next_review_date: null,
    created_at: '2026-09-25 10:00:00',
    updated_at: '2026-09-25 10:00:00',
    steps: [],
    ...overrides,
  };
}

async function settle(el: KcWwftDetail): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  await el.updateComplete;
}

async function makeDetail(
  d: WwftDossierDetail,
  ubo: unknown = null,
  measures: WwftMandatoryMeasure[] = [],
): Promise<KcWwftDetail> {
  vi.mocked(apiRequest).mockImplementation((async (
    method: string,
    url: string,
  ) => {
    if (url.includes('action=ubo_structure')) {
      return { ok: true, data: ubo } as never;
    }
    if (url.includes('action=users')) {
      return { ok: true, data: [{ id: 1, name: 'Test User' }, { id: 2, name: 'Test User 2' }] } as never;
    }
    if (url.includes('action=mandatory_measures')) {
      return { ok: true, data: measures } as never;
    }
    if (method === 'POST') {
      return { ok: true, data: {} } as never;
    }
    return { ok: true, data: d } as never;
  }) as never);
  document.body.innerHTML = '';
  const el = new KcWwftDetail();
  el.dossierId = d.id;
  document.body.appendChild(el);
  await settle(el);
  return el;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('KcWwftDetail', () => {
  it('toont klantnaam, status en de acht stappen in canonieke volgorde', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('Test BV');
    expect(el.textContent).toContain('Nieuw');
    expect(el.textContent).toContain('Standaard');
    expect(el.querySelector('.wwft-save-bar button[type="submit"]')?.textContent).toContain('Opslaan');
    const steps = Array.from(el.querySelectorAll('details.wwft-step'));
    expect(steps).toHaveLength(8);
    expect(steps.map((step) => step.dataset.stepNumber)).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '8',
    ]);
    expect(el.textContent).toContain('KvK-controle');
    expect(el.textContent).toContain('Actueel houden');
    expect(el.textContent).toContain('Risico’s beoordelen');
    expect(el.textContent).not.toContain('Stappen 1 t/m 8');
  });

  it('plaatst UBO, risico, conclusie en review bij hun canonieke stap', async () => {
    const el = await makeDetail(detail({ legal_form: 'bv' }));
    el.ubo = {
      nodes: [{ id: 'bv', name: 'Test BV', type: 'ENTITY' }],
      edges: [],
      rootNodeId: 'bv',
    };
    el.requestUpdate();
    await el.updateComplete;

    expect(el.querySelector('details[data-step-number="4"] .wwft-ubo-structure')).not.toBeNull();
    expect(el.querySelector('details[data-step-number="5"] #wwft-purpose')).not.toBeNull();
    expect(el.querySelector('details[data-step-number="6"] .wwft-risk-assessment')).not.toBeNull();
    expect(el.querySelector('details[data-step-number="7"] #wwft-conclusion')).not.toBeNull();
    expect(el.querySelector('details[data-step-number="8"] #wwft-next-review')).not.toBeNull();
  });

  it('toont AMLR-stapnotities alleen onder het AMLR-regime', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('WWFT');
    expect(el.textContent).not.toContain('AMLR: per tekenbevoegde');

    const amlr = await makeDetail(detail({ regime: 'AMLR', regime_effective_date: '2027-07-10' }));
    expect(amlr.textContent).toContain('AMLR');
    expect(amlr.textContent).toContain('AMLR: per tekenbevoegde');
  });

  it('laadt bestaande risicofactoren en toont het voorstel', async () => {
    const el = await makeDetail(detail({ risk_factors: ['pep'], risk_class: 'hoog' }));
    expect(el.textContent).toContain('Hoog');
    expect(el.querySelectorAll('input[type="checkbox"]:checked').length).toBe(1);
  });

  it('past het risicovoorstel aan op basis van een vinkje', async () => {
    const el = await makeDetail(detail());
    const result = el.querySelector<HTMLElement>('.wwft-risk-result')!;
    expect(result.textContent).toContain('Standaard');

    el.factors = ['sanctie'];
    el.requestUpdate();
    await el.updateComplete;
    expect(result.textContent).toContain('Hoog');
  });

  describe('canonical risicofactor-records', () => {
    it('verrijkt codes met registry-metadata', async () => {
      const el = await makeDetail(detail({ risk_factors: ['pep'] }));
      const records = (
        el as unknown as { _factorRecords: () => WwftRiskFactorRecord[] }
      )._factorRecords();

      expect(records).toHaveLength(1);
      // Geen verzonnen waarden: alles komt uit RiskFactorRegistry.
      const def = RiskFactorRegistry.getByCode('pep')!;
      expect(records[0].factorId).toBe(def.factorId);
      expect(records[0].category).toBe(def.category);
      expect(records[0].impact).toBe(def.impact);
      expect(records[0].legalBasis).toBe(def.legalBasis);
      expect(records[0].label).toBe(def.label);
      expect(records[0].assessedBy).toBeUndefined();
    });

    it('behoudt een onbekende code zonder verzonnen metadata', async () => {
      const el = await makeDetail(detail({ risk_factors: ['onbekende_code'] }));
      const records = (
        el as unknown as { _factorRecords: () => WwftRiskFactorRecord[] }
      )._factorRecords();

      expect(records).toEqual([
        {
          factorId: 'onbekende_code',
          category: '',
          code: 'onbekende_code',
          label: 'onbekende_code',
          impact: 'NEUTRAL',
        },
      ]);
    });

    it('slaat de records naar het canonical endpoint bij het opslaan', async () => {
      const el = await makeDetail(detail({ risk_factors: ['pep'] }));
      await (
        el as unknown as { _save: (e: Event) => Promise<void> }
      )._save({ preventDefault: vi.fn() } as unknown as Event);

      const post = vi
        .mocked(apiRequest)
        .mock.calls.find(
          (c) =>
            c[0] === 'POST' &&
            (c[2] as Record<string, unknown>)?.action === 'risk_factors',
        );
      expect(post).toBeDefined();
      const body = post![2] as Record<string, unknown>;
      expect(body.dossier_id).toBe(el.dossierId);
      const factors = body.factors as WwftRiskFactorRecord[];
      expect(factors).toHaveLength(1);
      expect(factors[0].code).toBe('pep');
      expect(factors[0].impact).toBe(RiskFactorRegistry.getByCode('pep')!.impact);
    });
  });

  it('verhoogt PEP niet automatisch naar hoog (wijzigt voorstel niet)', async () => {
    const el = await makeDetail(detail());
    el.factors = ['pep'];
    el.requestUpdate();
    await el.updateComplete;
    const result = el.querySelector<HTMLElement>('.wwft-risk-result')!;
    expect(result.textContent).toContain('Standaard');
  });

  it('wijst afwijking aan als de klasse verschilt van het voorstel', async () => {
    const el = await makeDetail(detail());
    expect(el._override).toBe(false);
    expect(el.textContent).not.toContain('Reden afwijking');

    el.factors = ['sanctie'];
    el.requestUpdate();
    await el.updateComplete;
    expect(el._override).toBe(true);
    expect(el.textContent).toContain('Reden afwijking');

    el.riskClassDraft = 'hoog';
    el.requestUpdate();
    await el.updateComplete;
    expect(el._override).toBe(false);
  });

  it('slaat dossiervelden en 8 stappen op, met standaard verwijzingsmappen', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('Bronverwijzing of nadere aanduiding');
    const renderRoot = (el as unknown as { renderRoot: ParentNode }).renderRoot;
    expect(renderRoot.querySelector('input[type="file"]')).toBeNull();
    el.draft!.relationship_ended_at = '2026-09-30';
    el.draft!.relationship_refused_at = '2026-09-29';
    const apiState = el as unknown as {
      _setStep: (n: number, patch?: Partial<WwftStep>) => void;
      _save: (e: Event) => Promise<void>;
    };
    apiState._setStep(2, {
      status: 'gereed',
      reference_detail: 'Organogram_2026.pdf',
      notes: 'Structuur vastgesteld',
    });

    expect(el._override).toBe(false);
    await apiState._save({ preventDefault: vi.fn() } as unknown as Event);

    const putCall = vi
      .mocked(apiRequest)
      .mock.calls.find((c) => c[0] === 'PUT');
    expect(putCall).toBeDefined();
    expect(putCall![1]).toBe('/kantoor-dashboard/api/wwft.php?id=5');

    const payload = putCall![2] as Record<string, unknown>;
    expect(payload.dossier_status).toBe('nieuw');
    expect(payload.risk_class).toBe('standaard');
    expect(payload.risk_override).toBe(false);
    expect(payload.relationship_ended_at).toBe('2026-09-30');
    expect(payload.relationship_refused_at).toBe('2026-09-29');
    const steps = payload.steps as WwftStep[];
    expect(steps).toHaveLength(8);
    const step2 = steps.find((s) => s.step_number === 2)!;
    expect(step2.status).toBe('gereed');
    expect(step2.reference_folder).toBe('T2');
    expect(step2.reference_detail).toBe('Organogram_2026.pdf');
    expect(step2.notes).toBe('Structuur vastgesteld');
    const step1 = steps.find((s) => s.step_number === 1)!;
    expect(step1.reference_folder).toBe('T1');
  });

  it('bewaart identiteitsverificatie in de data van stap 1', async () => {
    const el = await makeDetail(detail());
    const step1 = el.draft!.steps.find((step) => step.step_number === 1)!;
    step1.data = { extra: 'Bronnotitie behouden' };

    const values: Array<[string, string]> = [
      ['#wwft-identity-method', 'Controle aan de hand van document'],
      ['#wwft-identity-document-type', 'Paspoort'],
      ['#wwft-identity-document-number', 'NXT123456'],
      ['#wwft-identity-issue-date', '2024-04-12'],
      ['#wwft-identity-issue-place', 'Amsterdam'],
    ];
    for (const [selector, value] of values) {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
    }

    await (
      el as unknown as { _save: (e: Event) => Promise<void> }
    )._save({ preventDefault: vi.fn() } as unknown as Event);

    const put = vi.mocked(apiRequest).mock.calls.find((call) => call[0] === 'PUT');
    const payload = put![2] as { steps: WwftStep[] };
    const savedStep = payload.steps.find((step) => step.step_number === 1)!;
    expect(savedStep.data).toEqual({
      extra: 'Bronnotitie behouden',
      identityVerification: {
        method: 'Controle aan de hand van document',
        documentType: 'Paspoort',
        documentNumber: 'NXT123456',
        issueDate: '2024-04-12',
        issuePlace: 'Amsterdam',
      },
    });
  });

  it('toont senior-goedkeuring alleen aan de aparte rol en stuurt de toelichting mee', async () => {
    const previousUser = store.currentUser;
    const measure: WwftMandatoryMeasure = {
      measureId: 'PEP_ENHANCED_CDD',
      type: 'PEP_MEASURES',
      legalBasis: 'AMLR Art. 42',
      label: 'PEP Enhanced Due Diligence',
      description: 'Verscherpt cliëntenonderzoek',
      blocksCompletion: true,
      prohibitsRelationship: false,
      requiresSeniorApproval: true,
      appliesToProfiles: ['HIGH'],
      requiredActions: ['SENIOR_APPROVAL'],
      completed: true,
      status: 'COMPLETED',
    };

    try {
      store.currentUser = { id: 1, name: 'Beheerder', role: 'beheerder' };
      const adminView = await makeDetail(detail(), null, [measure]);
      expect(adminView.querySelector('.wwft-senior-approvals button')).toBeNull();

      store.currentUser = { id: 3, name: 'Senior', role: 'senior_goedkeurder' };
      const seniorView = await makeDetail(detail(), null, [measure]);
      const note = seniorView.querySelector<HTMLTextAreaElement>(
        '#senior-approval-PEP_ENHANCED_CDD',
      )!;
      note.value = 'Herkomst middelen en monitoring beoordeeld.';
      note.dispatchEvent(new Event('input', { bubbles: true }));
      await seniorView.updateComplete;
      seniorView.querySelector<HTMLButtonElement>('.wwft-senior-approvals button')!.click();
      await settle(seniorView);

      const approvalCall = vi.mocked(apiRequest).mock.calls.find(
        (call) =>
          call[0] === 'POST' &&
          (call[2] as Record<string, unknown>)?.action === 'senior_approval',
      );
      expect(approvalCall).toBeDefined();
      expect(approvalCall![2]).toMatchObject({
        dossier_id: 5,
        measure_id: 'PEP_ENHANCED_CDD',
        approval_note: 'Herkomst middelen en monitoring beoordeeld.',
      });
    } finally {
      store.currentUser = previousUser;
    }
  });

  it('leidt een weigeringdatum niet af uit de dossierstatus', async () => {
    const el = await makeDetail(detail({ dossier_status: 'geweigerd' }));
    expect(el.draft?.relationship_refused_at).toBeUndefined();
    expect(el.querySelector<HTMLInputElement>('#wwft-relationship-refused-at')?.value).toBe('');
  });

  it('slaat risico-afwijking inclusief reden en factoren op', async () => {
    const el = await makeDetail(detail());
    el.factors = ['geldintensief'];
    el.riskClassDraft = 'hoog';
    el.requestUpdate();
    await el.updateComplete;
    el.draft!.risk_reason = 'Contante inkomsten vereisen verscherpt onderzoek';
    await (
      el as unknown as { _save: (e: Event) => Promise<void> }
    )._save({ preventDefault: vi.fn() } as unknown as Event);

    const putCall = vi
      .mocked(apiRequest)
      .mock.calls.find((c) => c[0] === 'PUT');
    const payload = putCall![2] as Record<string, unknown>;
    expect(payload.risk_class).toBe('hoog');
    expect(payload.risk_override).toBe(true);
    expect(payload.risk_reason).toBe('Contante inkomsten vereisen verscherpt onderzoek');
    expect(payload.risk_factors).toEqual(['geldintensief']);
  });

  it('toont een foutmelding als het dossier niet wordt gevonden', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ ok: false, error: 'niet gevonden' } as never);
    document.body.innerHTML = '';
    const el = new KcWwftDetail();
    el.dossierId = 99;
    document.body.appendChild(el);
    await settle(el);
    expect(el.textContent).toContain('Dossier niet gevonden');
  });

  it('toont voortgang en concrete blokkades in de goedkeuringscheck', async () => {
    const el = await makeDetail(
      detail({
        dossier_status: 'nieuw',
        workflow: {
          allowed_statuses: ['in_onderzoek', 'goedgekeurd', 'geweigerd', 'verlopen', 'herbeoordeling'],
          approval_ready: false,
          approval_blocked_reasons: [
            'Alle 8 stappen dienen gereed te zijn (nog open: 1, 2, 3, 4, 5, 6, 7, 8).',
            'Niet alle verplichte maatregelen zijn afgerond (1 blokkerend).',
          ],
          missing_steps: [1, 2, 3, 4, 5, 6, 7, 8],
          blocking_measures: [
            { measure_id: 'PEP_ENHANCED_CDD', type: 'PEP_MEASURES', label: 'PEP Enhanced Due Diligence', status: 'PENDING' },
          ],
          open_cdd_failures: [],
          review_due: false,
        },
      }),
    );
    expect(el.textContent).toContain('Goedkeuringscheck');
    expect(el.textContent).toContain('0 van 8 stappen afgerond');
    expect(el.textContent).toContain('Nog af te ronden: KvK-controle, Organogram, Tekenbevoegden, UBO’s, Documenten en vragen, Risico’s beoordelen, Vastlegging en conclusie, Actueel houden');
    expect(el.textContent).toContain('PEP Enhanced Due Diligence — PENDING');
    expect(el.textContent).not.toContain('De server bepaalt');
    expect(el.textContent).not.toContain('Toegestane statusovergangen');
    expect(el.querySelector('.wwft-workflow-details')?.open).toBe(false);
    expect(el.textContent).toContain('Openstaande punten (9)');
  });

  it('laadt de gedeeltelijke gebeurtenislog pas bij openen en verbergt netwerkmetadata', async () => {
    const el = await makeDetail(detail());
    expect(
      vi.mocked(apiRequest).mock.calls.some((call) => String(call[1]).includes('action=audit_trail')),
    ).toBe(false);

    vi.mocked(apiRequest).mockResolvedValueOnce({
      ok: true,
      data: [{
        id: 9,
        dossier_id: 5,
        timestamp: '2026-10-01 12:00:00',
        user_id: 7,
        action: 'update',
        entity: 'wwft',
        entity_id: '5',
        field: 'dossier_status',
        old_value_json: '{"dossier_status":"nieuw"}',
        new_value_json: '{"dossier_status":"in_onderzoek"}',
        source: 'USER',
        regime: 'WWFT',
        workflow_version: 'v1.0',
        calculation_version: null,
        ip_address: '203.0.113.42',
        user_agent: 'Synthetic Browser Agent',
      }],
    } as never);

    const disclosure = el.querySelector<HTMLDetailsElement>('.wwft-audit-section > details')!;
    disclosure.open = true;
    disclosure.dispatchEvent(new Event('toggle'));
    await settle(el);

    expect(el.textContent).toContain('Gebeurtenislog (gedeeltelijk)');
    expect(el.textContent).toContain('Gebruiker 7');
    expect(el.textContent).toContain('dossier_status');
    expect(el.textContent).toContain('in_onderzoek');
    expect(el.textContent).not.toContain('203.0.113.42');
    expect(el.textContent).not.toContain('Synthetic Browser Agent');
  });

  it('toont een rustige bevestiging wanneer de server goedkeuring toestaat', async () => {
    const el = await makeDetail(
      detail({
        workflow: {
          allowed_statuses: ['goedgekeurd'],
          approval_ready: true,
          approval_blocked_reasons: [],
          missing_steps: [],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );

    expect(el.textContent).toContain('Geen systeemblokkade');
    expect(el.textContent).toContain('8 van 8 stappen afgerond');
    expect(el.textContent).toContain('Er zijn geen blokkades geregistreerd in het systeem.');
    expect(el.textContent).not.toContain('Alle voorwaarden voor goedkeuring zijn vervuld');
  });

  it('beperkt de statusopties tot toegestane werkstroomovergangen', async () => {
    const el = await makeDetail(
      detail({
        dossier_status: 'goedgekeurd',
        workflow: {
          allowed_statuses: ['herbeoordeling', 'verlopen'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
        },
      }),
    );
    const options = Array.from(
      el.querySelectorAll('#wwft-status option') as NodeListOf<HTMLOptionElement>,
    );
    expect(options.filter((o) => !o.disabled).map((o) => o.value)).toEqual([
      'goedgekeurd',
      'verlopen',
      'herbeoordeling',
    ]);
    expect(options.filter((o) => o.disabled).map((o) => o.value)).toEqual([
      'nieuw',
      'in_onderzoek',
      'geweigerd',
    ]);
  });

  it('waarschuwt bij een verlopen reviewtermijn', async () => {
    const el = await makeDetail(
      detail({
        next_review_date: '2020-01-01',
        workflow: {
          allowed_statuses: ['in_onderzoek', 'geweigerd', 'verlopen', 'herbeoordeling'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: true,
        },
      }),
    );
    expect(el.textContent).toContain('reviewdatum is verstreken; herbeoordeling is nodig');
  });

  it('berekent de reviewdatum via de ReviewEngine (geen eigen interval)', async () => {
    const el = await makeDetail(detail());
    const calc = (
      el as unknown as { _calcNextReview: (risk: string) => string }
    )._calcNextReview;
    const today = new Date().toISOString().slice(0, 10);
    expect(calc('hoog')).toBe(reviewEngine.calculateNextReviewDate('HIGH', today));
    expect(calc('standaard')).toBe(reviewEngine.calculateNextReviewDate('STANDARD', today));
    expect(calc('laag')).toBe(reviewEngine.calculateNextReviewDate('LOW', today));
  });

  it('registreert de toepasselijke RegulatoryContext bij het opslaan', async () => {
    const el = await makeDetail(detail());
    await (
      el as unknown as { _save: (e: Event) => Promise<void> }
    )._save({ preventDefault: vi.fn() } as unknown as Event);

    const postCall = vi
      .mocked(apiRequest)
      .mock.calls.find(
        (c) =>
          c[0] === 'POST' &&
          (c[2] as Record<string, unknown>)?.action === 'regulatory_context',
      );
    expect(postCall).toBeDefined();
    const context = (postCall![2] as Record<string, unknown>)
      .context as Record<string, unknown>;
    // De server leidt het regime af uit assessmentDate; de client mag daarom
    // geen framework meesturen die de enige bron van waarheid zou ondermijnen.
    expect(context.assessmentDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(context).not.toHaveProperty('framework');
    expect(context.applicableRulesetVersion).toBe('WWFT-2023');
    expect(Array.isArray(context.applicableArticles)).toBe(true);
  });

  describe('UBO-structuur', () => {
    const bv = detail({ legal_form: 'bv' });
    const struktuur = {
      nodes_json: [
        { id: 'Test BV', type: 'ENTITY', name: 'Test BV', isUbo: false },
        { id: 'Jan Jansen', type: 'PERSON', name: 'Jan Jansen', isUbo: false },
      ],
      edges_json: [
        { from: 'Test BV', to: 'Jan Jansen', ownershipPct: 60, controlPct: 0, controlType: 'SHARES' },
      ],
      root_node_id: 'Test BV',
      determination_status: 'SENIOR_OFFICIAL_DESIGNATED',
    };

    it('toont determinatie, eigendom én controle apart', async () => {
      const el = await makeDetail(bv, struktuur);
      expect(el.textContent).toContain('UBO-structuur (Art. 51-60)');
      expect(el.textContent).toContain('Determinatie:');
      expect(el.textContent).toContain('Jan Jansen');
      expect(el.textContent).toContain('eigendom 60%');
      expect(el.textContent).toContain('Aandelen');
    });

    it('bewaart bestaande UBO-identiteits- en verificatiegegevens bij aanpassen', async () => {
      const storedStructure = {
        ...struktuur,
        nodes_json: [
          struktuur.nodes_json[0],
          {
            ...struktuur.nodes_json[1],
            identifiers: [{ type: 'PASPOORT', value: 'N12345', issuingAuthority: 'Gemeente' }],
            address: {
              street: 'Voorbeeldstraat',
              houseNumber: '12',
              addition: 'A',
              postcode: '1234 AB',
              city: 'Utrecht',
              country: 'NL',
            },
            nationality: 'NL',
            fin: 'FIN-OLD',
            dateOfBirth: '1980-01-02',
            dataQuality: 'SELF_DECLARED',
          },
        ],
      };
      const el = await makeDetail(bv, storedStructure);
      const nodeEditor = el.querySelector<HTMLDetailsElement>(
        '.wwft-ubo-verification[data-node-id="Jan Jansen"]',
      )!;
      const fin = nodeEditor.querySelector<HTMLInputElement>('[data-ubo-field="fin"]')!;
      fin.value = 'FIN-NEW';
      fin.dispatchEvent(new Event('input'));
      const quality = nodeEditor.querySelector<HTMLSelectElement>('[data-ubo-field="data-quality"]')!;
      quality.value = 'VERIFIED';
      quality.dispatchEvent(new Event('change'));
      const street = nodeEditor.querySelector<HTMLInputElement>('[data-ubo-field="address-street"]')!;
      street.value = 'Nieuwe straat';
      street.dispatchEvent(new Event('input'));
      const identifierValue = nodeEditor.querySelector<HTMLInputElement>('[data-ubo-field="identifier-value-0"]')!;
      identifierValue.value = 'N67890';
      identifierValue.dispatchEvent(new Event('input'));

      await el.updateComplete;
      await (
        el as unknown as { _uboSave: (e: Event) => Promise<void> }
      )._uboSave({ preventDefault: vi.fn() } as unknown as Event);

      const post = vi.mocked(apiRequest).mock.calls.find(
        (call) => call[0] === 'POST' && (call[2] as Record<string, unknown>)?.action === 'ubo_structure',
      );
      const payload = post![2] as Record<string, unknown>;
      const nodes = payload.nodes as Array<Record<string, unknown>>;
      const jan = nodes.find((node) => node.id === 'Jan Jansen')!;
      expect(jan.fin).toBe('FIN-NEW');
      expect(jan.nationality).toBe('NL');
      expect(jan.dateOfBirth).toBe('1980-01-02');
      expect(jan.dataQuality).toBe('VERIFIED');
      expect(jan.address).toEqual({
        ...storedStructure.nodes_json[1].address,
        street: 'Nieuwe straat',
      });
      expect(jan.identifiers).toEqual([
        { type: 'PASPOORT', value: 'N67890', issuingAuthority: 'Gemeente' },
      ]);
    });

    it('leidt de UBO-conclusie af uit de keten (60% eigendom)', async () => {
      const el = await makeDetail(bv, struktuur);
      expect(el.textContent).toContain('Geïdentificeerde UBO');
      expect(el.textContent).toContain('Eigendomsbelang 60.00%');
    });

    it('markeert een node als UBO en slaat de beoordeling op', async () => {
      const el = await makeDetail(bv, struktuur);
      await (
        el as unknown as { _uboSave: (e: Event) => Promise<void> }
      )._uboSave({ preventDefault: vi.fn() } as unknown as Event);

      const post = vi
        .mocked(apiRequest)
        .mock.calls.find(
          (c) =>
            c[0] === 'POST' &&
            (c[2] as Record<string, unknown>)?.action === 'ubo_structure',
        );
      expect(post).toBeDefined();
      const payload = post![2] as Record<string, unknown>;
      expect(payload.client_id).toBe(3);
      const nodes = payload.nodes as Array<Record<string, unknown>>;
      const jan = nodes.find((n) => n.id === 'Jan Jansen')!;
      expect(jan.isUbo).toBe(true);
      const assessment = payload.assessment as Record<string, unknown>;
      expect(assessment.uboIdentified).toBe(true);
      expect(assessment.determinationStatus).toBe('SENIOR_OFFICIAL_DESIGNATED');
      expect(assessment.legalBasis).toContain('AMLR Art. 57');
    });

    it('registreert een node met zowel eigendom als controle', async () => {
      const el = await makeDetail(bv, struktuur);
      (
        el as unknown as { _setUboForm: (p: Record<string, unknown>) => void }
      )._setUboForm({
        name: 'Stichting Pensioenfonds',
        type: 'ENTITY',
        nodeOwnership: '35.5',
        nodeControl: '51',
        nodeControlType: 'VOTING',
      });
      (
        el as unknown as { _uboAddNode: (e: Event) => void }
      )._uboAddNode({ preventDefault: vi.fn() } as unknown as Event);
      await el.updateComplete;

      expect(el.ubo!.nodes).toHaveLength(3);
      const stichting = el.ubo!.nodes.find(
        (n) => n.id === 'Stichting Pensioenfonds',
      )!;
      expect(stichting.ownershipPct).toBe(35.5);
      expect(stichting.controlPct).toBe(51);
      expect(stichting.controlType).toBe('VOTING');
      expect(stichting.dataQuality).toBe('UNVERIFIED');
      expect(el.textContent).toContain('controle 51%');
    });

    it('weigert een relatie zonder volledige keuze', async () => {
      const el = await makeDetail(bv, struktuur);
      (
        el as unknown as { _setUboForm: (p: Record<string, unknown>) => void }
      )._setUboForm({ from: 'Jan Jansen', to: '' });
      (
        el as unknown as { _uboAddEdge: (e: Event) => void }
      )._uboAddEdge({ preventDefault: vi.fn() } as unknown as Event);
      expect(el.ubo!.edges).toHaveLength(1);
      const notice = vi.mocked(showNotice).mock.calls.at(-1)![0];
      expect(notice).toBe('Kies zowel de bron als de doelnode.');
    });

    it('bewaart de relatie-onderbouwing in evidence_json via de bestaande save', async () => {
      const el = await makeDetail(bv, struktuur);
      (
        el as unknown as { _setUboForm: (p: Record<string, unknown>) => void }
      )._setUboForm({
        from: 'Test BV',
        to: 'Jan Jansen',
        edgeOwnership: '60',
        edgeControl: '0',
        edgeControlType: 'SHARES',
        edgeEvidence: 'Gecontroleerd aandeelhoudersregister 2026',
      });
      (
        el as unknown as { _uboAddEdge: (e: Event) => void }
      )._uboAddEdge({ preventDefault: vi.fn() } as unknown as Event);
      await el.updateComplete;
      expect(el.uboForm.edgeEvidence).toBe('');

      await (
        el as unknown as { _uboSave: (e: Event) => Promise<void> }
      )._uboSave({ preventDefault: vi.fn() } as unknown as Event);
      const post = vi.mocked(apiRequest).mock.calls.find(
        (call) => call[0] === 'POST' && (call[2] as Record<string, unknown>)?.action === 'ubo_structure',
      );
      const payload = post![2] as Record<string, unknown>;
      const edges = payload.edges as Array<Record<string, unknown>>;
      expect(edges.at(-1)?.evidence).toEqual({ note: 'Gecontroleerd aandeelhoudersregister 2026' });
    });

    it('verwijdert een node samen met zijn relaties (wortel blijft)', async () => {
      const el = await makeDetail(bv, struktuur);
      (
        el as unknown as { _uboRemoveNode: (e: Event) => void }
      )._uboRemoveNode({
        preventDefault: vi.fn(),
        currentTarget: { dataset: { id: 'Test BV' } },
      } as unknown as Event);
      expect(el.ubo!.nodes).toHaveLength(2);

      (
        el as unknown as { _uboRemoveNode: (e: Event) => void }
      )._uboRemoveNode({
        preventDefault: vi.fn(),
        currentTarget: { dataset: { id: 'Jan Jansen' } },
      } as unknown as Event);
      expect(el.ubo!.nodes).toHaveLength(1);
      expect(el.ubo!.edges).toHaveLength(0);
    });

    it('verbergt de UBO-sectie bij een eenmanszaak en biedt auditbare legacy-opschoning', async () => {
      const el = await makeDetail(detail({ legal_form: 'eenmanszaak' }), struktuur);
      expect(el.textContent).not.toContain('UBO-structuur (Art. 51-60)');
      expect(el.querySelector('.wwft-ubo-legacy')).not.toBeNull();

      const clearButton = el.querySelector<HTMLButtonElement>(
        '.wwft-ubo-legacy button',
      )!;
      clearButton.click();
      await settle(el);

      const saveCall = vi.mocked(apiRequest).mock.calls.find(
        (call) =>
          call[0] === 'POST' &&
          (call[2] as Record<string, unknown>)?.action === 'ubo_structure',
      );
      expect(saveCall).toBeDefined();
      expect(saveCall![2]).toMatchObject({
        dossier_id: 5,
        client_id: 3,
        nodes: [],
        edges: [],
        assessment: {
          uboIdentified: false,
          determinationStatus: 'NOT_INVESTIGATED',
        },
      });
      expect(el.textContent).not.toContain('Oude UBO-gegevens gevonden');
    });
  });

  // F7: de bewaartermijn komt uit het snapshot van de server; de UI berekent
  // zelf geen datum en verwijdert niets.
  describe('bewaartermijn (F7)', () => {
    function retention(overrides: Partial<NonNullable<WwftDossierDetail['workflow']>['retention']>) {
      return {
        policy_years: 5,
        base_date: null,
        basis: null,
        retention_until: null,
        eligible: false,
        overdue: false,
        days_remaining: null,
        next_review_date: null,
        ...overrides,
      } as NonNullable<WwftDossierDetail['workflow']>['retention'];
    }

    function workflow(ret: NonNullable<WwftDossierDetail['workflow']>['retention']) {
      return {
        allowed_statuses: [],
        approval_ready: true,
        approval_blocked_reasons: [],
        missing_steps: [],
        blocking_measures: [],
        open_cdd_failures: [],
        review_due: false,
        next_review_date: null,
        retention: ret,
      };
    }

    it('start niet zonder vastgelegde einddatum van de relatie', async () => {
      const el = await makeDetail(detail({ workflow: workflow(retention({})) }));
      const note = el.querySelector('.wwft-retention');
      expect(note?.classList.contains('is-active')).toBe(true);
      expect(note?.textContent).toContain('nog niet gestart');
      expect(note?.textContent).toContain('5 jaar');
    });

    it('meldt een verstreken termijn en benadrukt dat er niets is verwijderd', async () => {
      const el = await makeDetail(
        detail({
          workflow: workflow(
            retention({
              base_date: '2015-06-15',
              basis: 'relationship_ended_at',
              retention_until: '2020-06-15',
              eligible: true,
              overdue: true,
              days_remaining: -1200,
            }),
          ),
        }),
      );
      const note = el.querySelector('.wwft-retention');
      expect(note?.classList.contains('is-overdue')).toBe(true);
      expect(note?.textContent).toContain('Bewaartermijn verstreken');
      expect(note?.textContent).toContain('Er is niets verwijderd of geanonimiseerd');
      expect(note?.textContent).toContain('beëindigd');
    });

    it('toont een resterende termijn bij een geweigerde relatie', async () => {
      const el = await makeDetail(
        detail({
          workflow: workflow(
            retention({
              base_date: '2026-02-10',
              basis: 'relationship_refused_at',
              retention_until: '2031-02-10',
              eligible: true,
              overdue: false,
              days_remaining: 900,
            }),
          ),
        }),
      );
      const note = el.querySelector('.wwft-retention');
      expect(note?.classList.contains('is-due')).toBe(false);
      expect(note?.textContent).toContain('Bewaartermijn loopt af');
      expect(note?.textContent).toContain('geweigerd');
      // De tekst loopt over regels; vergelijk op genormaliseerde witruimte.
      expect(note?.textContent?.replace(/\s+/g, ' ')).toContain('over 900 dagen');
    });

    it('blijft stil als de server geen retentiegegevens meelevert', async () => {
      const el = await makeDetail(detail());
      expect(el.querySelector('.wwft-retention')).toBeNull();
    });
  });
});