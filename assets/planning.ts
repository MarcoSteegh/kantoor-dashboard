/**
 * De planningspagina: koppelt de losse modules aan elkaar en aan de globale
 * handlers die het HTML via `onclick` aanroept. De domeinlogica staat in de
 * modules hiernaast; dit bestand is de samenvatting en de enige ingang.
 */
import './components/client-detail.ts';
import './components/clients-list.ts';
import './components/planning-list.ts';
import './components/planning-overview.ts';
import './components/planning-year-grid.ts';
import type { HTMLKcClientsListElement, HTMLKcPlanningListElement } from './planning-elements.ts';
import { byId } from './dom.ts';
import { deletePlanningItem, editPlanningItem, openPlanningModal, savePlanningItem } from './planning-items.ts';
import { openClientModal, saveClient, viewClient } from './planning-clients.ts';
import { openPlanningBatch, renderBatchTypeRows, savePlanningBatch, scheduleBatchPreview } from './planning-batch.ts';
import { populatePlanningClientFilter, populatePlanningSelects, refreshPlanning, renderClientsList } from './planning-views.ts';
import { openBtwSeriesModal, refreshBtwSeriesPreview, saveBtwSeries } from './planning-btw-series.ts';
import { store } from './store.ts';

export function initPlanning() {
  const currentYear = new Date().getFullYear();
  (
    [
      'planning-year-select',
      'planning-year-year',
      'planning-year-ovw',
      'planning-year',
      'btw-series-year',
    ] as const
  ).forEach((id) => {
    const sel = byId<HTMLSelectElement>(id);
    if (sel && !sel.dataset.filled) {
      sel.innerHTML = '';
      for (let y = currentYear - 1; y <= currentYear + 3; y++) {
        const opt = document.createElement('option');
        opt.value = String(y);
        opt.textContent = String(y);
        if (y === currentYear) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.dataset.filled = '1';
    }
  });
  const yearSelectIds = [
    'planning-year-select',
    'planning-year-year',
    'planning-year-ovw',
  ] as const;
  yearSelectIds.forEach((id) => {
    const sel = byId<HTMLSelectElement>(id);
    if (sel) {
      sel.addEventListener('change', () => {
        // Houd alle jaarselecties in sync: klantdetails en andere tabs mogen
        // niet op een ander jaar filteren dan de geladen planningdata.
        yearSelectIds.forEach((otherId) => {
          const other = byId<HTMLSelectElement>(otherId);
          if (other) other.value = sel.value;
        });
        store.planningYear = Number(sel.value);
        refreshPlanning();
      });
    }
  });

  const clientSearch = byId<HTMLInputElement>('clients-search');
  if (clientSearch) {
    let timer: ReturnType<typeof setTimeout>;
    clientSearch.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(renderClientsList, 200);
    });
  }

  const clientsTypeFilter = byId<HTMLSelectElement>('clients-type-filter');
  if (clientsTypeFilter) {
    clientsTypeFilter.addEventListener('change', () => {
      const container = byId<HTMLKcClientsListElement>('clients-list');
      if (container) {
        container.typeFilter = clientsTypeFilter.value;
        container.requestUpdate?.();
      }
    });
  }

  const clientsSort = byId<HTMLSelectElement>('clients-sort');
  if (clientsSort) {
    clientsSort.addEventListener('change', () => {
      const container = byId<HTMLKcClientsListElement>('clients-list');
      if (container) {
        container.sort = clientsSort.value;
        container.requestUpdate?.();
      }
    });
  }

  const planFilterUser = byId<HTMLSelectElement>('planning-filter-user');
  if (planFilterUser) {
    planFilterUser.addEventListener('change', () => {
      const container = byId<HTMLKcPlanningListElement>('planning-list');
      if (container) {
        container.userId = Number(planFilterUser.value) || 0;
        container.requestUpdate?.();
      }
    });
  }
  const planFilterStatus = byId<HTMLSelectElement>('planning-filter-status');
  if (planFilterStatus) {
    planFilterStatus.addEventListener('change', () => {
      const container = byId<HTMLKcPlanningListElement>('planning-list');
      if (container) {
        container.statusFilter = planFilterStatus.value;
        container.requestUpdate?.();
      }
    });
  }

  const planFilterClient = byId<HTMLSelectElement>('planning-filter-client');
  if (planFilterClient) {
    planFilterClient.addEventListener('change', () => {
      const container = byId<HTMLKcPlanningListElement>('planning-list');
      if (container) {
        container.clientId = Number(planFilterClient.value) || 0;
        container.requestUpdate?.();
      }
    });
  }

  const planFilterClientType = byId<HTMLSelectElement>(
    'planning-filter-client-type',
  );
  if (planFilterClientType) {
    planFilterClientType.addEventListener('change', () => {
      // Een eerder gekozen klant kan niet meer binnen de nieuwe klantsoort vallen.
      // Reset beide waarden om een onterecht lege planninglijst te voorkomen.
      const clientFilter = byId<HTMLSelectElement>('planning-filter-client');
      if (clientFilter) clientFilter.value = '';
      populatePlanningClientFilter();
      const container = byId<HTMLKcPlanningListElement>('planning-list');
      if (container) {
        container.clientId = 0;
        container.clientType = planFilterClientType.value;
        container.requestUpdate?.();
      }
    });
  }

  const planSearch = byId<HTMLInputElement>('planning-search');
  if (planSearch) {
    let searchTimer: ReturnType<typeof setTimeout>;
    planSearch.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        const container = byId<HTMLKcPlanningListElement>('planning-list');
        if (container) {
          container.search = planSearch.value;
          container.requestUpdate?.();
        }
      }, 200);
    });
  }

  const batchClientType = byId<HTMLSelectElement>('planning-batch-client-type');
  if (batchClientType) {
    batchClientType.addEventListener('change', () => {
      renderBatchTypeRows();
    });
  }

  const batchYear = byId<HTMLSelectElement>('planning-batch-year');
  if (batchYear) {
    batchYear.addEventListener('change', () => {
      renderBatchTypeRows();
    });
  }

  const batchUser = byId<HTMLSelectElement>('planning-batch-user');
  if (batchUser) {
    batchUser.addEventListener('change', scheduleBatchPreview);
  }

  byId<HTMLSelectElement>('btw-series-year')?.addEventListener('change', () => {
    void refreshBtwSeriesPreview();
  });
  byId<HTMLInputElement>('btw-series-update')?.addEventListener('change', () => {
    void refreshBtwSeriesPreview();
  });

  populatePlanningSelects();
}

