// assets/ics.ts — agenda-export (.ics) volgens RFC 5545.
// Pure functies zonder imports (geen DOM/store), zodat ze eenvoudig unit-testbaar zijn.

export type IcsStatus = 'CONFIRMED' | 'TENTATIVE' | 'CANCELLED';

export interface IcsEvent {
  uid: string;
  /** Datum in YYYY-MM-DD (wordt omgezet naar all-day event). */
  date: string;
  summary: string;
  description: string;
  status: IcsStatus;
}

/** Planningstatus -> ICS STATUS (RFC 5545). */
export function icsStatusFor(status: string): IcsStatus {
  if (status === 'gereed') return 'CANCELLED';
  if (status === 'concept' || status === 'wacht') return 'TENTATIVE';
  return 'CONFIRMED';
}

/** Escaping van TEXT-waarden volgens RFC 5545 (backslash, ;, komma, newlines). */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\\n');
}

function toIcsDate(date: string): string {
  return date.replace(/-/g, '');
}

/** DTSTAMP: UTC in YYYYMMDDTHHMMSSZ. */
function toIcsStamp(now: Date): string {
  return now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
}

/** Aantal octets (UTF-8) van een teken. */
function countOctets(ch: string): number {
  const c = ch.codePointAt(0) ?? 0;
  if (c < 0x80) return 1;
  if (c < 0x800) return 2;
  if (c < 0x10000) return 3;
  return 4;
}

/** Vouwt een content-line die langer is dan 75 octets (RFC 5545 §3.1): CRLF + spatie aan het eind, vervolg op de volgende regel. */
function foldLine(line: string): string {
  let total = 0;
  for (const ch of line) total += countOctets(ch);
  if (total <= 75) return line;
  const chunks: string[] = [];
  let current = '';
  let octets = 0;
  for (const ch of line) {
    const n = countOctets(ch);
    if (octets + n > 74) {
      chunks.push(current);
      current = ch;
      octets = n;
    } else {
      current += ch;
      octets += n;
    }
  }
  if (current) chunks.push(current);
  return chunks.join('\r\n ');
}

/** Bouwt een complete .ics-bundel (RFC 5545, CRLF-regels) voor de gegeven events. */
export function buildIcs(events: IcsEvent[], calendarName: string, now: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fisc-Account//Kantoor-Dashboard//NL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calendarName}`,
  ];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${toIcsStamp(now)}`,
      `DTSTART;VALUE=DATE:${toIcsDate(e.date)}`,
      `SUMMARY:${escapeIcsText(e.summary)}`,
      `DESCRIPTION:${escapeIcsText(e.description)}`,
      `STATUS:${e.status}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
