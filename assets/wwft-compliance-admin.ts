import { byId } from './dom.ts';
import { apiCall } from './render.ts';
import { clearModalGuard, hideModal, showModal } from './modal.ts';
import { store } from './store.ts';
import {
  fetchWwftOfficeCompliance,
  fetchWwftUsers,
  saveWwftOfficeCompliance,
} from './wwft-api.ts';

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

  const second = byId<HTMLInputElement>('wwft-compliance-second-review');
  if (second) second.checked = settings.requireSecondReviewForHigh;

  setError('');
  await populateReviewers(settings.defaultReviewerId);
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

  const saved = await apiCall(
    () =>
      saveWwftOfficeCompliance({
        requireSecondReviewForHigh: Boolean(secondEl?.checked),
        defaultReviewerId,
        retentionYears,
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
