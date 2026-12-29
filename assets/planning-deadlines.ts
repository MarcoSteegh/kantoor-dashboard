/**
 * Fiscale standaarddeadlines en BTW-regimes. Spiegelt planningDefaultDeadline()
 * en btwTypesForRegime() in api/planning.php; wijzigingen altijd aan beide kanten
 * doorvoeren en met tests borgen.
 */

export type BtwRegime = 'none' | 'month' | 'quarter' | 'year';

export const BTW_REGIME_LABELS: Record<BtwRegime, string> = {
  none: 'Geen BTW',
  month: 'Maand',
  quarter: 'Kwartaal',
  year: 'Jaar',
};

export function isBtwPlanningType(type: string): boolean {
  return type.startsWith('btw_');
}

export function btwTypesForRegime(regime: string): string[] {
  switch (regime) {
    case 'month':
      return Array.from({ length: 12 }, (_, i) => `btw_m${String(i + 1).padStart(2, '0')}`);
    case 'quarter':
      return ['btw_q1', 'btw_q2', 'btw_q3', 'btw_q4'];
    case 'year':
      return ['btw_jaar'];
    default:
      return [];
  }
}

/** Laatste dag van een maand (1-12), rekening houdend met schrikkeljaren. */
function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function defaultPlanningDeadline(type: string, year: number): string {
  const monthMatch = /^btw_m(\d{2})$/.exec(type);
  if (monthMatch) {
    const month = Number(monthMatch[1]);
    if (month < 1 || month > 12) return '';
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    const day = lastDayOfMonth(nextYear, nextMonth);
    return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  switch (type) {
    case 'jaarrekening':
      return `${year}-05-31`;
    case 'deponering':
      return `${year}-12-31`;
    case 'ib':
      return `${year + 1}-05-01`;
    case 'vpb':
      return `${year + 1}-06-01`;
    case 'btw_q1':
      return `${year}-04-30`;
    case 'btw_q2':
      return `${year}-07-31`;
    case 'btw_q3':
      return `${year}-10-31`;
    case 'btw_q4':
      return `${year + 1}-01-31`;
    case 'btw_jaar':
      return `${year + 1}-03-31`;
    default:
      return '';
  }
}
