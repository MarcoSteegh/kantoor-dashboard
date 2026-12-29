/**
 * BTW-reeks per klant: maakt op basis van clients.btw_regime de ontbrekende
 * BTW-aangiften voor een gekozen jaar aan met de fiscale standaarddeadlines,
 * met voorvertoning en optioneel herstel van bestaande deadlines.
 */
import { API_BASE } from './config.ts';
import { apiRequest } from './api.ts';
import { byId } from './dom.ts';
import { escapeText } from './utils.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { showNotice, apiCall } from './render.ts';
import { store } from './store.ts';
import type { HTMLKcClientDetailElement } from './planning-elements.ts';
import { refreshPlanning } from './planning-views.ts';
import { viewClient } from './planning-clients.ts';
import { BTW_REGIME_LABELS, type BtwRegime } from './planning-deadlines.ts';

interface BtwSeriesResult {
  created: number;
  updated: number;
  skipped: number;
  skippedNoForm: number;
  rows?: Array<[number, number, string, number | null, string]>;
  updateRows?: Array<[string, number]>;
}

let previewSeq = 0;

function seriesBody(action: 'batch_preview' | 'batch_create'): Record<string, unknown> {
  return {
    action,
    client_id: Number(byId<HTMLInputElement>('btw-series-client-id')?.value) || 0,
    year: Number(byId<HTMLSelectElement>('btw-series-year')?.value) || store.planningYear,
    types: [],
    btw_regime: 'client',
    update_btw_deadlines: Boolean(byId<HTMLInputElement>('btw-series-update')?.checked),
  };
}

export function openBtwSeriesModal(clientId: number): void {
  const client = store.planningClients.find((c) => c.id === clientId);
  if (!client) return;
  const regime = (client.btw_regime || 'quarter') as BtwRegime;
  const infoEl = byId<HTMLParagraphElement>('btw-series-info');
  if (infoEl) {
    infoEl.textContent = `${client.name} — BTW-regime: ${BTW_REGIME_LABELS[regime] || regime}.`;
  }
  const idEl = byId<HTMLInputElement>('btw-series-client-id');
  if (idEl) idEl.value = String(clientId);
  const yearEl = byId<HTMLSelectElement>('btw-series-year');
  if (yearEl) yearEl.value = String(store.planningYear);
  const updateEl = byId<HTMLInputElement>('btw-series-update');
  if (updateEl) updateEl.checked = false;
  const previewEl = byId<HTMLDivElement>('btw-series-preview');
  if (previewEl) previewEl.textContent = 'Voorvertoning laden…';
  showModal('btw-series-modal');
  void refreshBtwSeriesPreview();
}

export async function refreshBtwSeriesPreview(): Promise<void> {
  const seq = ++previewSeq;
  const previewEl = byId<HTMLDivElement>('btw-series-preview');
  if (!Number(byId<HTMLInputElement>('btw-series-client-id')?.value)) return;
  try {
    const res = await apiRequest<BtwSeriesResult>(
      'POST',
      `${API_BASE}/api/planning.php`,
      seriesBody('batch_preview'),
    );
    if (seq !== previewSeq) return;
    const d = res.data || { created: 0, updated: 0, skipped: 0, skippedNoForm: 0 };
    let html = `<div class="batch-preview-line"><strong>${d.created} nieuw</strong>, ${d.updated} deadline(s) bijgewerkt, ${d.skipped} al aanwezig${d.skippedNoForm ? `, ${d.skippedNoForm} zonder rechtsvorm` : ''}.</div>`;
    if (d.rows && d.rows.length) {
      html += `<div class="batch-preview-line">Nieuw: ${d.rows
        .map((row) => `${escapeText(row[2])} (${escapeText(row[4])})`)
        .join(', ')}</div>`;
    }
    if (d.updateRows && d.updateRows.length) {
      html += `<div class="batch-preview-line">Bijwerken naar standaard: ${d.updateRows.length} bestaande BTW-item(s).</div>`;
    }
    if (!d.rows?.length && !d.updateRows?.length) {
      html += `<div class="batch-preview-note">Geen wijzigingen: alle BTW-items voor dit jaar staan al op de standaarddeadline.</div>`;
    }
    if (previewEl) previewEl.innerHTML = html;
  } catch {
    if (seq !== previewSeq) return;
    if (previewEl) previewEl.textContent = 'Voorvertoning kon niet worden geladen.';
  }
}

export async function saveBtwSeries(): Promise<void> {
  const clientId = Number(byId<HTMLInputElement>('btw-series-client-id')?.value) || 0;
  if (!clientId) return;
  const result = await apiCall(async () => {
    const res = await apiRequest<BtwSeriesResult>(
      'POST',
      `${API_BASE}/api/planning.php`,
      seriesBody('batch_create'),
    );
    // Update de planningYear naar het geselecteerde jaar, zodat de planning-overview
    // direct de nieuwe BTW-items toont in plaats van alleen het oude jaar.
    const yearSelect = byId<HTMLSelectElement>('btw-series-year');
    if (yearSelect) {
      const selYear = Number(yearSelect.value);
      if (!isNaN(selYear)) store.planningYear = selYear;
    }
    await refreshPlanning();
    const detailEl = byId<HTMLKcClientDetailElement>('client-detail-content');
    const showAllYears = Boolean(detailEl?.showAllYears);
    if (byId<HTMLDivElement>('client-detail-modal')?.style.display === 'flex') {
      await viewClient(clientId, true, showAllYears);
    }
    clearModalGuard('btw-series-modal');
    hideModal('btw-series-modal');
    return res.data || null;
  }, 'BTW-reeks genereren');
  if (result) {
    showNotice(
      `BTW-reeks klaar: ${result.created} nieuw, ${result.updated} bijgewerkt, ${result.skipped} al aanwezig.`,
      'success',
    );
  }
}






