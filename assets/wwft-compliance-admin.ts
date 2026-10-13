import { byId } from './dom.ts';
import { apiCall } from './render.ts';
import { clearModalGuard, hideModal, showModal } from './modal.ts';
import { store } from './store.ts';
import {
  fetchWwftOfficeCompliance,
  fetchWwftOfficeDocuments,
  fetchWwftUsers,
  notifyWwftChanged,
  saveWwftOfficeCompliance,
  saveWwftOfficeDocument as saveOfficeDocumentApi,
} from './wwft-api.ts';
import type { WwftOfficeDocument } from './wwft-types.ts';

const MODAL_ID = 'wwft-compliance-modal';

function setError(message: string): void {
  const el = byId<HTMLElement>('wwft-compliance-error');
  if (!el) return;
  el.textContent = message;
  el.style.display = message ? 'block' : 'none';
}

function escapeText(value: string): string {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

/**
 * De reviewerlijst vullen. Bij een laadfout blijft de keuze op de huidige
 * waarde staan: het kiezen van een standaard-reviewer mag het paneel niet
 * onbruikbaar maken.
 */
async function populateReviewers(selectedId: number | null): Promise<void> {
  const select = byId<HTMLSelectElement>('wwft-compliance-reviewer');
  if (!select) return;
  try {
    const users = await fetchWwftUsers();
    select.innerHTML =
      '<option value="">Geen standaard-reviewer</option>' +
      users
        .map((u) => `<option value="${u.id}">${escapeText(u.name)}</option>`)
        .join('');
    select.value = selectedId == null ? '' : String(selectedId);
  } catch {
    // Niet-blokkerend: de beheerder kan de huidige waarde behouden.
  }
}

/** Instellingen ophalen en het formulier vullen. */
export async function loadWwftComplianceSettings(): Promise<void> {
  const settings = await fetchWwftOfficeCompliance();

  const retention = byId<HTMLInputElement>('wwft-compliance-retention');
  if (retention) {
    // De grenzen komen van de server; niet lokaal dupliceren.
    retention.min = String(settings.retentionYearsMin);
    retention.max = String(settings.retentionYearsMax);
    retention.value = String(settings.retentionYears);
  }

  const policyRef = byId<HTMLInputElement>('wwft-compliance-policy-ref');
  if (policyRef) policyRef.value = settings.retentionPolicyReference ?? '';

  const second = byId<HTMLInputElement>('wwft-compliance-second-review');
  if (second) second.checked = settings.requireSecondReviewForHigh;

  setError('');
  await populateReviewers(settings.defaultReviewerId);
  await renderOfficeDocuments();
  clearModalGuard(MODAL_ID);
}

/**
 * De huidige KRA en het risicobeleid tonen met hun status. Ontbreekt er een
 * document of is de reviewdatum verstreken, dan staat dat erbij als signaal.
 * Het blokkeert geen dossiers: dit is kantoorbeleid, geen gate.
 */
async function renderOfficeDocuments(): Promise<void> {
  const list = byId<HTMLElement>('wwft-compliance-documents');
  if (!list) return;
  let documents: WwftOfficeDocument[] = [];
  try {
    documents = await fetchWwftOfficeDocuments();
  } catch {
    list.innerHTML =
      '<p class="field-hint">KRA en risicobeleid konden niet worden geladen. Herlaad het paneel.</p>';
    return;
  }
  const current = (type: WwftOfficeDocument['doc_type']): WwftOfficeDocument | null =>
    documents.find((d) => d.doc_type === type && d.is_current) ?? null;
  const block = (label: string, type: WwftOfficeDocument['doc_type']): string => {
    const doc = current(type);
    if (!doc) {
      return `<p class="field-error" role="alert">${label}: niet vastgelegd.</p>`;
    }
    const status = doc.is_overdue
      ? `<span class="field-error" role="alert">reviewdatum verstreken (${escapeText(doc.review_due_date ?? '')})</span>`
      : `<span>actueel tot ${escapeText(doc.review_due_date ?? 'onbekend')}</span>`;
    return `<p><strong>${label}</strong> ${escapeText(doc.title)} (${escapeText(doc.version)}) — ${status}</p>`;
  };
  list.innerHTML =
    block('Kantoorbrede risicoanalyse', 'risk_assessment') + block('Schriftelijk risicobeleid', 'policy');
}

/** Een nieuwe versie van de KRA of het risicobeleid vastleggen. */
export async function saveWwftOfficeDocument(): Promise<void> {
  const typeEl = byId<HTMLSelectElement>('wwft-compliance-doc-type');
  const versionEl = byId<HTMLInputElement>('wwft-compliance-doc-version');
  const titleEl = byId<HTMLInputElement>('wwft-compliance-doc-title');
  const summaryEl = byId<HTMLTextAreaElement>('wwft-compliance-doc-summary');
  const approvedAtEl = byId<HTMLInputElement>('wwft-compliance-doc-approved');
  const effectiveEl = byId<HTMLInputElement>('wwft-compliance-doc-effective');
  const reviewEl = byId<HTMLInputElement>('wwft-compliance-doc-review');
  const evidenceEl = byId<HTMLInputElement>('wwft-compliance-doc-evidence');

  const docType = (typeEl?.value ?? '') as WwftOfficeDocument['doc_type'];
  if (docType !== 'risk_assessment' && docType !== 'policy') {
    setError('Kies of dit een risicoanalyse of het risicobeleid is.');
    return;
  }
  const version = (versionEl?.value ?? '').trim();
  if (version === '') {
    setError('Elke versie heeft een versienummer nodig (bijv. 2026.1).');
    return;
  }
  const title = (titleEl?.value ?? '').trim();
  if (title === '') {
    setError('Elke versie heeft een titel nodig.');
    return;
  }
  setError('');

  const saved = await apiCall(
    () =>
      saveOfficeDocumentApi({
        doc_type: docType,
        version,
        title,
        summary: (summaryEl?.value ?? '').trim() || null,
        approved_at: (approvedAtEl?.value ?? '').trim() || null,
        effective_date: (effectiveEl?.value ?? '').trim() || null,
        review_due_date: (reviewEl?.value ?? '').trim() || null,
        evidence_reference: (evidenceEl?.value ?? '').trim() || null,
      }),
    'vastleggen van het kantoordocument',
    'Kantoordocument vastgelegd.',
  );
  if (!saved) return;
  if (versionEl) versionEl.value = '';
  if (titleEl) titleEl.value = '';
  if (summaryEl) summaryEl.value = '';
  if (approvedAtEl) approvedAtEl.value = '';
  if (effectiveEl) effectiveEl.value = '';
  if (reviewEl) reviewEl.value = '';
  if (evidenceEl) evidenceEl.value = '';
  await renderOfficeDocuments();
  // Het overzicht (en de banner) verversen: die lezen de documenten één keer
  // bij het laden en zouden anders de oude stand blijven tonen.
  notifyWwftChanged();
  clearModalGuard(MODAL_ID);
}

/**
 * Het formulier lezen en opslaan. De server blijft de enige waarheid: buiten de
 * grenzen wordt door de server geweigerd, en die foutmelding verschijnt via
 * apiCall. De lokale check houdt het formulier alleen consistent.
 */
export async function saveWwftComplianceSettings(): Promise<void> {
  const retentionEl = byId<HTMLInputElement>('wwft-compliance-retention');
  const secondEl = byId<HTMLInputElement>('wwft-compliance-second-review');
  const reviewerEl = byId<HTMLSelectElement>('wwft-compliance-reviewer');
  const policyRefEl = byId<HTMLInputElement>('wwft-compliance-policy-ref');

  const retentionYears = Number(retentionEl?.value ?? NaN);
  const min = Number(retentionEl?.min ?? 1);
  const max = Number(retentionEl?.max ?? 50);
  if (!Number.isInteger(retentionYears) || retentionYears < min || retentionYears > max) {
    setError(`Bewaartermijn moet een heel getal zijn tussen ${min} en ${max}.`);
    return;
  }
  setError('');

  const reviewerRaw = reviewerEl?.value ?? '';
  const defaultReviewerId = reviewerRaw === '' ? null : Number(reviewerRaw);
  const retentionPolicyReference = (policyRefEl?.value ?? '').trim() || null;

  const saved = await apiCall(
    () =>
      saveWwftOfficeCompliance({
        requireSecondReviewForHigh: Boolean(secondEl?.checked),
        defaultReviewerId,
        retentionYears,
        retentionPolicyReference,
      }),
    'opslaan van kantoorcompliance',
    'Kantoorcompliance opgeslagen.',
  );
  if (!saved) return;
  hideModal(MODAL_ID);
}

/** Het paneel openen en de actuele instellingen ophalen. */
export async function openWwftComplianceModal(): Promise<void> {
  showModal(MODAL_ID);
  await loadWwftComplianceSettings();
}

/**
 * De sectie in de Instellingen alleen aan de beheerder tonen. De server blijft
 * de enige die afdwingt: een andere rol kan de instellingen sowieso niet
 * opslaan, maar ziet de optie ook niet.
 */
export function syncWwftComplianceSectionVisibility(): void {
  const section = byId<HTMLElement>('settings-wwft-compliance');
  if (!section) return;
  section.style.display = store.currentUser?.role === 'beheerder' ? '' : 'none';
}
