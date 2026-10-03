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
import { KcWwftOverview } from '../assets/components/wwft-overview.ts';
import type { WwftClient, WwftDossier } from '../assets/wwft.ts';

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
  api.mockResolvedValueOnce(apiOk([] as WwftDossier[]));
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
});