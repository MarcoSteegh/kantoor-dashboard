/**
 * Batchplanning: type-keuze, toewijzing, preview en opslaan van meerdere
 * planningsitems in een keer.
 */
import { API_BASE, PLANNING_TYPE_CFG } from './config.ts';
import { apiRequest } from './api.ts';
import { byId } from './dom.ts';
import { escapeText, getSortedUsers } from './utils.ts';
import { refreshPlanning } from './planning-views.ts';
import { showModal } from './modal.ts';
import { showNotice, apiCall } from './render.ts';

let batchPreviewTimer: number | undefined;

let batchPreviewSeq = 0;

const BATCH_DEFAULT_TYPES: Record<string, string[]> = {
  person: ['ib'],
  organization: ['jaarrekening', 'deponering', 'ib', 'vpb'],
};

const BATCH_TYPE_DEFAULT_DEADLINE: Record<
  string,
  { month: number; day: number; nextYear?: boolean }
> = {
  jaarrekening: { month: 5, day: 31 },
  deponering: { month: 12, day: 31 },
  ib: { month: 5, day: 1, nextYear: true },
  vpb: { month: 6, day: 1, nextYear: true },
  btw_q1: { month: 4, day: 30 },
  btw_q2: { month: 7, day: 31 },
  btw_q3: { month: 10, day: 31 },
  btw_q4: { month: 1, day: 31, nextYear: true },
  btw_jaar: { month: 3, day: 31, nextYear: true },
};

function isBtwType(key: string): boolean {
  return key.startsWith('btw_');
}

function batchDeadlineFor(year: number, key: string): string {
  const d = BATCH_TYPE_DEFAULT_DEADLINE[key];
  if (!d) return '';
  const dlYear = d.nextYear ? year + 1 : year;
  const mm = String(d.month).padStart(2, '0');
  const dd = String(d.day).padStart(2, '0');
  return `${dlYear}-${mm}-${dd}`;
}

export function renderBatchTypeRows() {
  const container = byId<HTMLDivElement>('planning-batch-types');
  if (!container) return;
  const clientTypeEl = byId<HTMLSelectElement>('planning-batch-client-type');
  const yearEl = byId<HTMLSelectElement>('planning-batch-year');
  const clientType = clientTypeEl?.value || '';
  const year = Number(yearEl?.value) || new Date().getFullYear();
  const defaults = BATCH_DEFAULT_TYPES[clientType] || Object.keys(PLANNING_TYPE_CFG).filter((k) => !isBtwType(k));

  container.innerHTML = '';

  for (const [key, cfg] of Object.entries(PLANNING_TYPE_CFG)) {
    if (isBtwType(key)) continue;
    const row = document.createElement('div');
    row.className = 'batch-type-row';
    row.innerHTML = `
            <label class="batch-type-checkbox">
                <input type="checkbox" name="batch_type" data-type-key="${key}" ${defaults.includes(key) ? 'checked' : ''}>
                <span>${escapeText(cfg.label)}</span>
            </label>
            <input type="date" name="batch_deadline" data-type-deadline="${key}" value="${batchDeadlineFor(year, key)}" aria-label="Deadline ${escapeText(cfg.label)}">
        `;
    container.appendChild(row);
  }

  const btwRow = document.createElement('div');
  btwRow.className = 'batch-type-row batch-type-row--btw';
  btwRow.innerHTML = `
        <label class="batch-type-checkbox" style="min-width:220px">
          <span>BTW-aangifte</span>
        </label>
        <select id="planning-batch-btw-regime" aria-label="BTW-regime" style="max-width:260px">
          <option value="client" selected>Per klant (standaard)</option>
          <option value="quarter">Kwartaal (Q1-Q4)</option>
          <option value="month">Maand (jan-dec)</option>
          <option value="year">Jaaraangifte</option>
          <option value="none">Geen BTW</option>
        </select>
    `;
  container.appendChild(btwRow);

  container
    .querySelectorAll<HTMLInputElement>('input[type="checkbox"]')
    .forEach((cb) => cb.addEventListener('change', scheduleBatchPreview));
  container
    .querySelectorAll<HTMLInputElement>('input[type="date"]')
    .forEach((dl) => dl.addEventListener('change', scheduleBatchPreview));
  byId<HTMLSelectElement>('planning-batch-btw-regime')?.addEventListener('change', scheduleBatchPreview);
}

