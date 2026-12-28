import { byId } from './dom.ts';
import { apiCall } from './render.ts';
import {
  clearModalGuard,
  hideModal,
  refreshModalSnapshotFields,
  showModal,
} from './modal.ts';
import { store } from './store.ts';
import {
  fetchWwftOfficeCompliance,
  fetchWwftOfficeDocuments,
  fetchWwftStaffCompliance,
  fetchWwftUsers,
  notifyWwftChanged,
  saveWwftOfficeCompliance,
  saveWwftStaffCompliance,
  saveWwftOfficeDocument as saveOfficeDocumentApi,
} from './wwft-api.ts';
import type { WwftOfficeCompliance, WwftOfficeDocument, WwftStaffCompliance } from './wwft-types.ts';

const MODAL_ID = 'wwft-compliance-modal';
const OFFICE_DOCUMENT_SELECTOR = [
  '#wwft-compliance-doc-type',
  '#wwft-compliance-doc-version',
  '#wwft-compliance-doc-title',
  '#wwft-compliance-doc-summary',
  '#wwft-compliance-doc-approved',
  '#wwft-compliance-doc-effective',
  '#wwft-compliance-doc-review',
  '#wwft-compliance-doc-evidence',
].join(', ');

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

  // Fase 4: bestuur en processen. Alles optioneel; leeg betekent niet vastgelegd.
  const textFields: Array<[string, string | null]> = [
    ['wwft-compliance-policymaker-name', settings.dailyPolicymaker.name],
    ['wwft-compliance-policymaker-position', settings.dailyPolicymaker.position],
    ['wwft-compliance-policymaker-since', settings.dailyPolicymaker.since],
    ['wwft-compliance-officer-name', settings.complianceOfficer.name],
    ['wwft-compliance-officer-time', settings.complianceOfficer.timeAvailable],
    ['wwft-compliance-officer-authority', settings.complianceOfficer.authority],
    ['wwft-compliance-audit-auditor', settings.auditFunction.auditor],
    ['wwft-compliance-audit-last', settings.auditFunction.lastReviewAt],
    ['wwft-compliance-audit-next', settings.auditFunction.nextReviewAt],
    ['wwft-compliance-audit-report', settings.auditFunction.reportReference],
    ['wwft-compliance-whistle-contact', settings.whistleblowing.contact],
    ['wwft-compliance-whistle-procedure', settings.whistleblowing.procedureRef],
    ['wwft-compliance-sanctions-last', settings.sanctionsScreening.lastScreenedAt],
    ['wwft-compliance-sanctions-scope', settings.sanctionsScreening.scope],
    ['wwft-compliance-sanctions-result', settings.sanctionsScreening.result],
  ];
  for (const [id, value] of textFields) {
    const el = byId<HTMLInputElement>(id);
    if (el) el.value = value ?? '';
  }

  setError('');
  await populateReviewers(settings.defaultReviewerId);
  await renderOfficeDocuments();
  const staff = await renderStaffCompliance();
  renderCompleteness(settings, staff);
  clearModalGuard(MODAL_ID);
}

/**
 * Compleetheid van bestuur/processen en medewerkers. Signaal voor de
 * beheerder, geen gate: dit paneel dwingt niets af.
 */
function renderCompleteness(settings: WwftOfficeCompliance, staff: WwftStaffCompliance[]): void {
  const el = byId<HTMLElement>('wwft-compliance-completeness');
  if (!el) return;
  const groups = [
    settings.dailyPolicymaker.name,
    settings.complianceOfficer.name,
    settings.auditFunction.auditor,
    settings.whistleblowing.contact,
    settings.sanctionsScreening.lastScreenedAt,
  ];
  const done = groups.filter((value) => value !== null && value !== '').length;
  const staffDone = staff.filter(
    (row) =>
      (row.trainingTopic ?? row.trainingAt ?? row.screenedAt ?? row.screeningResult ?? row.vogValidUntil) !== null,
  ).length;
  el.textContent =
    `Compleetheid bestuur en processen: ${done} van 5; ` +
    `medewerkers met gegevens: ${staffDone} van ${staff.length}.`;
}

