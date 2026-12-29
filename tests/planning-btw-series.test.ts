// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../assets/api.ts', () => ({ apiRequest: vi.fn() }));
vi.mock('../assets/planning-views.ts', () => ({ refreshPlanning: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../assets/planning-clients.ts', () => ({ viewClient: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../assets/modal.ts', () => ({ showModal: vi.fn(), hideModal: vi.fn(), clearModalGuard: vi.fn() }));
vi.mock('../assets/render.ts', () => ({ showNotice: vi.fn(), apiCall: vi.fn((fn: () => Promise<unknown>) => fn()) }));

import { apiRequest } from '../assets/api.ts';
import { showNotice } from '../assets/render.ts';
import { hideModal, showModal } from '../assets/modal.ts';
import { viewClient } from '../assets/planning-clients.ts';
import { store } from '../assets/store.ts';
import { openBtwSeriesModal, refreshBtwSeriesPreview, saveBtwSeries } from '../assets/planning-btw-series.ts';

function setupDom() {
  document.body.innerHTML = `
    <div id="btw-series-modal" class="modal" style="display:none"></div>
    <input type="hidden" id="btw-series-client-id">
    <p id="btw-series-info"></p>
    <select id="btw-series-year"><option value="2026">2026</option><option value="2027">2027</option></select>
    <input type="checkbox" id="btw-series-update">
    <div id="btw-series-preview"></div>
    <div id="client-detail-modal" class="modal" style="display:flex"></div>
    <kc-client-detail id="client-detail-content"></kc-client-detail>
  `;
  const detail = document.getElementById('client-detail-content') as HTMLElement & { showAllYears: boolean };
  detail.showAllYears = false;
}

beforeEach(() => {
  setupDom();
  store.planningYear = 2027;
  store.planningClients = [
    { id: 7, name: '100% vakwerk B.V.', btw_regime: 'quarter' } as typeof store.planningClients[number],
  ];
  vi.clearAllMocks();
  (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: true, data: [] });
});

describe('BTW-reeks per klant', () => {
  it('opent de modal met klantregime en vraagt een voorvertoning op', async () => {
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      data: {
        created: 4,
        updated: 1,
        skipped: 0,
        skippedNoForm: 0,
        rows: [[7, 2027, 'btw_q1', 1, '2027-04-30']],
        updateRows: [['2028-01-31', 99]],
      },
    });
    openBtwSeriesModal(7);
    expect(showModal).toHaveBeenCalledWith('btw-series-modal');
    expect(document.getElementById('btw-series-info')?.textContent).toContain('100% vakwerk B.V.');
    expect(document.getElementById('btw-series-info')?.textContent).toContain('Kwartaal');
    expect((document.getElementById('btw-series-year') as HTMLSelectElement).value).toBe('2027');
    expect(apiRequest).toHaveBeenCalledWith('POST', '/kantoor-dashboard/api/planning.php', {
      action: 'batch_preview',
      client_id: 7,
      year: 2027,
      types: [],
      btw_regime: 'client',
      update_btw_deadlines: false,
    });
    await vi.waitFor(() => {
      expect(document.getElementById('btw-series-preview')?.textContent).toContain('btw_q1 (2027-04-30)');
      expect(document.getElementById('btw-series-preview')?.textContent).toContain('Bijwerken naar standaard: 1');
    });
  });

  it('stuurt update_btw_deadlines mee wanneer ingesteld en ververst na opslaan de klantdetails', async () => {
    openBtwSeriesModal(7);
    (document.getElementById('btw-series-update') as HTMLInputElement).checked = true;
    (document.getElementById('btw-series-year') as HTMLSelectElement).value = '2026';
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      data: { created: 2, updated: 1, skipped: 1, skippedNoForm: 0 },
    });
    await saveBtwSeries();
    expect(apiRequest).toHaveBeenLastCalledWith('POST', '/kantoor-dashboard/api/planning.php', {
      action: 'batch_create',
      client_id: 7,
      year: 2026,
      types: [],
      btw_regime: 'client',
      update_btw_deadlines: true,
    });
    expect(viewClient).toHaveBeenCalledWith(7, true, false);
    expect(hideModal).toHaveBeenCalledWith('btw-series-modal');
    expect(showNotice).toHaveBeenCalledWith(
      expect.stringContaining('2 nieuw, 1 bijgewerkt, 1 al aanwezig'),
      'success',
    );
  });

  it('toont een veilige melding als de voorvertoning faalt', async () => {
    (document.getElementById('btw-series-client-id') as HTMLInputElement).value = '7';
    (apiRequest as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('netwerk'));
    await refreshBtwSeriesPreview();
    expect(document.getElementById('btw-series-preview')?.textContent).toBe('Voorvertoning kon niet worden geladen.');
  });
});
