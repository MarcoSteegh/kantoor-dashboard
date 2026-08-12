import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, icsStatusFor, type IcsEvent } from '../assets/ics.ts';

describe('escapeIcsText', () => {
  it('escapes backslash, puntkomma en komma (RFC 5545)', () => {
    expect(escapeIcsText('a\\b;c,d')).toBe('a\\\\b\\;c\\,d');
  });

  it('vervangt CRLF en LF door \\n', () => {
    expect(escapeIcsText('regel 1\r\nregel 2\nregel 3')).toBe('regel 1\\nregel 2\\nregel 3');
  });

  it('laat gewone tekst (met diakritiek) intact', () => {
    expect(escapeIcsText('Aangifte IB – Brouwer BV')).toBe('Aangifte IB – Brouwer BV');
  });
});

describe('icsStatusFor', () => {
  it('mapped planningstatussen naar ICS STATUS', () => {
    expect(icsStatusFor('open')).toBe('CONFIRMED');
    expect(icsStatusFor('bezig')).toBe('CONFIRMED');
    expect(icsStatusFor('concept')).toBe('TENTATIVE');
    expect(icsStatusFor('wacht')).toBe('TENTATIVE');
    expect(icsStatusFor('gereed')).toBe('CANCELLED');
  });

  it('valt terug op CONFIRMED voor onbekende statussen', () => {
    expect(icsStatusFor('onbekend')).toBe('CONFIRMED');
  });
});

describe('buildIcs', () => {
  const now = new Date('2026-08-12T10:30:00Z');
  const events: IcsEvent[] = [
    {
      uid: 'planning-7@fisc-account.nl',
      date: '2026-12-31',
      summary: 'Aangifte IB – Brouwer BV',
      description: 'Gegevens aanleveren; verwerk datalogica.',
      status: 'CONFIRMED',
    },
    {
      uid: 'planning-8@fisc-account.nl',
      date: '2027-03-01',
      summary: 'Deponering – De Wit B.V.',
      description: '',
      status: 'CANCELLED',
    },
  ];
  const ics = buildIcs(events, 'Planning Fisc-Account 2026', now);

  it('begint en eindigt met de VCALENDAR-blokken', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  });

  it('gebruikt CRLF-regelafbreking (RFC 5545)', () => {
    expect(ics).not.toContain('\n\n');
    expect(ics.split('\r\n')).toHaveLength(ics.split('\n').length);
    expect(ics.includes('\r\n')).toBe(true);
  });

  it('bevat de verplichte header-regels', () => {
    for (const line of ['VERSION:2.0', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Planning Fisc-Account 2026']) {
      expect(ics).toContain(line);
    }
  });

  it('maakt all-day events met stabiele UID en DTSTAMP', () => {
    expect(ics).toContain('BEGIN:VEVENT\r\nUID:planning-7@fisc-account.nl\r\nDTSTAMP:20260812T103000Z\r\nDTSTART;VALUE=DATE:20261231');
  });

  it('plaatst SUMMARY, DESCRIPTION en STATUS per event', () => {
    expect(ics).toContain('SUMMARY:Aangifte IB – Brouwer BV');
    expect(ics).toContain('DESCRIPTION:Gegevens aanleveren\\; verwerk datalogica.');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('STATUS:CANCELLED');
  });

  it('maakt één VEVENT per event', () => {
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(2);
    expect((ics.match(/END:VEVENT/g) ?? []).length).toBe(2);
  });
});
