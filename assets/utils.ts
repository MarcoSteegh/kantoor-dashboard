import { dossierTypes, PRIORITIES, debugMode } from './config.ts';
import { store } from './store.ts';
import type { TaskMeta } from './store.ts';

export function escapeText(s: unknown): string {
  return String(s ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c] ?? '',
  );
}

export function formatDateNL(dateStr: string | null | undefined): string {
  if (!dateStr) return 'geen datum';
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return 'geen datum';
  return `${day}-${month}-${year}`;
}

export function formatDateTimeNL(
  dateTimeStr: string | null | undefined,
): string {
  if (!dateTimeStr) return 'geen datum';
  const [datePart, timePart] = dateTimeStr.split(' ');
  if (!datePart) return 'geen datum';
  const [year, month, day] = datePart.split('-');
  if (!year || !month || !day) return 'geen datum';
  const time = timePart && timePart.length >= 5 ? timePart.slice(0, 5) : '';
  return `${day}-${month}-${year}${time ? ' ' + time : ''}`;
}

export function parseDateOnly(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Is 'year' een schrikkeljaar (proleptische gregoriaanse kalender)? */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Lokale datum als YYYY-MM-DD (geen UTC-offset, zoals toISOString()). */
export function localDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Levert de eerstvolgende verjaardag op of na 'from' (locale middernacht),
 *  met 29 februari → 28 februari in schrikkel-vrije jaren. */
export function nextBirthday(
  birthdate: string | null | undefined,
  from: Date,
): Date {
  const [, m, d] = (birthdate ?? '').split('-').map(Number);
  const fromStart = new Date(
    from.getFullYear(),
    from.getMonth(),
    from.getDate(),
  );
  let next = new Date(
    fromStart.getFullYear(),
    (m ?? 1) - 1,
    d === 29 && m === 2 && !isLeapYear(fromStart.getFullYear()) ? 28 : (d ?? 1),
  );
  if (next.getTime() < fromStart.getTime()) {
    next = new Date(
      fromStart.getFullYear() + 1,
      (m ?? 1) - 1,
      d === 29 && m === 2 && !isLeapYear(fromStart.getFullYear() + 1)
        ? 28
        : (d ?? 1),
    );
  }
  return next;
}

export interface TaskRef {
  deadline: string | null;
  status: string;
}

export function getDueMeta(task: TaskRef, now = new Date()) {
  if (task?.status === 'Afgerond' || task?.status === 'gereed')
    return {
      stateClass: 'done',
      message: '',
      formattedDeadline: formatDateNL(task.deadline),
      daysLeft: null,
    };
  const deadline = parseDateOnly(task?.deadline);
  if (!deadline)
    return {
      stateClass: '',
      message: 'Geen deadline',
      formattedDeadline: '',
      daysLeft: null,
    };
  const today = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()),
  );
  const diffTime = deadline.getTime() - today.getTime();
  const daysLeft = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  let stateClass = '';
  if (daysLeft < 0) stateClass = 'overdue';
  else if (daysLeft <= 3) stateClass = 'due-soon';
  const message =
    daysLeft < 0
      ? `${Math.abs(daysLeft)} dag${Math.abs(daysLeft) > 1 ? 'en' : ''} geleden`
      : daysLeft === 0
        ? 'Vandaag'
        : daysLeft === 1
          ? 'Morgen'
          : `In ${daysLeft} dag${daysLeft > 1 ? 'en' : ''}`;
  return {
    stateClass,
    message,
    formattedDeadline: formatDateNL(task.deadline),
    daysLeft,
  };
}

type TaskMetaInput = Partial<TaskMeta> & { notes?: unknown };

export function normalizeMeta(rawMeta: TaskMetaInput = {}) {
  const dossierType = String(rawMeta.dossierType || '');
  const priority = String(rawMeta.priority || '');
  return {
    client: String(rawMeta.client || '').trim(),
    dossierNumber: String(rawMeta.dossierNumber || '').trim(),
    dossierType: dossierTypes.includes(dossierType) ? dossierType : 'Advies',
    priority: PRIORITIES.includes(priority) ? priority : 'Normaal',
    progress: Math.max(0, Math.min(100, Number(rawMeta.progress) || 0)),
    note: String(rawMeta.note || rawMeta.notes || '').trim(),
  };
}

export function parseTaskMeta(notes: string | null | undefined, title = '') {
  if (!notes) return inferLegacyMeta('', title);
  const marker = '[[DOSSIER_META]]';
  if (notes.startsWith(marker)) {
    const newlineIndex = notes.indexOf('\n');
    const jsonText =
      newlineIndex === -1
        ? notes.slice(marker.length)
        : notes.slice(marker.length, newlineIndex);
    const note = newlineIndex === -1 ? '' : notes.slice(newlineIndex + 1);
    try {
      return normalizeMeta({ ...JSON.parse(jsonText), note });
    } catch (e) {
      if (debugMode) console.warn('Kon dossiermetadata niet lezen:', e);
      return inferLegacyMeta(note, title);
    }
  }
  return inferLegacyMeta(notes, title);
}

export function inferLegacyMeta(
  notes: string | null | undefined,
  title: string,
) {
  const clientMatch = String(notes || title || '').match(
    /(?:Klant:\s*)?([A-Z][\w .&-]+(?:BV|B\.V\.|NV|N\.V\.|Holding|Stichting|Vof|VOF)?)/,
  );
  return normalizeMeta({
    client: clientMatch ? clientMatch[1].trim() : '',
    dossierNumber: '',
    dossierType: inferTypeFromText(`${title} ${notes}`),
    priority: 'Normaal',
    progress: 0,
    note: notes || '',
  });
}

export function inferTypeFromText(text: string) {
  const upper = String(text || '').toUpperCase();
  if (upper.includes('VPB')) return 'VPB';
  if (upper.includes('BTW')) return 'BTW';
  if (upper.includes('BEZWAAR')) return 'Bezwaar';
  if (upper.includes('BEROEP')) return 'Beroep';
  if (upper.includes('JAARREKENING')) return 'Jaarrekening';
  if (upper.includes('LOON')) return 'Loonheffing';
  if (upper.includes('IB')) return 'IB';
  return 'Advies';
}

export function encodeTaskNotes(meta: Record<string, unknown>) {
  const cleanMeta = normalizeMeta(meta);
  const payload = {
    client: cleanMeta.client,
    dossierNumber: cleanMeta.dossierNumber,
    dossierType: cleanMeta.dossierType,
    priority: cleanMeta.priority,
    progress: cleanMeta.progress,
  };
  return '[[DOSSIER_META]]' + JSON.stringify(payload) + '\n' + cleanMeta.note;
}

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getSortedUsers() {
  return [...store.users].sort((a, b) =>
    a.name.localeCompare(b.name, 'nl', { sensitivity: 'accent' }),
  );
}
