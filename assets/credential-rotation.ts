import type { Credential } from './store.ts';
import { escapeText, formatDateNL } from './utils.ts';

export interface RotationInfo {
  password_age_days: number | null;
  password_age_months: number | null;
  rotation_due: boolean;
  rotation_due_at: string | null;
}

/** Nederlandse weergave van de wachtwoord-leeftijd in maanden. */
export function formatAgeMonthsNL(months: number | null): string {
  if (months === null) return 'onbekend';
  return String(months).replace('.', ',') + ' maanden';
}

/** Badge voor één kaart. Lege string zolang de inlog nog 'vers' is. */
export function renderRotationBadge(cred: Credential): string {
  const rotation = cred.rotation;
  if (!rotation || !rotation.rotation_due) return '';
  const age = formatAgeMonthsNL(rotation.password_age_months);
  const since = rotation.rotation_due_at ? ` (sinds ${formatDateNL(rotation.rotation_due_at)})` : '';
  return `<div class="cred-rotation-badge" role="status"><strong>Wachtwoord-rotatie</strong> — de inlog is ${escapeText(age)} oud${since}. Vernieuw het wachtwoord via <em>Bewerken</em>.</div>`;
}

/** Samenvattingsbanner bovenaan de lijst wanneer 1 of meer inlogs vervallen zijn. */
export function renderRotationSummary(credentials: Credential[]): string {
  const due = credentials.filter(c => c.rotation?.rotation_due);
  if (due.length === 0) return '';
  const names = due.map(c => escapeText(c.site_name)).join(', ');
  return `<div class="cred-rotation-summary" role="alert">${due.length} inlog${due.length === 1 ? '' : 's'} vervallen voor wachtwoord-rotatie: ${names}.</div>`;
}