declare global {
  interface Window {
    openClientModal: (id?: number) => void;
    saveClient: () => Promise<void>;
    viewClient: (id: number, skip?: boolean, showAllYears?: boolean) => Promise<void>;
    openPlanningModal: (id?: number, presetClientId?: number) => void;
    savePlanningItem: () => Promise<void>;
    editPlanningItem: (id: number) => void;
    deletePlanningItem: (id: number) => Promise<void>;
    openPlanningBatch: () => void;
    savePlanningBatch: () => Promise<void>;
    openBtwSeries: (clientId: number) => void;
    saveBtwSeries: () => Promise<void>;
  }
}

window.openClientModal = openClientModal;

window.saveClient = saveClient;

window.viewClient = viewClient;

window.openPlanningModal = openPlanningModal;

window.savePlanningItem = savePlanningItem;

window.editPlanningItem = editPlanningItem;

window.deletePlanningItem = deletePlanningItem;

window.openPlanningBatch = openPlanningBatch;

window.savePlanningBatch = savePlanningBatch;

window.openBtwSeries = openBtwSeriesModal;

window.saveBtwSeries = saveBtwSeries;

export * from './planning-status.ts';
export * from './planning-views.ts';
export * from './planning-clients.ts';
export * from './planning-items.ts';
export * from './planning-batch.ts';
export * from './planning-btw-series.ts';