export function openPlanningBatch() {
  const yearEl = byId<HTMLSelectElement>('planning-batch-year');
  if (yearEl && yearEl.options.length <= 1) {
    const currentYear = new Date().getFullYear();
    yearEl.innerHTML = '';
    for (let y = currentYear - 1; y <= currentYear + 3; y++) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      if (y === currentYear) opt.selected = true;
      yearEl.appendChild(opt);
    }
  }

  const userEl = byId<HTMLSelectElement>('planning-batch-user');
  if (userEl) {
    userEl.innerHTML = '<option value="">Per klant (relation_manager)</option>';
    userEl.add(new Option('Niet toegewezen', 'none'));
    getSortedUsers().forEach((u) => {
      const opt = document.createElement('option');
      opt.value = String(u.id);
      opt.textContent = u.name;
      userEl.appendChild(opt);
    });
  }

  const clientTypeEl = byId<HTMLSelectElement>('planning-batch-client-type');
  if (clientTypeEl) clientTypeEl.value = '';

  const resultEl = byId<HTMLDivElement>('planning-batch-result');
  if (resultEl) {
    resultEl.style.display = 'none';
    resultEl.textContent = '';
  }

  renderBatchTypeRows();
  scheduleBatchPreview();
  showModal('planning-batch-modal');
}

function batchAssignFromSelect(): {
  assign: 'client' | 'none' | 'all';
  userId: number | null;
} {
  const userEl = byId<HTMLSelectElement>('planning-batch-user');
  const val = userEl?.value ?? '';
  if (val === 'none') return { assign: 'none', userId: null };
  if (val !== '') return { assign: 'all', userId: Number(val) };
  return { assign: 'client', userId: null };
}

async function refreshBatchPreview() {
  const seq = ++batchPreviewSeq;
  const year =
    Number(byId<HTMLSelectElement>('planning-batch-year')?.value) ||
    new Date().getFullYear();
  const clientType =
    byId<HTMLSelectElement>('planning-batch-client-type')?.value || '';
  const { assign, userId } = batchAssignFromSelect();
  const btwRegime = byId<HTMLSelectElement>('planning-batch-btw-regime')?.value || 'client';
  const checkboxes = [
    ...document.querySelectorAll<HTMLInputElement>(
      '#planning-batch-types input[type="checkbox"]',
    ),
  ];
  const types = checkboxes
    .filter((cb) => cb.checked)
    .map((cb) => cb.dataset.typeKey || '')
    .filter((key) => key && !isBtwType(key));
  if (!types.length && btwRegime === 'none') {
    renderBatchPreview(null);
    return;
  }
  const deadlines: Record<string, string> = {};
  for (const cb of checkboxes) {
    const key = cb.dataset.typeKey || '';
    if (!cb.checked || !key || isBtwType(key)) continue;
    const dlInput = document.querySelector<HTMLInputElement>(
      `#planning-batch-types input[data-type-deadline="${key}"]`,
    );
    if (dlInput?.value) deadlines[key] = dlInput.value;
  }
  try {
    const res = await apiRequest<{
      clients: number;
      plannedClients: number;
      created: number;
      skipped: number;
      skippedNoForm: number;
      byType: Record<string, number>;
      byUser: Record<string, number>;
    }>('POST', `${API_BASE}/api/planning.php`, {
      action: 'batch_preview',
      year,
      client_type: clientType,
      assign,
      user_id: userId,
      types,
      deadlines,
      btw_regime: btwRegime,
    });
    if (seq !== batchPreviewSeq) return;
    renderBatchPreview(res.data || null);
  } catch {
    if (seq !== batchPreviewSeq) return;
    renderBatchPreview(null);
  }
}

export function scheduleBatchPreview() {
  if (batchPreviewTimer) window.clearTimeout(batchPreviewTimer);
  batchPreviewTimer = window.setTimeout(() => void refreshBatchPreview(), 250);
}

