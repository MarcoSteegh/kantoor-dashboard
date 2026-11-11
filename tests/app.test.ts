import { describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'],
  defaultMeta: Object.freeze({ client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' }),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

import { escapeText, formatDateNL, formatDateTimeNL, parseDateOnly, getDueMeta, normalizeMeta, parseTaskMeta, encodeTaskNotes, inferTypeFromText, inferLegacyMeta, normalizeSearchText, getSortedUsers } from '../assets/utils.ts';
import { hydrateTask } from '../assets/hydrate.ts';
import { store } from '../assets/store.ts';

describe('escapeText', () => {
  it('handles null/undefined', () => {
    expect(escapeText(null)).toBe('');
    expect(escapeText(undefined)).toBe('');
  });

  it('escapes HTML special chars', () => {
    expect(escapeText('<script>alert("xss")</script>'))
      .toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(escapeText("O'Brien")).toBe('O&#39;Brien');
    expect(escapeText('a&b')).toBe('a&amp;b');
  });

  it('passes safe strings through', () => {
    expect(escapeText('Hallo wereld')).toBe('Hallo wereld');
    expect(escapeText('123')).toBe('123');
  });
});

describe('formatDateNL', () => {
  it('formats YYYY-MM-DD to DD-MM-YYYY', () => {
    expect(formatDateNL('2026-06-27')).toBe('27-06-2026');
  });

  it('returns placeholder for empty input', () => {
    expect(formatDateNL('')).toBe('geen datum');
    expect(formatDateNL(null)).toBe('geen datum');
  });
});

describe('formatDateTimeNL', () => {
  it('formats YYYY-MM-DD HH:MM:SS to DD-MM-YYYY HH:MM', () => {
    expect(formatDateTimeNL('2026-08-11 21:06:05')).toBe('11-08-2026 21:06');
  });

  it('formats date-only input to DD-MM-YYYY', () => {
    expect(formatDateTimeNL('2026-06-27')).toBe('27-06-2026');
  });

  it('returns placeholder for empty input', () => {
    expect(formatDateTimeNL('')).toBe('geen datum');
    expect(formatDateTimeNL(undefined)).toBe('geen datum');
  });
});

describe('parseDateOnly', () => {
  it('parses valid date', () => {
    const d = parseDateOnly('2026-06-27');
    expect(d).toBeInstanceOf(Date);
    expect(d).not.toBeNull();
    expect(d!.getUTCFullYear()).toBe(2026);
    expect(d!.getUTCMonth()).toBe(5);
    expect(d!.getUTCDate()).toBe(27);
  });

  it('returns null for invalid date', () => {
    expect(parseDateOnly('')).toBeNull();
    expect(parseDateOnly(null)).toBeNull();
    expect(parseDateOnly('abc')).toBeNull();
  });
});

describe('getDueMeta', () => {
  it('marks done tasks', () => {
    const r = getDueMeta({ status: 'Afgerond', deadline: '2026-06-20' });
    expect(r.stateClass).toBe('done');
  });

  it('marks overdue tasks', () => {
    const now = new Date(Date.UTC(2026, 5, 27));
    const r = getDueMeta({ status: 'Uitvoeren', deadline: '2026-06-20' }, now);
    expect(r.stateClass).toBe('overdue');
    expect(r.message).toContain('geleden');
  });

  it('marks due-soon tasks (<=3 days)', () => {
    const now = new Date(Date.UTC(2026, 5, 27));
    const soon = getDueMeta({ status: 'Uitvoeren', deadline: '2026-06-28' }, now);
    expect(soon.stateClass).toBe('due-soon');

    const in3 = getDueMeta({ status: 'Uitvoeren', deadline: '2026-06-30' }, now);
    expect(in3.stateClass).toBe('due-soon');
  });

  it('handles no deadline', () => {
    const r = getDueMeta({ status: 'Uitvoeren', deadline: null });
    expect(r.stateClass).toBe('');
    expect(r.message).toBe('Geen deadline');
  });
});

describe('normalizeMeta', () => {
  it('fills defaults for empty meta', () => {
    const m = normalizeMeta({});
    expect(m.client).toBe('');
    expect(m.dossierType).toBe('Advies');
    expect(m.priority).toBe('Normaal');
    expect(m.progress).toBe(0);
  });

  it('validates dossierType', () => {
    expect(normalizeMeta({ dossierType: 'BTW' }).dossierType).toBe('BTW');
    expect(normalizeMeta({ dossierType: 'Onbekend' }).dossierType).toBe('Advies');
  });

  it('validates priority', () => {
    expect(normalizeMeta({ priority: 'Hoog' }).priority).toBe('Hoog');
    expect(normalizeMeta({ priority: 'Onbekend' }).priority).toBe('Normaal');
  });

  it('clamps progress 0-100', () => {
    expect(normalizeMeta({ progress: -10 }).progress).toBe(0);
    expect(normalizeMeta({ progress: 150 }).progress).toBe(100);
  });

  it('reads note from rawMeta.note or rawMeta.notes', () => {
    expect(normalizeMeta({ note: 'a' }).note).toBe('a');
    expect(normalizeMeta({ notes: 'b' }).note).toBe('b');
  });

  it('trims client, dossier number and note fields', () => {
    const m = normalizeMeta({ client: '  ACME BV  ', dossierNumber: '  D-100 ', note: '  Bel terug  ' });
    expect(m.client).toBe('ACME BV');
    expect(m.dossierNumber).toBe('D-100');
    expect(m.note).toBe('Bel terug');
  });
});

describe('inferTypeFromText', () => {
  it('detects known types', () => {
    expect(inferTypeFromText('VPB aangifte')).toBe('VPB');
    expect(inferTypeFromText('btw correctie')).toBe('BTW');
    expect(inferTypeFromText('Bezwaar schatting')).toBe('Bezwaar');
    expect(inferTypeFromText('Beroep procedure')).toBe('Beroep');
    expect(inferTypeFromText('Jaarrekening 2025')).toBe('Jaarrekening');
    expect(inferTypeFromText('Loonheffing maart')).toBe('Loonheffing');
    expect(inferTypeFromText('IB 2024')).toBe('IB');
  });

  it('defaults to Advies', () => {
    expect(inferTypeFromText('Iets anders')).toBe('Advies');
    expect(inferTypeFromText('')).toBe('Advies');
  });
});

describe('parseTaskMeta', () => {
  it('parses [[DOSSIER_META]] format', () => {
    const notes = '[[DOSSIER_META]]{"client":"Test BV","dossierType":"BTW","priority":"Hoog","progress":50}\nNotitie tekst';
    const m = parseTaskMeta(notes, '');
    expect(m.client).toBe('Test BV');
    expect(m.dossierType).toBe('BTW');
    expect(m.priority).toBe('Hoog');
    expect(m.progress).toBe(50);
    expect(m.note).toBe('Notitie tekst');
  });

  it('falls back to inferLegacyMeta for empty notes', () => {
    const m = parseTaskMeta('', 'VPB aangifte 2025');
    expect(m.dossierType).toBe('VPB');
  });

  it('falls back to legacy parsing when DOSSIER_META JSON is invalid', () => {
    const notes = '[[DOSSIER_META]]{ongeldig json}\nKlant: Delta BV';
    const m = parseTaskMeta(notes, 'BTW suppletie Delta BV');
    expect(m.client).toContain('Delta');
    expect(m.dossierType).toBe('BTW');
  });

  it('parses DOSSIER_META without a trailing newline note', () => {
    const notes = '[[DOSSIER_META]]{"client":"Solo BV","priority":"Laag","progress":15}';
    const m = parseTaskMeta(notes, '');
    expect(m.client).toBe('Solo BV');
    expect(m.priority).toBe('Laag');
    expect(m.progress).toBe(15);
    expect(m.note).toBe('');
  });
});

describe('encodeTaskNotes', () => {
  it('encodes meta back to [[DOSSIER_META]] format', () => {
    const result = encodeTaskNotes({ client: 'X BV', dossierType: 'VPB', priority: 'Hoog', progress: 25, note: 'Test' });
    expect(result).toContain('[[DOSSIER_META]]');
    expect(result).toContain('"client":"X BV"');
    expect(result).toContain('"dossierType":"VPB"');
    expect(result).toContain('\nTest');
  });

  it('normalizes before encoding', () => {
    const result = encodeTaskNotes({ progress: 999 });
    expect(result).toContain('"progress":100');
  });

  it('round-trips cleanly through parseTaskMeta', () => {
    const notes = encodeTaskNotes({
      client: 'Orbit BV',
      dossierNumber: 'ORB-7',
      dossierType: 'IB',
      priority: 'Hoog',
      progress: 40,
      note: 'Concept gereed',
    });
    const meta = parseTaskMeta(notes, '');
    expect(meta).toMatchObject({
      client: 'Orbit BV',
      dossierNumber: 'ORB-7',
      dossierType: 'IB',
      priority: 'Hoog',
      progress: 40,
      note: 'Concept gereed',
    });
  });
});

describe('inferLegacyMeta', () => {
  it('extracts client from title with BV pattern', () => {
    const m = inferLegacyMeta('', 'Concept voor Steegh Holding B.V.');
    expect(m.client).toContain('Steegh');
  });
});

describe('normalizeSearchText', () => {
  it('lowercases and trims', () => {
    expect(normalizeSearchText('  Hallo WERELD  ')).toBe('hallo wereld');
  });

  it('removes diacritics', () => {
    expect(normalizeSearchText('café')).toBe('cafe');
  });

  it('handles null/undefined', () => {
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
  });

  it('collapses punctuation and repeated whitespace to single spaces', () => {
    expect(normalizeSearchText(' ACME---B.V.   2026 ')).toBe('acme b v 2026');
  });
});

describe('hydrateTask', () => {
  it('parses raw task with DOSSIER_META notes', () => {
    store.users = [{ id: 1, name: 'Anna' }];
    const raw = { id: 42, title: 'Test taak', status: 'Uitvoeren', deadline: '2026-12-31', user_id: '1', notes: '[[DOSSIER_META]]{"client":"X BV"}\nNotitie' };
    const t = hydrateTask(raw, store.users);
    expect(t.id).toBe(42);
    expect(t.title).toBe('Test taak');
    expect(t.meta.client).toBe('X BV');
    expect(t.meta.note).toBe('Notitie');
    expect(t.user).toBe('Anna');
    expect(t.userId).toBe(1);
  });

  it('handles null user_id', () => {
    const raw = { id: 1, title: 'x', status: 'In voorbereiding', deadline: '2026-01-01', user_id: null, notes: '' };
    const t = hydrateTask(raw, store.users);
    expect(t.userId).toBeNull();
    expect(t.user).toBe('');
  });

  it('falls back to legacy meta for plain notes', () => {
    const raw = { id: 1, title: 'VPB aangifte 2025', status: 'In voorbereiding', deadline: '2026-01-01', user_id: null, notes: '' };
    const t = hydrateTask(raw, store.users);
    expect(t.meta.dossierType).toBe('VPB');
  });

  it('uses Onbekend when the assigned user no longer exists', () => {
    const raw = { id: '9', title: 'Taak', status: 'Uitvoeren', deadline: '2026-01-01', user_id: '99', notes: '' };
    const t = hydrateTask(raw, [{ id: 1, name: 'Anna' }]);
    expect(t.userId).toBe(99);
    expect(t.user).toBe('Onbekend');
  });

  it('normalizes empty notes to an empty string on the hydrated task', () => {
    const raw = { id: 3, title: 'Advies memo', status: 'In voorbereiding', deadline: null, user_id: null, notes: null as unknown as string };
    const t = hydrateTask(raw, []);
    expect(t.notes).toBe('');
    expect(t.meta.dossierType).toBe('Advies');
  });

  it('maps rejection metadata and nullable actor IDs', () => {
    const raw = {
      id: '4', title: 'Teruggegeven', status: 'In voorbereiding', deadline: null,
      user_id: '2', notes: '', created_by: '1', rejected_at: '2026-11-10 09:30:00',
      rejected_by: '3', rejection_reason: 'Graag aanvullen', original_assignee: '2',
    };
    const t = hydrateTask(raw, []);
    expect(t).toMatchObject({
      createdBy: 1,
      rejectedAt: '2026-11-10 09:30:00',
      rejectedBy: 3,
      rejectionReason: 'Graag aanvullen',
      originalAssignee: 2,
    });
  });
});

describe('getSortedUsers', () => {
  it('sorts users by name (nl locale)', () => {
    store.users = [
      { id: 1, name: 'Zara' },
      { id: 2, name: 'Anna' },
      { id: 3, name: 'Bram' },
    ];
    const sorted = getSortedUsers();
    expect(sorted.map(u => u.name)).toEqual(['Anna', 'Bram', 'Zara']);
  });

  it('does not mutate original array', () => {
    const orig = [{ id: 2, name: 'B' }, { id: 1, name: 'A' }];
    store.users = orig;
    const sorted = getSortedUsers();
    expect(sorted).not.toBe(orig);
    expect(orig[0].name).toBe('B');
  });
});
