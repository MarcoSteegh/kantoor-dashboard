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
import { KcWwftDetail } from '../assets/components/wwft-detail.ts';
import type { WwftDossierDetail, WwftStep } from '../assets/wwft.ts';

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

async function makeDetail(d: WwftDossierDetail): Promise<KcWwftDetail> {
  vi.mocked(apiRequest).mockResolvedValue({ ok: true, data: d } as never);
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
  it('toont klantnaam, status en alle 8 stappen', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('Test BV');
    expect(el.textContent).toContain('Nieuw');
    expect(el.textContent).toContain('Standaard');
    expect(el.querySelectorAll('details.wwft-step').length).toBe(8);
    expect(el.textContent).toContain('KvK-controle');
    expect(el.textContent).toContain('Actueel houden');
  });

  it('toont de AMLR-notities bij de stappen', async () => {
    const el = await makeDetail(detail());
    expect(el.textContent).toContain('AMLR');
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

    el.factors = ['pep'];
    el.requestUpdate();
    await el.updateComplete;
    expect(result.textContent).toContain('Hoog');
  });

  it('wijst afwijking aan als de klasse verschilt van het voorstel', async () => {
    const el = await makeDetail(detail());
    expect(el._override).toBe(false);
    expect(el.textContent).not.toContain('Reden afwijking');

    el.factors = ['pep'];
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
});