/** Medewerkers-tabel voor opleiding, doorlichting en VOG-status. */
async function renderStaffCompliance(): Promise<WwftStaffCompliance[]> {
  const box = byId<HTMLElement>('wwft-compliance-staff');
  if (!box) return [];
  let rows: WwftStaffCompliance[];
  try {
    rows = await fetchWwftStaffCompliance();
  } catch {
    box.innerHTML =
      '<p class="field-hint">Medewerkers konden niet worden geladen. Herlaad het paneel.</p>';
    return [];
  }
  const cell = (row: WwftStaffCompliance, field: string, type: string, max: number, label: string): string => {
    const value = row[field as keyof WwftStaffCompliance];
    return `<td><input type="${type}" name="wwft_staff_${field}" data-field="${field}" maxlength="${max}" aria-label="${escapeText(label)} ${escapeText(row.userName ?? '')}" value="${escapeText(typeof value === 'string' ? value : '')}"></td>`;
  };
  box.innerHTML =
    '<table class="wwft-staff-table"><thead><tr>' +
    '<th>Medewerker</th><th>Opleiding</th><th>Opleiding op</th><th>Gescreend op</th><th>Screeningsuitslag</th><th>VOG geldig tot</th>' +
    '</tr></thead><tbody>' +
    rows
      .map(
        (row) =>
          `<tr data-user-id="${row.userId}">` +
          `<td>${escapeText(row.userName ?? '')}</td>` +
          cell(row, 'trainingTopic', 'text', 200, 'Opleiding') +
          cell(row, 'trainingAt', 'date', 10, 'Opleiding op') +
          cell(row, 'screenedAt', 'date', 10, 'Gescreend op') +
          cell(row, 'screeningResult', 'text', 120, 'Screeningsuitslag') +
          cell(row, 'vogValidUntil', 'date', 10, 'VOG geldig tot') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>';
  return rows;
}

/** Personeelsrijen uit de tabel lezen voor opslag. */
function readStaffRows(): WwftStaffCompliance[] {
  const box = byId<HTMLElement>('wwft-compliance-staff');
  if (!box) return [];
  return [...box.querySelectorAll('tr[data-user-id]')].map((tr) => {
    const field = (name: string): string | null => {
      const input = tr.querySelector<HTMLInputElement>(`[data-field="${name}"]`);
      const value = (input?.value ?? '').trim();
      return value === '' ? null : value;
    };
    return {
      userId: Number(tr.getAttribute('data-user-id')),
      trainingTopic: field('trainingTopic'),
      trainingAt: field('trainingAt'),
      screenedAt: field('screenedAt'),
      screeningResult: field('screeningResult'),
      vogValidUntil: field('vogValidUntil'),
    };
  });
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
  // Alleen het document-subformulier is opgeslagen; wijzigingen in de overige
  // compliancevelden moeten hun wijzigingsbeveiliging houden.
  refreshModalSnapshotFields(MODAL_ID, OFFICE_DOCUMENT_SELECTOR);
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
  const text = (id: string): string | null => {
    const value = (byId<HTMLInputElement>(id)?.value ?? '').trim();
    return value === '' ? null : value;
  };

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
        dailyPolicymaker: {
          name: text('wwft-compliance-policymaker-name'),
          position: text('wwft-compliance-policymaker-position'),
          since: text('wwft-compliance-policymaker-since'),
        },
        complianceOfficer: {
          name: text('wwft-compliance-officer-name'),
          timeAvailable: text('wwft-compliance-officer-time'),
          authority: text('wwft-compliance-officer-authority'),
        },
        auditFunction: {
          auditor: text('wwft-compliance-audit-auditor'),
          lastReviewAt: text('wwft-compliance-audit-last'),
          nextReviewAt: text('wwft-compliance-audit-next'),
          reportReference: text('wwft-compliance-audit-report'),
        },
        whistleblowing: {
          contact: text('wwft-compliance-whistle-contact'),
          procedureRef: text('wwft-compliance-whistle-procedure'),
        },
        sanctionsScreening: {
          lastScreenedAt: text('wwft-compliance-sanctions-last'),
          scope: text('wwft-compliance-sanctions-scope'),
          result: text('wwft-compliance-sanctions-result'),
        },
      }),
    'opslaan van kantoorcompliance',
    'Kantoorcompliance opgeslagen.',
  );
  if (!saved) return;
  const staffSaved = await apiCall(
    () => saveWwftStaffCompliance(readStaffRows()),
    'opslaan van medewerkerscompliance',
    'Medewerkerscompliance opgeslagen.',
  );
  if (!staffSaved) return;
  clearModalGuard(MODAL_ID);
  hideModal(MODAL_ID);
}

/** Het paneel openen en de actuele instellingen ophalen. */
export async function openWwftComplianceModal(): Promise<void> {
  await loadWwftComplianceSettings();
  showModal(MODAL_ID);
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