function renderBatchPreview(
  data: {
    clients: number;
    plannedClients: number;
    created: number;
    skipped: number;
    skippedNoForm: number;
    byType: Record<string, number>;
    byUser: Record<string, number>;
  } | null,
) {
  const el = byId<HTMLDivElement>('planning-batch-preview');
  if (!el) return;
  if (!data || data.created === 0) {
    el.style.display = 'none';
    el.textContent = '';
    return;
  }
  const typeParts = Object.entries(data.byType).map(
    ([key, n]) => `${PLANNING_TYPE_CFG[key]?.label || key}: ${n}`,
  );
  const userParts = Object.entries(data.byUser).map(
    ([name, n]) => `${name}: ${n}`,
  );
  el.innerHTML = `
        <div class="batch-preview-line"><strong>${data.created}</strong> items voor <strong>${data.plannedClients}</strong> klanten${data.skipped > 0 ? ` · <span class="batch-preview-skip">${data.skipped} bestaande overgeslagen</span>` : ''}${data.skippedNoForm > 0 ? ` · <span class="batch-preview-skip">${data.skippedNoForm} organisaties zonder rechtsvorm overgeslagen</span>` : ''}</div>
        <div class="batch-preview-line">Per type: ${escapeText(typeParts.join(' · '))}</div>
        <div class="batch-preview-line">Toewijzing: ${escapeText(userParts.join(' · '))}</div>
        <div class="batch-preview-note">Particulieren krijgen alleen IB; organisaties krijgen de types die bij hun rechtsvorm horen. Items krijgen de standaard-deadline per type als "uiterste datum"; stel de werkelijke datum per item in de planninglijst bij.</div>
    `;
  el.style.display = 'block';
}

export async function savePlanningBatch() {
  const year =
    Number(byId<HTMLSelectElement>('planning-batch-year')?.value) ||
    new Date().getFullYear();
  const clientType =
    byId<HTMLSelectElement>('planning-batch-client-type')?.value || '';
  const { assign, userId } = batchAssignFromSelect();
  const btwRegime = byId<HTMLSelectElement>('planning-batch-btw-regime')?.value || 'client';
  const checkboxes = [
    ...document.querySelectorAll<HTMLInputElement>(
      '#planning-batch-types input[type="checkbox"]',
    ),
  ];
  const types = checkboxes
    .filter((cb) => cb.checked)
    .map((cb) => cb.dataset.typeKey || '')
    .filter((key) => key && !isBtwType(key));
  if (!types.length && btwRegime === 'none') {
    showNotice('Selecteer minstens één type of een BTW-regime.', 'error');
    return;
  }

  const deadlines: Record<string, string> = {};
  for (const cb of checkboxes) {
    const key = cb.dataset.typeKey || '';
    if (!cb.checked || !key || isBtwType(key)) continue;
    const dlInput = document.querySelector<HTMLInputElement>(
      `#planning-batch-types input[data-type-deadline="${key}"]`,
    );
    if (dlInput?.value) deadlines[key] = dlInput.value;
  }

  await apiCall(
    async () => {
      const res = await apiRequest<{
        created: number;
        skipped: number;
        skippedNoForm: number;
        clients: number;
        plannedClients: number;
        byUser: Record<string, number>;
      }>('POST', `${API_BASE}/api/planning.php`, {
        action: 'batch_create',
        year,
        client_type: clientType,
        assign,
        user_id: userId,
        types,
        deadlines,
        btw_regime: btwRegime,
      });
      const resultEl = byId<HTMLDivElement>('planning-batch-result');
      if (resultEl && res.data) {
        resultEl.style.display = 'block';
        resultEl.textContent =
          `${res.data.created} items aangemaakt voor ${res.data.plannedClients} klanten` +
          (res.data.skipped > 0
            ? ` · ${res.data.skipped} bestaande items overgeslagen`
            : '') +
          (res.data.skippedNoForm > 0
            ? ` · ${res.data.skippedNoForm} organisaties zonder rechtsvorm overgeslagen`
            : '') +
          '.';
      }
      await refreshPlanning();
    },
    'genereren',
    undefined,
  );
}
