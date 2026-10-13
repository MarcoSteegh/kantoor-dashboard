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
  executeWwftRetentionPurge,
  fetchWwftOfficeCompliance,
  fetchWwftRetentionOverview,
  previewWwftRetentionPurge,
  saveWwftOfficeCompliance,
} from '../assets/wwft-api.ts';

const api = apiRequest as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
});

// Fase 2.3: de purge- en beleidsmappers mogen geen eigen regime invoeren; ze
// geven door wat de server levert en vallen terug op nullen bij ontbrekende
// velden.
describe('retention_purge mappers', () => {
  it('geeft een volledige preview ongewijzigd door', async () => {
    api.mockResolvedValueOnce({
      ok: true,
      data: {
        dry_run: true,
        purged: false,
        purge_id: null,
        scope: {
          dossier_id: 8,
          retention_until: '2020-06-15',
          policy_years: 5,
          basis: 'relationship_ended_at',
          tables: { wwft_identity_verifications: 2 },
          suspicions_anonymized: 1,
          dossier_columns_cleared: ['kvk_number'],
        },
      },
    });
    const result = await previewWwftRetentionPurge(8);
    expect(api.mock.calls[0][2]).toMatchObject({ action: 'retention_purge', dossier_id: 8, dry_run: true });
    expect(result).toMatchObject({
      dry_run: true,
      purged: false,
      purge_id: null,
      scope: {
        dossier_id: 8,
        retention_until: '2020-06-15',
        tables: { wwft_identity_verifications: 2 },
        suspicions_anonymized: 1,
      },
    });
  });

  it('stuurt de termijn uit de preview mee bij een echte purge', async () => {
    api.mockResolvedValueOnce({ ok: true, data: { dry_run: false, purged: true, purge_id: 7, scope: {} } });
    const result = await executeWwftRetentionPurge(8, '2020-06-15');
    expect(api.mock.calls[0][2]).toMatchObject({
      action: 'retention_purge',
      dossier_id: 8,
      dry_run: false,
      confirm: true,
      retention_until: '2020-06-15',
    });
    // Ontbrekende scopevelden vallen terug op nullen en lege lijsten.
    expect(result.scope).toMatchObject({
      dossier_id: 0,
      retention_until: '',
      tables: {},
      suspicions_anonymized: 0,
      dossier_columns_cleared: [],
    });
  });

  it('leest de beleidsverwijzing, ook als deze ontbreekt of leeg is', async () => {
    api.mockResolvedValueOnce({ ok: true, data: { retentionPolicyReference: 'Beleid v1' } });
    expect((await fetchWwftOfficeCompliance()).retentionPolicyReference).toBe('Beleid v1');

    api.mockResolvedValueOnce({ ok: true, data: { retentionPolicyReference: '   ' } });
    expect((await fetchWwftOfficeCompliance()).retentionPolicyReference).toBeNull();

    api.mockResolvedValueOnce({ ok: true, data: {} });
    const empty = await fetchWwftOfficeCompliance();
    expect(empty.retentionPolicyReference).toBeNull();

    api.mockResolvedValueOnce({ ok: true, data: { retentionPolicyReference: 'Beleid v2' } });
    const saved = await saveWwftOfficeCompliance({ retentionPolicyReference: 'Beleid v2' });
    expect(saved.retentionPolicyReference).toBe('Beleid v2');

    api.mockResolvedValueOnce({ ok: true, data: {} });
    expect((await saveWwftOfficeCompliance({})).retentionPolicyReference).toBeNull();
  });

  it('leest de beleidsverwijzing in het overzicht, ook als deze ontbreekt', async () => {
    api.mockResolvedValueOnce({
      ok: true,
      data: { policy_years: 5, policy_reference: 'Beleid v1', total: 0, eligible: 0, overdue: 0, dossiers: [] },
    });
    expect((await fetchWwftRetentionOverview())?.policy_reference).toBe('Beleid v1');

    api.mockResolvedValueOnce({
      ok: true,
      data: { policy_years: 5, total: 0, eligible: 0, overdue: 0, dossiers: null },
    });
    const missing = await fetchWwftRetentionOverview();
    expect(missing?.policy_reference).toBeNull();
    expect(missing?.dossiers).toEqual([]);
  });
});
