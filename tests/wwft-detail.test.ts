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
    risk_class: 'normaal',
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
  identities: unknown[] = [],
  osr: unknown = null,
  registerCheck: unknown = null,
): Promise<KcWwftDetail> {
  vi.mocked(apiRequest).mockImplementation((async (
    method: string,
    url: string,
  ) => {
    if (url.includes('action=ubo_structure')) {
      return { ok: true, data: ubo } as never;
    }
    if (url.includes('action=ubo_register_check') && method === 'GET') {
      return { ok: true, data: registerCheck } as never;
    }
    if (url.includes('action=users')) {
      return { ok: true, data: [{ id: 1, name: 'Test User' }, { id: 2, name: 'Test User 2' }] } as never;
    }
    if (url.includes('action=mandatory_measures')) {
      return { ok: true, data: measures } as never;
    }
    if (url.includes('action=identity_verifications')) {
      return { ok: true, data: identities } as never;
    }
    if (url.includes('action=open_source_research')) {
      return { ok: true, data: osr } as never;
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
    expect(el.textContent).toContain('Normaal');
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

  it('toont voor een particulier alleen de kernstappen en meldt de structuurstappen als niet van toepassing', async () => {
    const el = await makeDetail(
      detail({
        legal_form: null,
        workflow: {
          client_category: 'particulier',
          applicable_steps: [5, 6, 7, 8],
          allowed_statuses: ['in_onderzoek', 'goedgekeurd'],
          approval_ready: false,
          approval_blocked_reasons: ['Alle toepasselijke stappen dienen gereed te zijn (nog open: 5, 6, 7, 8).'],
          missing_steps: [5, 6, 7, 8],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );
    const steps = Array.from(el.querySelectorAll('details.wwft-step'));
    expect(steps.map((step) => step.dataset.stepNumber)).toEqual(['5', '6', '7', '8']);
    expect(el.querySelector('[data-applicability-note]')).not.toBeNull();
    expect(el.textContent).toContain('Niet van toepassing voor deze cliënt:');
    expect(el.textContent).toContain('KvK-controle, Organogram, Tekenbevoegden, UBO’s');
    expect(el.querySelector('details[data-step-number="4"]')).toBeNull();
    expect(el.textContent).toContain('0 van 4 stappen afgerond');
    expect(el.textContent).toContain('Nog af te ronden: Documenten en vragen, Risico’s beoordelen, Vastlegging en conclusie, Actueel houden');
  });

  it('blokkeert KvK-nummer en rechtsvorm voor een particulier, maar niet voor een eenmanszaak', async () => {
    const particulier = await makeDetail(
      detail({
        legal_form: null,
        workflow: {
          client_category: 'particulier',
          applicable_steps: [5, 6, 7, 8],
          allowed_statuses: ['in_onderzoek', 'goedgekeurd'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [5, 6, 7, 8],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );
    const kvk = particulier.querySelector<HTMLInputElement>('#wwft-kvk');
    const legalForm = particulier.querySelector<HTMLInputElement>('#wwft-legal-form');
    expect(kvk?.disabled).toBe(true);
    expect(legalForm?.disabled).toBe(true);
    expect(particulier.textContent).toContain('een particulier heeft geen KvK-nummer');

    const eenmanszaak = await makeDetail(
      detail({
        legal_form: 'eenmanszaak',
        workflow: {
          client_category: 'eenmanszaak',
          applicable_steps: [1, 5, 6, 7, 8],
          allowed_statuses: ['in_onderzoek', 'goedgekeurd'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [1, 5, 6, 7, 8],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );
    expect(eenmanszaak.querySelector<HTMLInputElement>('#wwft-kvk')?.disabled).toBe(false);
    expect(eenmanszaak.querySelector<HTMLInputElement>('#wwft-legal-form')?.disabled).toBe(false);
  });

  it('toont voor een eenmanszaak de KvK-controle plus kernstappen, zonder de overige structuurstappen', async () => {
    const el = await makeDetail(
      detail({
        legal_form: 'eenmanszaak',
        workflow: {
          client_category: 'eenmanszaak',
          applicable_steps: [1, 5, 6, 7, 8],
          allowed_statuses: ['in_onderzoek', 'goedgekeurd'],
          approval_ready: false,
          approval_blocked_reasons: ['Alle toepasselijke stappen dienen gereed te zijn (nog open: 1, 5, 6, 7, 8).'],
          missing_steps: [1, 5, 6, 7, 8],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );
    const steps = Array.from(el.querySelectorAll('details.wwft-step'));
    expect(steps.map((step) => step.dataset.stepNumber)).toEqual(['1', '5', '6', '7', '8']);
    const note = el.querySelector('[data-applicability-note]');
    expect(note?.textContent).toContain('eenmanszaak');
    expect(el.querySelector('details[data-step-number="2"]')).toBeNull();
    expect(el.textContent).toContain('0 van 5 stappen afgerond');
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

  it('gebruikt per stap een specifiek label en invulvoorbeeld voor "Extra gegevens"', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('Uitkomst KvK-controle');
    expect(el.textContent).toContain('Inhoud organogram');
    expect(el.textContent).toContain('Tekenbevoegdheden');
    expect(el.textContent).toContain('UBO-bevindingen (aanvullend)');
    expect(el.textContent).toContain('Documenten en antwoorden');
    expect(el.textContent).toContain('Risico-onderbouwing');
    expect(el.textContent).toContain('Onderbouwing');
    expect(el.textContent).toContain('Wat is geactualiseerd');
    expect(el.textContent).not.toContain('Extra gegevens (bijv.');
    const stap5Veld = el.querySelectorAll('details[data-step-number="5"] textarea')[1] as HTMLTextAreaElement | null;
    expect(stap5Veld?.placeholder).toContain('Statuten');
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
    expect(result.textContent).toContain('Normaal');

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
    expect(result.textContent).toContain('Normaal');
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

  it('slaat dossiervelden en 8 stappen op, met vaste opslagmap P0 - WWFT', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('Bestandsnaam / bronverwijzing');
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
    expect(payload.risk_class).toBe('normaal');
    expect(payload.risk_override).toBe(false);
    expect(payload.relationship_ended_at).toBe('2026-09-30');
    expect(payload.relationship_refused_at).toBe('2026-09-29');
    const steps = payload.steps as WwftStep[];
    expect(steps).toHaveLength(8);
    const step2 = steps.find((s) => s.step_number === 2)!;
    expect(step2.status).toBe('gereed');
    expect(step2.reference_folder).toBe('P0 - WWFT');
    expect(step2.reference_detail).toBe('Organogram_2026.pdf');
    expect(step2.notes).toBe('Structuur vastgesteld');
    const step1 = steps.find((s) => s.step_number === 1)!;
    expect(step1.reference_folder).toBe('P0 - WWFT');
  });

  it('verwijdert de identiteitsvelden uit stap 1 en bewaart ze in een eigen onderdeel', async () => {
    const el = await makeDetail(detail(), null, [], [
      {
        personKey: 'PERSON-1',
        role: 'CLIENT',
        fullName: 'Bakker, J.',
        documentType: 'PASSPORT',
        documentNumber: 'NXT123456',
        documentIssueDate: '2024-04-12',
        documentIssuePlace: 'Amsterdam',
        documentValidUntil: '2030-01-01',
        identifiedAt: '2026-09-25',
        identifiedBy: 1,
        documentExpired: false,
      },
    ]);

    // Stap 1 bevat geen identiteitsvelden meer.
    const step1 = el.draft!.steps.find((step) => step.step_number === 1)!;
    expect(step1.data?.identityVerification).toBeUndefined();
    expect(el.querySelector('#wwft-identity-method')).toBeNull();
    expect(el.querySelector('#wwft-identity-document-number')).toBeNull();

    // Het eigen onderdeel toont de vastgelegde persoon.
    expect(el.querySelector('.wwft-identity-section')).not.toBeNull();
    expect(el.textContent).toContain('Identificatie en verificatie');
    const name = el.querySelector<HTMLInputElement>('#wwft-identity-name-0')!;
    expect(name.value).toBe('Bakker, J.');

    name.value = 'Bakker, Jeroen';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const form = [...el.querySelectorAll<HTMLButtonElement>('.wwft-identity-actions button')].find(
      (b) => (b.textContent ?? '').includes('Identificatie opslaan'),
    )!;
    form.click();
    await settle(el);

    const post = vi.mocked(apiRequest).mock.calls.find(
      (call) =>
        call[0] === 'POST' &&
        (call[2] as Record<string, unknown>)?.action === 'identity_verifications',
    );
    expect(post).toBeDefined();
    const payload = post![2] as {
      dossier_id: number;
      persons: Array<Record<string, unknown>>;
    };
    expect(payload.dossier_id).toBe(5);
    expect(payload.persons).toHaveLength(1);
    expect(payload.persons[0]).toMatchObject({
      personKey: 'PERSON-1',
      role: 'CLIENT',
      fullName: 'Bakker, Jeroen',
      documentType: 'PASSPORT',
      documentNumber: 'NXT123456',
    });
    // Afgeleide en actorvelden worden niet door de client meegestuurd.
    expect(payload.persons[0].documentExpired).toBeUndefined();
    expect(payload.persons[0].identifiedBy).toBeUndefined();
    expect(payload.persons[0].id).toBeUndefined();
  });

  it('voegt een lege persoon toe zonder personKey, zodat de server de sleutel kiest', async () => {
    const el = await makeDetail(detail());

    el.querySelector<HTMLButtonElement>('.wwft-identity-actions button.btn-sm')!.click();
    await el.updateComplete;

    expect(el.textContent).toContain('Nog niet opgeslagen');

    const docNumber = el.querySelector<HTMLInputElement>('#wwft-identity-docnumber-0')!;
    docNumber.value = 'ID9876543';
    docNumber.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    [...el.querySelectorAll<HTMLButtonElement>('.wwft-identity-actions button')]
      .find((b) => (b.textContent ?? '').includes('Identificatie opslaan'))!
      .click();
    await settle(el);

    const post = vi.mocked(apiRequest).mock.calls.find(
      (call) =>
        call[0] === 'POST' &&
        (call[2] as Record<string, unknown>)?.action === 'identity_verifications',
    );
    const payload = post![2] as { persons: Array<Record<string, unknown>> };
    expect(payload.persons[0].personKey).toBeUndefined();
    expect(payload.persons[0].documentNumber).toBe('ID9876543');
    expect(payload.persons[0].role).toBe('CLIENT');
  });

  it('markeert een verlopen identiteitsbewijs en verwijdert een persoon', async () => {
    const el = await makeDetail(detail(), null, [], [
      {
        personKey: 'PERSON-1',
        role: 'REPRESENTATIVE',
        fullName: 'De Vries, P.',
        documentType: 'ID_CARD',
        documentNumber: 'ID1112223',
        documentValidUntil: '2020-01-01',
        identifiedAt: '2019-01-01',
        identifiedBy: 2,
        documentExpired: true,
      },
      {
        personKey: 'PERSON-2',
        role: 'UBO',
        fullName: 'Smit, A.',
        documentType: 'PASSPORT',
        documentNumber: 'NXT0000001',
        documentValidUntil: '2031-01-01',
        identifiedAt: '2026-09-25',
        identifiedBy: 2,
        documentExpired: false,
      },
    ]);

    expect(el.querySelectorAll('.wwft-identity-item')).toHaveLength(2);
    expect(el.querySelector('.wwft-identity-item.is-expired')).not.toBeNull();
    expect(el.textContent).toContain('Er is een identiteitsbewijs verlopen.');

    el.querySelectorAll<HTMLButtonElement>('.btn-danger')[0].click();
    await el.updateComplete;

    expect(el.querySelectorAll('.wwft-identity-item')).toHaveLength(1);
    expect(el.querySelector<HTMLInputElement>('#wwft-identity-name-0')!.value).toBe(
      'Smit, A.',
    );
  });

  it('waarschuwt wanneer de identificatie niet geladen kon worden', async () => {
    vi.mocked(apiRequest).mockImplementation((async (method: string, url: string) => {
      if (url.includes('action=identity_verifications')) {
        throw new Error('netwerkfout');
      }
      if (url.includes('action=ubo_structure')) return { ok: true, data: null } as never;
      if (url.includes('action=users')) return { ok: true, data: [] } as never;
      if (url.includes('action=mandatory_measures')) return { ok: true, data: [] } as never;
      if (method === 'POST') return { ok: true, data: {} } as never;
      return { ok: true, data: detail() } as never;
    }) as never);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    document.body.innerHTML = '';
    const el = new KcWwftDetail();
    el.dossierId = 5;
    document.body.appendChild(el);
    await settle(el);

    expect(el.querySelector('.wwft-identity-section .field-error')).not.toBeNull();
    expect(
      [...el.querySelectorAll<HTMLButtonElement>('.wwft-identity-actions button')].find((b) =>
        (b.textContent ?? '').includes('Identificatie opslaan'),
      )!.disabled,
    ).toBe(true);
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
    // De teller telt de zichtbare regels: de 8 openstaande staper staan als
    // één regel, plus de ene blokkerende maatregel. Geen som van losse stappen,
    // want die leverde een teller boven het aantal stappen (13 bij 8 stappen).
    expect(el.textContent).toContain('Openstaande punten (2)');
    const regels = el.querySelectorAll('.wwft-workflow-blockers li');
    expect(regels).toHaveLength(2);
    expect(el.textContent).toContain(`Openstaande punten (${regels.length})`);
  });

  it('telt geen stappen dubbel in de teller van de openstaande punten', async () => {
    const el = await makeDetail(
      detail({
        dossier_status: 'nieuw',
        workflow: {
          allowed_statuses: ['in_onderzoek', 'goedgekeurd'],
          approval_ready: false,
          approval_blocked_reasons: [
            'Alle 8 stappen dienen gereed te zijn (nog open: 1, 2, 3, 4, 5, 6, 7, 8).',
            'Vul het doel en de aard van de zakelijke relatie in.',
          ],
          missing_steps: [1, 2, 3, 4, 5, 6, 7, 8],
          blocking_measures: [],
          open_cdd_failures: [{ failure_id: 'PEP_EDD', type: 'PEP Enhanced Due Diligence' }],
          review_due: true,
        },
      }),
    );
    expect(el.textContent).toContain('0 van 8 stappen afgerond');
    // 1 regel voor de 8 stappen + 1 dossierveld + 1 CDD-punt + 1 reviewdatum.
    const regels = el.querySelectorAll('.wwft-workflow-blockers li');
    expect(regels).toHaveLength(4);
    expect(el.textContent).toContain('Openstaande punten (4)');
  });

  it('biedt bij een open CDD-punt direct een melding met aanleiding aan', async () => {
    const el = await makeDetail(
      detail({
        dossier_status: 'nieuw',
        workflow: {
          allowed_statuses: ['in_onderzoek'],
          approval_ready: false,
          approval_blocked_reasons: ['CDD-onderzoek loopt nog.'],
          missing_steps: [],
          blocking_measures: [],
          open_cdd_failures: [{ failure_id: 'PEP_EDD', type: 'PEP Enhanced Due Diligence' }],
          review_due: false,
        },
      }),
    );
    const knop = [...el.querySelectorAll<HTMLButtonElement>('.wwft-workflow-blockers button')]
      .find((b) => (b.textContent ?? '').includes('Melding registreren'));
    expect(knop).toBeTruthy();
    knop!.click();
    await settle(el);

    const post = vi.mocked(apiRequest).mock.calls.find(
      (call) =>
        call[0] === 'POST' &&
        (call[2] as Record<string, unknown>)?.action === 'suspicions',
    );
    const payload = post![2] as { suspicions: Array<Record<string, unknown>> };
    expect(payload.suspicions).toHaveLength(1);
    expect(payload.suspicions[0]).toMatchObject({
      type: 'ML_SUSPICION',
      trigger: 'failed_cdd',
      linkedFailureId: 'PEP_EDD',
    });
    expect(showNotice).toHaveBeenCalledWith('Verdenking geregistreerd.', 'success');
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
        user_name: 'Bianca',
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

    expect(el.textContent).toContain('Wijzigingslogboek');
    expect(el.textContent).toContain('Bianca');
    expect(el.textContent).not.toContain('Gebruiker 7');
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
    expect(el.querySelector('.wwft-workflow-summary')?.classList.contains('is-ready')).toBe(true);
  });

  it('noemt een nieuw dossier met open stappen "In opbouw" in plaats van blokkade', async () => {
    const el = await makeDetail(
      detail({
        dossier_status: 'nieuw',
        workflow: {
          allowed_statuses: ['in_onderzoek', 'geweigerd'],
          approval_ready: false,
          // Alleen "werk": open stappen, lege dossiervelden, een maatregel
          // die nog loopt. Niets hiervan lost zichzelf af, dus geen blokkade.
          approval_blocked_reasons: [
            'Alle 8 stappen dienen gereed te zijn (nog open: 1, 2, 3, 4, 5, 6, 7, 8).',
            'Vul het doel en de aard van de zakelijke relatie in.',
          ],
          missing_steps: [1, 2, 3, 4, 5, 6, 7, 8],
          blocking_measures: [
            { measure_id: 'PEP_ENHANCED_CDD', label: 'PEP Enhanced Due Diligence', status: 'PENDING' },
          ],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: null,
        },
      }),
    );

    expect(el.textContent).toContain('In opbouw');
    expect(el.textContent).not.toContain('Systeemblokkade');
    expect(el.querySelector('.wwft-workflow-summary')?.classList.contains('is-draft')).toBe(true);
  });

  it.each([
    ['verstreken reviewdatum', { review_due: true, open_cdd_failures: [], blocked: [] }],
    [
      'vereiste tweede beoordeling',
      {
        review_due: false,
        open_cdd_failures: [],
        blocked: ['Een tweede beoordelaar is verplicht voor HIGH-risico dossiers. Stel een reviewer in voordat u goedkeurt.'],
      },
    ],
    [
      'reviewer is dezelfde als behandelaar',
      {
        review_due: false,
        open_cdd_failures: [],
        blocked: ['De reviewer mag niet dezelfde persoon zijn als de behandelaar.'],
      },
    ],
    [
      'ontbrekende senior-goedkeuring',
      {
        review_due: false,
        open_cdd_failures: [],
        blocked: ['Senior-goedkeuring ontbreekt voor 1 verplichte maatregel(en).'],
      },
    ],
    [
      'openstaande CDD-failures',
      { review_due: false, open_cdd_failures: [{ failure_id: 'PEP_EDD' }], blocked: [] },
    ],
  ])('blokkeert met "Systeemblokkade" bij %s', async (_label, signals) => {
    const el = await makeDetail(
      detail({
        dossier_status: 'nieuw',
        workflow: {
          allowed_statuses: ['in_onderzoek'],
          approval_ready: false,
          approval_blocked_reasons: signals.blocked,
          missing_steps: [1],
          blocking_measures: [],
          open_cdd_failures: signals.open_cdd_failures,
          review_due: signals.review_due,
          next_review_date: null,
        },
      }),
    );

    expect(el.textContent).toContain('Systeemblokkade');
    expect(el.textContent).not.toContain('In opbouw');
    expect(el.querySelector('.wwft-workflow-summary')?.classList.contains('is-blocked')).toBe(true);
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

  it('toont de door de server afgeleide reviewdatum en verstuurt geen eigen datum', async () => {
    const el = await makeDetail(
      detail({
        last_review_date: '2026-03-15',
        workflow: {
          allowed_statuses: ['in_onderzoek'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [1],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: '2028-03-01',
          last_review_date: '2026-03-15',
          review_interval_months: 24,
          review_anchor_date: '2026-03-15',
          derived_review_date: '2028-03-01',
          review_in_policy: true,
        },
      }),
    );

    // Toon stap 8, waar het reviewveld staat.
    (el as unknown as { _openStep: number })._openStep = 8;
    await settle(el);

    const veld = el.querySelector('#wwft-next-review') as HTMLInputElement | null;
    expect(veld).not.toBeNull();
    expect(veld?.readOnly).toBe(true);
    expect(veld?.value).toBe('2028-03-01');
    expect(el.textContent).toContain('24 maanden');
    expect(el.textContent).toContain('15-03-2026');
    expect(el.querySelector('#wwft-last-review')).not.toBeNull();

    el.querySelector<HTMLButtonElement>('.wwft-save-bar button[type="submit"]')?.click();
    await settle(el);
    const put = vi
      .mocked(apiRequest)
      .mock.calls.filter(([method]) => method === 'PUT')
      .map(([, url, body]) => ({ url: String(url), body }));
    expect(put.length).toBeGreaterThan(0);
    for (const call of put) {
      expect(Object.keys((call.body ?? {}) as object)).not.toContain('next_review_date');
    }
    expect(((put[0].body ?? {}) as Record<string, unknown>).last_review_date).toBe('2026-03-15');
  });

  it('waarschuwt wanneer de opgeslagen reviewdatum afwijkt van het beleid', async () => {
    const el = await makeDetail(
      detail({
        workflow: {
          allowed_statuses: ['in_onderzoek'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [1],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          next_review_date: '2030-01-01',
          last_review_date: null,
          review_interval_months: 12,
          review_anchor_date: '2025-09-25',
          derived_review_date: '2026-09-01',
          review_in_policy: false,
        },
      }),
    );

    (el as unknown as { _openStep: number })._openStep = 8;
    await settle(el);

    expect(el.textContent).toContain('01-01-2030');
    expect(el.textContent).toContain('wordt bij het opslaan gecorrigeerd');
    expect((el.querySelector('#wwft-next-review') as HTMLInputElement).value).toBe('2026-09-01');
  });

  // Het kantoorbeleid is vastgelegd in de engine; deze test pint de termijnen
  // vast, zodat een wijziging van de intervalen niet stilzwijgend meebeweegt.
  it('hanteert de AFM-reviewtermijnen per risicoklasse', () => {
    const vanaf = '2026-03-15';
    const termijn = (profiel: 'HIGH' | 'STANDARD' | 'LOW' | 'UNDETERMINED') =>
      reviewEngine.calculateNextReviewDate(profiel, vanaf);

    expect(termijn('HIGH')).toBe('2027-03-01');
    expect(termijn('STANDARD')).toBe('2028-03-01');
    expect(termijn('LOW')).toBe('2031-03-01');
    expect(termijn('UNDETERMINED')).toBe('2027-03-01');
    expect(reviewEngine.getReviewPolicy('HIGH').maxIntervalMonths).toBe(12);
    expect(reviewEngine.getReviewPolicy('STANDARD').maxIntervalMonths).toBe(24);
    expect(reviewEngine.getReviewPolicy('LOW').maxIntervalMonths).toBe(60);
  });

  // De berekende reviewdatum is lokale tijd onafhankelijk: in NL zomertijd
  // moet 1 maart 1 maart blijven en niet 28 februari worden.
  it('verschuift de reviewdatum niet met de lokale tijdzone', () => {
    expect(reviewEngine.calculateNextReviewDate('STANDARD', '2026-07-15')).toBe('2028-07-01');
    expect(reviewEngine.calculateNextReviewDate('HIGH', '2026-07-15')).toBe('2027-07-01');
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
      const text = el.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('UBO’s (uiteindelijk belanghebbenden)');
      expect(text).toContain('Determinatie:');
      expect(text).toContain('Test BV');
      expect(text).toContain('Jan Jansen');
      expect(text).toContain('Aandeelhouderschap');
      expect(text).toContain('in Test BV');
      expect(text).toContain('Juridische basis: Wwft (uiteindelijk belanghebbende, > 25%)');
    });

    it('toont de structuureditor ook zonder opgeslagen structuur', async () => {
      const el = await makeDetail(bv);
      expect(el.querySelector('details[data-step-number="4"] .wwft-ubo-structure')).not.toBeNull();
      expect(el.querySelector('details[data-step-number="4"] #wwft-ubo-node-name')).not.toBeNull();
      expect(el.querySelector('details[data-step-number="4"] .wwft-ubo-register')).not.toBeNull();
      expect(el.textContent).toContain('Determinatie:');
      expect(el.textContent).toContain('Niet onderzocht');
    });

    it('toont onder het AMLR-regime de AMLR als juridische basis', async () => {
      const el = await makeDetail(
        detail({ legal_form: 'bv', regime: 'AMLR', regime_effective_date: '2027-07-10' }),
      );
      expect(el.textContent).toContain('Juridische basis: AMLR Art. 51-53, AMLR Art. 57');
    });

    it('bouwt een structuur vanaf nul op met de cliënt als vaste wortel', async () => {
      const el = await makeDetail(bv);
      const setForm = (el as unknown as { _setUboForm: (p: Record<string, unknown>) => void })._setUboForm;
      const addNode = (el as unknown as { _uboAddNode: (e: Event) => void })._uboAddNode;
      const addEdge = (el as unknown as { _uboAddEdge: (e: Event) => void })._uboAddEdge;

      // De cliënt (Test BV) staat vast als wortel, ook zonder opgeslagen structuur.
      expect(el.textContent).toContain('Test BV');
      // Geen aparte "de cliënt"-badge; de wortel volgt uit de vaste eerste rij.
      expect(el.querySelector('.wwft-ubo-node-row .w-badge')).toBeNull();

      // De cliënt als losse node toevoegen wordt geweigerd: die staat er al.
      setForm.call(el, { name: 'Test BV', type: 'ENTITY' });
      addNode.call(el, { preventDefault: vi.fn() } as unknown as Event);
      expect(vi.mocked(showNotice).mock.calls.at(-1)![0]).toBe(
        'De cliënt staat al in de keten als vaste wortel.',
      );

      setForm.call(el, { name: 'Jan Jansen', type: 'PERSON', nodeOwnership: '60', nodeControl: '0' });
      addNode.call(el, { preventDefault: vi.fn() } as unknown as Event);

      setForm.call(el, { from: 'Test BV', to: 'Jan Jansen', edgeOwnership: '60', edgeControl: '0', edgeControlType: 'SHARES' });
      addEdge.call(el, { preventDefault: vi.fn() } as unknown as Event);
      await el.updateComplete;

      await (el as unknown as { _uboSave: (e: Event) => Promise<void> })._uboSave({
        preventDefault: vi.fn(),
      } as unknown as Event);

      const post = vi
        .mocked(apiRequest)
        .mock.calls.find(
          (c) =>
            c[0] === 'POST' &&
            (c[2] as Record<string, unknown>)?.action === 'ubo_structure',
        );
      const payload = post![2] as Record<string, unknown>;
      // De cliënt is de wortel, ook zonder dat die als aparte node is toegevoegd.
      expect(payload.rootNodeId).toBe('Test BV');
      const payloadNodes = payload.nodes as Array<Record<string, unknown>>;
      expect(payloadNodes.some((n) => n.id === 'Test BV' && n.type === 'ENTITY')).toBe(true);
      const jan = payloadNodes.find((n) => n.id === 'Jan Jansen')!;
      expect(jan.isUbo).toBe(true);
      expect((payload.assessment as Record<string, unknown>).determinationStatus).toBe('IDENTIFIED');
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
      expect(el.textContent).toContain('geïdentificeerde UBO');
      expect(el.textContent).toContain('Aandeelhouderschap');
      expect(el.textContent).toContain('> 50% tot en met 75%');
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
      expect(assessment.determinationStatus).toBe('IDENTIFIED');
      expect(assessment.legalBasis).toContain('Wwft (uiteindelijk belanghebbende, > 25%)');
      expect(assessment.legalBasis).not.toContain('AMLR Art. 57');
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
      expect(el.textContent).toContain('Stichting Pensioenfonds');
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
      expect(notice).toBe('Kies in welke organisatie het belang zit en wie het belang houdt.');
    });

    it('scheidt de organisatie- en personenkeuze in het relatieformulier', async () => {
      const el = await makeDetail(bv, struktuur);
      const fromOptions = [
        ...el.querySelectorAll<HTMLOptionElement>('#wwft-ubo-edge-from option'),
      ].map((o) => o.value);
      const toOptions = [
        ...el.querySelectorAll<HTMLOptionElement>('#wwft-ubo-edge-to option'),
      ].map((o) => o.value);
      // Organisatie: alleen de cliënt/entiteiten, nooit een persoon.
      expect(fromOptions).toContain('Test BV');
      expect(fromOptions).not.toContain('Jan Jansen');
      // Belanghouder: de persoon, nooit de cliënt zelf.
      expect(toOptions).toContain('Jan Jansen');
      expect(toOptions).not.toContain('Test BV');
    });

    it('toont de cliënt niet dubbel in de betrokkenenlijst na het vastleggen van een belang', async () => {
      const el = await makeDetail(bv);
      (
        el as unknown as { _setUboForm: (p: Record<string, unknown>) => void }
      )._setUboForm({ name: 'Jan Jansen', type: 'PERSON' });
      (
        el as unknown as { _uboAddNode: (e: Event) => void }
      )._uboAddNode({ preventDefault: vi.fn() } as unknown as Event);
      (
        el as unknown as { _setUboForm: (p: Record<string, unknown>) => void }
      )._setUboForm({ from: 'Test BV', to: 'Jan Jansen', edgeOwnership: '60', edgeControlType: 'SHARES' });
      (
        el as unknown as { _uboAddEdge: (e: Event) => void }
      )._uboAddEdge({ preventDefault: vi.fn() } as unknown as Event);
      await el.updateComplete;

      const rows = [
        ...el.querySelectorAll<HTMLElement>('.wwft-ubo-node-row strong'),
      ].map((s) => s.textContent?.trim());
      expect(rows.filter((name) => name === 'Test BV')).toHaveLength(1);
    });

    it('weigert een belang dat de organisatie boven 100% brengt', async () => {
      const el = await makeDetail(bv);
      const setForm = (el as unknown as { _setUboForm: (p: Record<string, unknown>) => void })._setUboForm;
      const addNode = (el as unknown as { _uboAddNode: (e: Event) => void })._uboAddNode;
      const addEdge = (el as unknown as { _uboAddEdge: (e: Event) => void })._uboAddEdge;

      setForm.call(el, { name: 'Jan Jansen', type: 'PERSON' });
      addNode.call(el, { preventDefault: vi.fn() } as unknown as Event);
      setForm.call(el, { name: 'Bram de Vries', type: 'PERSON' });
      addNode.call(el, { preventDefault: vi.fn() } as unknown as Event);

      setForm.call(el, { from: 'Test BV', to: 'Jan Jansen', edgeOwnership: '70', edgeControlType: 'SHARES' });
      addEdge.call(el, { preventDefault: vi.fn() } as unknown as Event);
      setForm.call(el, { from: 'Test BV', to: 'Bram de Vries', edgeOwnership: '60', edgeControlType: 'SHARES' });
      addEdge.call(el, { preventDefault: vi.fn() } as unknown as Event);

      expect(el.ubo?.edges).toHaveLength(1);
      const notice = vi.mocked(showNotice).mock.calls.at(-1)!;
      expect(notice[1]).toBe('error');
      expect(String(notice[0])).toContain('meer dan 100%');
    });

    it('toont een waarschuwing bij een onvolledige belangensom', async () => {
      const el = await makeDetail(bv, struktuur);
      expect(el.textContent).toContain('niet het volledige belang');
      expect(el.querySelector('.w-ubo-partial')).not.toBeNull();
    });

    it('blokkeert opslaan wanneer een organisatie boven 100% uitkomt', async () => {
      const el = await makeDetail(bv, {
        ...struktuur,
        nodes_json: [
          struktuur.nodes_json[0],
          struktuur.nodes_json[1],
          { id: 'Bram de Vries', type: 'PERSON', name: 'Bram de Vries', isUbo: false },
        ],
        edges_json: [
          { from: 'Test BV', to: 'Jan Jansen', ownershipPct: 70, controlPct: 0, controlType: 'SHARES', interest: 'SHAREHOLDING' },
          { from: 'Test BV', to: 'Bram de Vries', ownershipPct: 60, controlPct: 0, controlType: 'SHARES', interest: 'SHAREHOLDING' },
        ],
      });
      vi.mocked(apiRequest).mockClear();
      await (el as unknown as { _uboSave: (e: Event) => Promise<void> })._uboSave({
        preventDefault: vi.fn(),
      } as unknown as Event);

      const post = vi
        .mocked(apiRequest)
        .mock.calls.find(
          (c) => c[0] === 'POST' && (c[2] as Record<string, unknown>)?.action === 'ubo_structure',
        );
      expect(post).toBeUndefined();
      expect(el.querySelector('.w-ubo-warning')).not.toBeNull();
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

    it('wijst de cliënt expliciet als wortel aan', async () => {
      const el = await makeDetail(bv, struktuur);
      (
        el as unknown as { _setUboRoot: (e: Event) => void }
      )._setUboRoot({
        currentTarget: { dataset: { id: 'Jan Jansen' } },
      } as unknown as Event);
      expect(el.ubo!.rootNodeId).toBe('Jan Jansen');
    });

    it('werkt een relatie bij en verwijdert die weer', async () => {
      const el = await makeDetail(bv, struktuur);
      expect(el.ubo!.edges).toHaveLength(1);
      (
        el as unknown as { _updateUboEdge: (i: number, p: Record<string, unknown>) => void }
      )._updateUboEdge(0, { interest: 'FACTUAL', controlPct: 60 });
      expect(el.ubo!.edges[0].interest).toBe('FACTUAL');
      expect(el.ubo!.edges[0].controlPct).toBe(60);

      (
        el as unknown as { _removeUboEdge: (i: number) => void }
      )._removeUboEdge(0);
      expect(el.ubo!.edges).toHaveLength(0);
    });

    it('toont de rol van een persoon als sluitpost', async () => {
      const el = await makeDetail(bv, {
        ...struktuur,
        nodes_json: [
          struktuur.nodes_json[0],
          { ...struktuur.nodes_json[1], role: 'DIRECTOR' },
        ],
      });
      expect(el.textContent).toContain('Bestuurder');
      expect(el.textContent).toContain('Test BV');
    });

    it('verbergt de UBO-sectie bij een eenmanszaak en biedt auditbare legacy-opschoning', async () => {
      const el = await makeDetail(detail({ legal_form: 'eenmanszaak' }), struktuur);
      expect(el.textContent).not.toContain('UBO-structuur (art. 51-60 AMLR)');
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

    it('toont niets zolang de relatie loopt: de bewaartermijn begint pas na beëindiging', async () => {
      const el = await makeDetail(detail({ dossier_status: 'goedgekeurd', workflow: workflow(retention({})) }));
      expect(el.querySelector('.wwft-retention')).toBeNull();
    });

    it('noemt een geweigerd dossier zonder weigeringsdatum als openstaand punt', async () => {
      const el = await makeDetail(
        detail({ dossier_status: 'geweigerd', workflow: workflow(retention({})) }),
      );
      const note = el.querySelector('.wwft-retention');
      expect(note?.classList.contains('is-due')).toBe(true);
      expect(note?.textContent).toContain('datum van de weigering ontbreekt');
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

  describe('entiteitsgegevens (art. 33 lid 2)', () => {
    it('toont de entiteitsvelden alleen voor een organisatie', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      expect(el.textContent).toContain('Statutaire naam');
      expect(el.textContent).toContain('Handelsnaam');
      expect(el.textContent).toContain('Vestigingsadres');
      expect(el.textContent).toContain('Land van statutaire zetel');
      expect(el.textContent).toContain('Bron van de entiteitsgegevens');
    });

    it('verbergt de entiteitsvelden voor een particulier of eenmanszaak', async () => {
      const el = await makeDetail(detail({ legal_form: 'eenmanszaak' }));
      expect(el.textContent).not.toContain('Statutaire naam');
      expect(el.textContent).not.toContain('Vestigingsadres');
    });

    it('slaat de entiteitsgegevens op in de save-payload', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      const statutory = el.querySelector<HTMLInputElement>('#wwft-statutory-name');
      statutory.value = 'Acme B.V.';
      statutory.dispatchEvent(new Event('input', { bubbles: true }));
      const address = el.querySelector<HTMLInputElement>('#wwft-entity-address');
      address.value = 'Herengracht 1';
      address.dispatchEvent(new Event('input', { bubbles: true }));
      const source = el.querySelector<HTMLSelectElement>('#wwft-entity-source');
      source.value = 'ubo-register';
      source.dispatchEvent(new Event('change', { bubbles: true }));

      await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
      const saveBody = vi.mocked(apiRequest).mock.calls.find(
        ([method, url]) => method === 'PUT' && String(url).includes('wwft.php'),
      )?.[2] as Record<string, unknown>;
      expect(saveBody.statutory_name).toBe('Acme B.V.');
      expect(saveBody.entity_address_line).toBe('Herengracht 1');
      expect(saveBody.entity_data_source).toBe('ubo-register');
    });

    it('biedt Simplicate als bron en licht de bronnen toe', async () => {
      const el = await makeDetail(
        detail({ legal_form: 'bv', entity_data_source: 'Simplicate' }),
      );
      const source = el.querySelector<HTMLSelectElement>('#wwft-entity-source')!;
      const values = Array.from(source.options).map((o) => o.value);
      expect(values).toContain('Simplicate');
      // De opgeslagen prefill-waarde past op een optie (geen lege weergave).
      expect(source.value).toBe('Simplicate');
      expect(el.textContent).toContain('uit eigen systemen');
      expect(el.textContent).toContain('geverifieerde prefill');
      expect(el.textContent).toContain('KvK-uittreksel');
    });
  });

  describe('UBO-registercontrole (art. 4 lid 2, 10c)', () => {
    const register = {
      id: 3,
      method: 'uittreksel',
      checked_at: '2026-10-01',
      source: 'Uittreksel via de cliënt',
      outcome: 'match',
      discrepancy_details: null,
      reported_to_kvk_at: null,
      kvk_reference: null,
      notes: null,
    };
    const uboFixture = {
      nodes_json: [{ id: 'Test BV', type: 'ENTITY', name: 'Test BV', isUbo: false }],
      edges_json: [],
      root_node_id: 'Test BV',
      determination_status: 'NOT_INVESTIGATED',
    };

    it('toont de registercontrole met werkwijze en uitkomst', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }), uboFixture, [], [], null, register);
      expect(el.textContent).toContain('UBO-register (art. 4 lid 2, 10c Wwft)');
      expect(el.textContent).toContain('Uittreksel via de cliënt');
    });

    it('toont de registercontrole ook zonder opgeslagen UBO-structuur', async () => {
      // De controle staat los van de structuur en moet onafhankelijk
      // vastgelegd kunnen worden.
      const el = await makeDetail(detail({ legal_form: 'bv' }), null, [], [], null, register);
      expect(el.textContent).toContain('UBO-register (art. 4 lid 2, 10c Wwft)');
    });

    it('toont de terugmeldvelden alleen bij een discrepantie', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }), uboFixture, [], [], null, register);
      expect(el.textContent).not.toContain('Teruggemeld aan de KvK op');
      const withDiscrepancy = { ...register, outcome: 'discrepancy' };
      const el2 = await makeDetail(detail({ legal_form: 'bv' }), uboFixture, [], [], null, withDiscrepancy);
      expect(el2.textContent).toContain('Teruggemeld aan de KvK op');
      expect(el2.textContent).toContain('Kenmerk terugmelding');
    });

    it('slaat de controle op via de register-action', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }), uboFixture, [], [], null, register);
      await (el as unknown as { _saveUboRegister: (e: Event) => Promise<void> })._saveUboRegister(
        new Event('submit'),
      );
      const postBody = vi
        .mocked(apiRequest)
        .mock.calls.find(
          ([method, url, body]) =>
            method === 'POST' &&
            String(url).includes('wwft.php') &&
            (body as Record<string, unknown>)?.action === 'ubo_register_check',
        )?.[2] as Record<string, unknown>;
      expect(postBody.method).toBe('uittreksel');
      expect(postBody.outcome).toBe('match');
      expect(postBody).not.toHaveProperty('checked_by');
    });
  });

  describe('vorm cliëntenonderzoek en acceptatiebeslissing (fase 1.4)', () => {
    it('toont de cdd-vorm met motivering in stap 6', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      expect(el.textContent).toContain('Vorm cliëntenonderzoek');
      expect(el.textContent).toContain('Motivering vorm');
    });

    it('toont de acceptatiebeslissing in stap 7', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      expect(el.textContent).toContain('Acceptatiebeslissing');
    });

    it('slaat cdd-vorm en acceptatiebeslissing op in de save-payload', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      const form = el.querySelector<HTMLSelectElement>('#wwft-cdd-form');
      form.value = 'verscherpt';
      form.dispatchEvent(new Event('change', { bubbles: true }));
      const reason = el.querySelector<HTMLTextAreaElement>('#wwft-cdd-form-reason');
      reason.value = 'PEP aanwezig.';
      reason.dispatchEvent(new Event('input', { bubbles: true }));
      const acceptance = el.querySelector<HTMLSelectElement>('#wwft-acceptance');
      acceptance.value = 'accepteren_met_maatregelen';
      acceptance.dispatchEvent(new Event('change', { bubbles: true }));

      await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
      const saveBody = vi.mocked(apiRequest).mock.calls.find(
        ([method, url]) => method === 'PUT' && String(url).includes('wwft.php'),
      )?.[2] as Record<string, unknown>;
      expect(saveBody.cdd_form).toBe('verscherpt');
      expect(saveBody.cdd_form_reason).toBe('PEP aanwezig.');
      expect(saveBody.acceptance_decision).toBe('accepteren_met_maatregelen');
    });
  });

  describe('derden-onderzoek (fase 3.1)', () => {
    it('toont het derden-blok pas na keuze van een vorm', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      expect(el.textContent).toContain('Cliëntenonderzoek door derden');
      expect(el.querySelector('#wwft-third-party-institution')).toBeNull();

      const type = el.querySelector<HTMLSelectElement>('#wwft-third-party-type')!;
      type.value = 'reliance';
      type.dispatchEvent(new Event('change', { bubbles: true }));
      await settle(el);
      expect(el.querySelector('#wwft-third-party-institution')).not.toBeNull();
      expect(el.querySelector('#wwft-third-party-responsible')).not.toBeNull();
    });

    it('slaat derden-onderzoek op in de save-payload en wist bij Geen', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      const type = el.querySelector<HTMLSelectElement>('#wwft-third-party-type')!;
      type.value = 'outsourcing';
      type.dispatchEvent(new Event('change', { bubbles: true }));
      await settle(el);
      const institution = el.querySelector<HTMLInputElement>('#wwft-third-party-institution')!;
      institution.value = 'Derdenkantoor BV';
      institution.dispatchEvent(new Event('input', { bubbles: true }));
      const date = el.querySelector<HTMLInputElement>('#wwft-third-party-date')!;
      date.value = '2026-09-01';
      date.dispatchEvent(new Event('input', { bubbles: true }));
      const motivation = el.querySelector<HTMLTextAreaElement>('#wwft-third-party-motivation')!;
      motivation.value = 'Specialisme uitbesteed.';
      motivation.dispatchEvent(new Event('input', { bubbles: true }));

      await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
      const saveBody = vi.mocked(apiRequest).mock.calls.find(
        ([method, url]) => method === 'PUT' && String(url).includes('wwft.php'),
      )?.[2] as Record<string, unknown>;
      expect(saveBody.cdd_third_party).toMatchObject({
        type: 'outsourcing',
        institution: 'Derdenkantoor BV',
        date: '2026-09-01',
        motivation: 'Specialisme uitbesteed.',
        responsibleId: null,
      });

      type.value = '';
      type.dispatchEvent(new Event('change', { bubbles: true }));
      await settle(el);
      expect(el.querySelector('#wwft-third-party-institution')).toBeNull();
      await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
      const cleared = vi.mocked(apiRequest).mock.calls.filter(
        ([method, url]) => method === 'PUT' && String(url).includes('wwft.php'),
      ).at(-1)?.[2] as Record<string, unknown>;
      expect(cleared.cdd_third_party).toBeNull();
    });
  });

  describe('actualisatie en monitoring (stap 8)', () => {
    it('toont het redenveld en de signalenlijst', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      expect(el.textContent).toContain('Reden van actualisatie');
      expect(el.textContent).toContain('Monitoring (0)');
      expect(el.textContent).toContain('Nog geen signalen vastgelegd.');
    });

    it('slaat de actualisatiereden op in de save-payload', async () => {
      const el = await makeDetail(detail({ legal_form: 'bv' }));
      const reason = el.querySelector<HTMLTextAreaElement>('#wwft-last-review-reason');
      reason.value = 'Jaarlijkse herbeoordeling.';
      reason.dispatchEvent(new Event('input', { bubbles: true }));

      await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
      const saveBody = vi.mocked(apiRequest).mock.calls.find(
        ([method, url]) => method === 'PUT' && String(url).includes('wwft.php'),
      )?.[2] as Record<string, unknown>;
      expect(saveBody.last_review_reason).toBe('Jaarlijkse herbeoordeling.');
    });
  });

  describe('open source research', () => {
    // Vorm zoals de server hem levert (camelCase via wwftNormalizeOsrHit).
    const osrRow = {
      id: 11,
      dossierId: 5,
      subjectType: 'CLIENT',
      subjectId: 'client',
      subjectLabel: 'Test BV',
      category: 'financieel',
      query: '"Test BV"  (fraude OR corruptie)',
      sourceName: 'NRC',
      url: 'https://example.test/artikel',
      title: null,
      foundAt: '2026-09-25 10:00:00',
      identityMatch: 'waarschijnlijk',
      sourceType: 'nieuws',
      sourceReliability: 'B',
      wwftRelevance: 'relevant',
      relevanceNote: 'Naamgenoot, details komen niet overeen.',
      riskFactorCategory: 'integriteit',
      outcome: 'PENDING',
      confirmedBy: null,
      confirmedAt: null,
    };

    it('toont het paneel met de zes voorgedefinieerde zoekcategorieën voor de cliënt', async () => {
      const el = await makeDetail(detail());
      expect(el.querySelector('.wwft-osr-section')).not.toBeNull();
      expect(el.textContent).toContain('Open Source Research');
      const rows = Array.from(el.querySelectorAll('.wwft-osr-query-row'));
      expect(rows).toHaveLength(6);
      const queryCodes = Array.from(el.querySelectorAll<HTMLElement>('.wwft-osr-query')).map(
        (node) => node.textContent ?? '',
      );
      for (const codigo of queryCodes) {
        expect(codigo).toContain('"Test BV"');
      }
      expect(queryCodes.join(' ')).toContain('corruptie');
      expect(queryCodes.join(' ')).toContain('FIOD');
      expect(queryCodes.join(' ')).toContain('politie');
    });

    it('biedt per categorie een Google-deeplink en één subject-brede OpenSanctions-link', async () => {
      const el = await makeDetail(detail());
      const rowAnchors = Array.from(
        el.querySelectorAll<HTMLAnchorElement>('.wwft-osr-query-actions a'),
      );
      const googleAnchors = rowAnchors.filter((a) => a.href.includes('google.com/search'));
      expect(googleAnchors).toHaveLength(6);
      expect(googleAnchors[0].href).toContain('%22Test%20BV%22');
      expect(rowAnchors.some((a) => a.href.includes('opensanctions'))).toBe(false);

      // Geen brede veegactie: elke uitgevoerde zoekopdracht wordt per
      // categorie geregistreerd, dus het subject biedt alleen OpenSanctions.
      const subjectActions = el.querySelector('.wwft-osr-subject-actions');
      expect(subjectActions).not.toBeNull();
      expect(subjectActions?.textContent).not.toContain('Alle categorieën in Google');
      const subjectAnchors = Array.from(
        subjectActions!.querySelectorAll<HTMLAnchorElement>('a'),
      );
      expect(subjectAnchors.filter((a) => a.href.includes('google.com/search'))).toHaveLength(0);
      const subjectSanctions = subjectAnchors.filter((a) =>
        a.href.includes('opensanctions.org/search'),
      );
      expect(subjectSanctions).toHaveLength(1);
      expect(subjectSanctions[0].href).toBe('https://www.opensanctions.org/search/?q=Test%20BV');

      for (const a of [...googleAnchors, ...subjectAnchors]) {
        expect(a.target).toBe('_blank');
        expect(a.getAttribute('rel')).toContain('noopener');
      }
    });

    it('biedt per subject een OpenSanctions-registratie met resultaatkeuze', async () => {
      const el = await makeDetail(detail());
      expect(el.textContent).toContain('Google (open web)');
      expect(el.textContent).toContain('OpenSanctions (lijsten)');
      expect(el.textContent).toContain('sanctielijsten, PEP-registers en opsporingslijsten');
      const subjectActions = el.querySelector('.wwft-osr-subject-actions');
      expect(subjectActions?.textContent).toContain('Zoek in OpenSanctions');
      expect(subjectActions?.textContent).toContain('Registreer OpenSanctions');
      expect(subjectActions?.querySelector('select[data-osr-outcome]')).not.toBeNull();
      expect(el.textContent).toContain('OpenSanctions: nog niet uitgevoerd.');
    });

    it('toont een bevestigde-pending bevinding met beoordelaar-labels en uitleg', async () => {
      const previousUser = store.currentUser;
      const osr = {
        research: {
          id: 1,
          dossierId: 5,
          status: 'IN_PROGRESS',
          nextSearchAt: '2027-01-01',
          lastRunAt: '2026-09-25 10:00:00',
          lastRunBy: 2,
          reviewedBy: null,
          reviewedAt: null,
        },
        hits: [osrRow],
      };
      try {
        store.currentUser = { id: 2, name: 'Medewerker', role: 'medewerker' };
        const workerView = await makeDetail(detail({ reviewer_id: 3 }), null, [], [], osr);
        expect(workerView.textContent).toContain('Te beoordelen');
        expect(workerView.textContent).toContain('Naamgenoot, details komen niet overeen.');
        const workerButtons = Array.from(workerView.querySelectorAll<HTMLButtonElement>(
          '.wwft-osr-hit-form button',
        ));
        // Zes "opslaan" (één per categorie) en geen beoordelingsknoppen.
        expect(workerButtons.map((b) => b.textContent?.trim())).toEqual(['Bevinding opslaan', 'Bevinding opslaan', 'Bevinding opslaan', 'Bevinding opslaan', 'Bevinding opslaan', 'Bevinding opslaan']);
        expect(workerView.textContent).toContain('Het eindresultaat vastleggen is voor de reviewer of beheerder.');

        store.currentUser = { id: 3, name: 'Senior', role: 'senior_goedkeurder' };
        const reviewerView = await makeDetail(detail({ reviewer_id: 3 }), null, [], [], osr);
        (reviewerView as unknown as { _toggleOsrOpen: (key: string, open: boolean) => void })
          ._toggleOsrOpen('hit:CLIENT:client:financieel', true);
        await settle(reviewerView);
        // Labels nu zonder Engelse uitkomsten; de uitleg is duidelijk.
        expect(reviewerView.textContent).toContain('Het eindresultaat vastleggen is voor de reviewer of beheerder.');
        expect(reviewerView.textContent).toContain('CLEAR (false positive)');
        expect(reviewerView.textContent).not.toContain('Bevestig als bevinding');
        const labels = Array.from(reviewerView.querySelectorAll<HTMLButtonElement>(
          '.wwft-osr-hit-details button',
        )).filter((b) => ['Geen risico', 'Onbeslist'].includes(b.textContent?.trim() ?? ''));
        expect(labels.map((b) => b.textContent?.trim())).toEqual(['Geen risico', 'Onbeslist']);
      } finally {
        store.currentUser = previousUser;
      }
    });

    it('stuurt een expliciete bevestiging naar de server bij klikken', async () => {
      const previousUser = store.currentUser;
      const osr = {
        research: null,
        hits: [osrRow],
      };
      try {
        store.currentUser = { id: 3, name: 'Senior', role: 'senior_goedkeurder' };
        const el = await makeDetail(detail({ reviewer_id: 3 }), null, [], [], osr);
        // Bevindingblok staat dicht; open het voordat je de knop aanklikt.
        (el as unknown as { _toggleOsrOpen: (key: string, open: boolean) => void })
          ._toggleOsrOpen('hit:CLIENT:client:financieel', true);
        await settle(el);
        const hitButton = Array.from(el.querySelectorAll<HTMLButtonElement>(
          '.wwft-osr-hit-details button',
        )).find((b) => b.textContent?.includes('Geen risico'));
        expect(hitButton).toBeDefined();
        hitButton!.click();
        await settle(el);
        const reviewCall = vi.mocked(apiRequest).mock.calls.find(
          (call) =>
            call[0] === 'POST' &&
            (call[2] as Record<string, unknown>)?.action === 'osr_review',
        );
        expect(reviewCall).toBeDefined();
        expect(reviewCall![2]).toMatchObject({
          dossier_id: 5,
          hit_id: 11,
          outcome: 'CLEAR',
        });
      } finally {
        store.currentUser = previousUser;
      }
    });

    it('start dicht en onthoudt open/dicht per subject en bevindingblok', async () => {
      const osr = {
        research: {
          id: 1,
          dossierId: 5,
          status: 'IN_PROGRESS',
          nextSearchAt: null,
          lastRunAt: null,
          lastRunBy: null,
          reviewedBy: null,
          reviewedAt: null,
        },
        hits: [osrRow],
      };
      const el = await makeDetail(detail(), null, [], [], osr);
      expect(el.querySelector<HTMLDetailsElement>('.wwft-osr-subject')?.open).toBe(false);
      // Ook een opgeslagen bevinding start dicht.
      expect(el.querySelector<HTMLDetailsElement>('.wwft-osr-hit-details')?.open).toBe(false);
      (el as unknown as { _toggleOsrOpen: (key: string, open: boolean) => void })
        ._toggleOsrOpen('subject:CLIENT:client', true);
      await settle(el);
      expect(el.querySelector<HTMLDetailsElement>('.wwft-osr-subject')?.open).toBe(true);
      // De open-stand overleeft een re-render (zoals na typen of opslaan).
      el.requestUpdate();
      await settle(el);
      expect(el.querySelector<HTMLDetailsElement>('.wwft-osr-subject')?.open).toBe(true);
    });
  });
});

describe('wijze van identificatie (fase 3.2)', () => {
  const person = {
    personKey: 'PERSON-1',
    role: 'CLIENT',
    fullName: 'Bakker, J.',
    documentType: 'PASSPORT',
    documentNumber: 'NXT123456',
    documentValidUntil: '2030-01-01',
    identifiedAt: '2026-09-25',
    identifiedBy: 1,
    documentExpired: false,
  };

  it('toont de wijze-select en het redenveld alleen bij overname', async () => {
    const el = await makeDetail(detail(), null, [], [{ ...person }]);
    const mode = el.querySelector<HTMLSelectElement>('#wwft-identity-idmode-0')!;
    expect(mode).not.toBeNull();
    expect(el.querySelector('#wwft-identity-modereason-0')).toBeNull();

    mode.value = 'taken_over';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    expect(el.querySelector('#wwft-identity-modereason-0')).not.toBeNull();

    mode.value = 'remote';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    expect(el.querySelector('#wwft-identity-modereason-0')).toBeNull();
  });

  it('stuurt wijze en reden mee bij het opslaan', async () => {
    const el = await makeDetail(detail(), null, [], [{ ...person }]);
    const mode = el.querySelector<HTMLSelectElement>('#wwft-identity-idmode-0')!;
    mode.value = 'taken_over';
    mode.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    const reason = el.querySelector<HTMLInputElement>('#wwft-identity-modereason-0')!;
    reason.value = 'Overgenomen van de huisbank.';
    reason.dispatchEvent(new Event('input', { bubbles: true }));

    [...el.querySelectorAll<HTMLButtonElement>('.wwft-identity-actions button')]
      .find((b) => (b.textContent ?? '').includes('Identificatie opslaan'))!
      .click();
    await settle(el);

    const post = vi.mocked(apiRequest).mock.calls.find(
      (call) =>
        call[0] === 'POST' &&
        (call[2] as Record<string, unknown>)?.action === 'identity_verifications',
    );
    const payload = post![2] as { persons: Array<Record<string, unknown>> };
    expect(payload.persons[0]).toMatchObject({
      identificationMode: 'taken_over',
      modeReason: 'Overgenomen van de huisbank.',
    });
  });

  it('signaleert afstandsidentificatie bij hoog risico zonder te blokkeren', async () => {    const el = await makeDetail(
      detail({
        risk_class: 'hoog',
        workflow: {
          allowed_statuses: ['in_onderzoek'],
          approval_ready: false,
          approval_blocked_reasons: [],
          missing_steps: [],
          blocking_measures: [],
          open_cdd_failures: [],
          review_due: false,
          remote_identifications: [{ person_key: 'PERSON-1', full_name: 'Jansen, A.' }],
        },
      }),
    );
    expect(el.textContent).toContain('op afstand geïdentificeerd');
    expect(el.textContent).toContain('Jansen, A.');
    expect(el.textContent).toContain('blokkeert de goedkeuring niet');
  });
});

describe('cliëntinformatie (fase 3.3)', () => {
  it('signaleert ontbrekende cliëntinformatie zonder te blokkeren', async () => {
    const el = await makeDetail(detail());
    expect(el.querySelector('#wwft-client-informed-at')).not.toBeNull();
    expect(el.querySelector('#wwft-client-info-method')).not.toBeNull();
    expect(el.textContent).toContain('Art. 34a WWFT');
    expect(el.textContent).toContain('geen blokkade');
  });

  it('verbergt het signaal na vastleggen en stuurt beide velden mee', async () => {
    const el = await makeDetail(detail());
    const date = el.querySelector<HTMLInputElement>('#wwft-client-informed-at')!;
    date.value = '2026-09-10';
    date.dispatchEvent(new Event('input', { bubbles: true }));
    const method = el.querySelector<HTMLSelectElement>('#wwft-client-info-method')!;
    method.value = 'brief';
    method.dispatchEvent(new Event('change', { bubbles: true }));
    await settle(el);
    expect(el.textContent).not.toContain('geen blokkade');

    await (el as unknown as { _save: (e: Event) => Promise<void> })._save(new Event('submit'));
    const saveBody = vi.mocked(apiRequest).mock.calls.find(
      ([m, url]) => m === 'PUT' && String(url).includes('wwft.php'),
    )?.[2] as Record<string, unknown>;
    expect(saveBody.client_informed_at).toBe('2026-09-10');
    expect(saveBody.client_info_method).toBe('brief');
  });
});

describe('open source research (signalen)', () => {
  const workflowBase = {
    allowed_statuses: ['in_onderzoek'],
    approval_ready: false,
    approval_blocked_reasons: [],
    missing_steps: [],
    blocking_measures: [],
    open_cdd_failures: [],
    review_due: false,
  };

  it('signaleert openstaande bevindingen zonder te blokkeren', async () => {
    const el = await makeDetail(
      detail({
        workflow: {
          ...workflowBase,
          open_osr_hits: [{ id: 11, subject_label: 'Jan Jansen', outcome: 'PENDING' }],
          osr_review_due: false,
        },
      }),
      null,
      [],
      [],
      { research: null, hits: [] },
    );
    expect(el.textContent).toContain('openstaande bevinding');
    expect(el.textContent).toContain('Jan Jansen');
    expect(el.textContent).toContain('blokkeert de goedkeuring niet');
    // Bij één subject geen dubbel aantal.
    expect(el.textContent).not.toContain('Jan Jansen (1)');
  });

  it('groepeert openstaande bevindingen per subject in plaats van namen te herhalen', async () => {
    const el = await makeDetail(
      detail({
        workflow: {
          ...workflowBase,
          open_osr_hits: [
            { id: 11, subject_label: '100% vakwerk B.V.', outcome: 'PENDING' },
            { id: 12, subject_label: '100% vakwerk B.V.', outcome: 'PENDING' },
            { id: 13, subject_label: '100% vakwerk B.V.', outcome: 'INCONCLUSIVE' },
            { id: 14, subject_label: 'Jan Jansen', outcome: 'PENDING' },
          ],
          osr_review_due: false,
        },
      }),
      null,
      [],
      [],
      { research: null, hits: [] },
    );
    expect(el.textContent).toContain('4 openstaande bevindingen: 100% vakwerk B.V. (3), Jan Jansen (waarvan 1 onbeslist).');
    expect(el.textContent).toContain('Beoordeel vóór goedkeuring; dit blokkeert de goedkeuring niet.');
  });

  it('signaleert een verstreken heronderzoekdatum', async () => {
    const el = await makeDetail(
      detail({
        workflow: { ...workflowBase, open_osr_hits: [], osr_review_due: true },
      }),
      null,
      [],
      [],
      {
        research: { status: 'IN_PROGRESS', nextSearchAt: '2020-01-15' },
        hits: [],
      },
    );
    expect(el.textContent).toContain('heronderzoek');
    expect(el.textContent).toContain('15-01-2020');
  });
});
