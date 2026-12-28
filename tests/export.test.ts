// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { buildIcs, escapeIcsText, icsStatusFor, type IcsEvent } from '../assets/ics.ts';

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

import { exportPlanning, exportPlanningICS, exportClients } from '../assets/export.ts';
import { store } from '../assets/store.ts';

describe('escapeIcsText', () => {
  it('escapes backslash, puntkomma en komma (RFC 5545)', () => {
    expect(escapeIcsText('a\\b;c,d')).toBe('a\\\\b\\;c\\,d');
  });

  it('vervangt CRLF en LF door \\n', () => {
    expect(escapeIcsText('regel 1\r\nregel 2\nregel 3')).toBe('regel 1\\nregel 2\\nregel 3');
  });

  it('escaped een losse CR als \\n (RFC 5545)', () => {
    expect(escapeIcsText('a\rb')).toBe('a\\nb');
    expect(escapeIcsText('a\r\nb\rc')).toBe('a\\nb\\nc');
    expect(escapeIcsText('eindigt met CR\r')).toBe('eindigt met CR\\n');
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

describe('buildIcs folding (RFC 5545 §3.1)', () => {
  const now = new Date('2026-08-12T10:30:00Z');

  it('bevat geen regel langer dan 75 octets', () => {
    const summary = 'Zeer lange samenvatting die ver boven de content-line-limiet van vijfenzeventig octets uitstijgt om de regelvouwing echt af te dwingen.';
    const ics = buildIcs(
      [{ uid: 'planning-x@fisc-account.nl', date: '2026-12-31', summary, description: '', status: 'CONFIRMED' }],
      'Kalendernaam die minstens even duidelijk boven de limiet van vijfenzeventig octets uitkomt',
      now,
    );
    for (const raw of ics.split('\r\n')) {
      expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(75);
    }
    expect(ics).toContain('\r\n ');
  });

  it('herstellen van de folding herstelt de oorspronkelijke content', () => {
    const summary = 'Deze samenvatting is bewust lang opgezet zodat hij een kleine honderd octets overschrijdt en dus meerdere keren gevouwen moet worden.';
    const ics = buildIcs(
      [{ uid: 'planning-y@fisc-account.nl', date: '2026-12-31', summary, description: '', status: 'CONFIRMED' }],
      'Korte naam',
      now,
    );
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`SUMMARY:${escapeIcsText(summary)}`);
    expect(unfolded).toContain('X-WR-CALNAME:Korte naam');
  });

  it('vouwt een regel van precies 75 octets niet', () => {
    const summary = 'a'.repeat(67); // "SUMMARY:" (8 octets) + 67 = precies 75
    const ics = buildIcs(
      [{ uid: 'planning-z@fisc-account.nl', date: '2026-12-31', summary, description: '', status: 'CONFIRMED' }],
      'Kort',
      now,
    );
    expect(ics).not.toContain('\r\n ');
    expect(ics).toContain(`SUMMARY:${'a'.repeat(67)}`);
    for (const raw of ics.split('\r\n')) {
      expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(75);
    }
  });
});

/* ───── Geëxporteerde planning moet de actieve filters respecteren ───── */

function blobText(b: Blob): Promise<string> {
  if (typeof b.text === 'function') return b.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(b);
  });
}

const makenItems = () => [
  { id: 1, client_id: 10, user_id: 1, type: 'jaarrekening', year: 2026, deadline: '2026-12-31', status: 'open', notes: 'x', client_name: 'Brouwer BV', typeCode: 'JRK', typeLabel: 'Jaarrekening', statusLabel: 'Open' },
  { id: 2, client_id: 20, user_id: 2, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'gereed', notes: '', client_name: 'De Wit B.V.', typeCode: 'IB', typeLabel: 'IB', statusLabel: 'Gereed' },
];

describe('exportPlanningICS / exportPlanning (actieve filters)', () => {
  let captured: Blob | null;

  let revokeMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    captured = null;
    document.body.innerHTML = '';
    store.planningItems = makenItems() as never[] as never;
    store.planningClients = [
      { id: 10, name: 'Brouwer BV', type: 'organization' },
      { id: 20, name: 'De Wit B.V.', type: 'person' },
    ] as never[] as never;
    store.users = [{ id: 1, name: 'Anna' }, { id: 2, name: 'Bram' }];
    store.planningYear = 2026;

    (URL as { createObjectURL?: unknown }).createObjectURL = vi.fn((blob: Blob) => {
      captured = blob;
      return 'blob:test-export';
    });
    revokeMock = vi.fn();
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeMock, writable: true, configurable: true });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function withList(filter: { userId?: number; statusFilter?: string; clientId?: number; clientType?: string; search?: string }) {
    document.body.innerHTML = '<kc-planning-list></kc-planning-list>';
    const el = document.querySelector('kc-planning-list') as { userId: number; statusFilter: string; clientId: number; clientType: string; search: string } & HTMLElement;
    el.userId = filter.userId ?? 0;
    el.statusFilter = filter.statusFilter ?? '';
    el.clientId = filter.clientId ?? 0;
    el.clientType = filter.clientType ?? '';
    el.search = filter.search ?? '';
  }

  it('trekt de object-URL pas na de click in (niet direct daarna)', async () => {
    withList({});
    exportPlanningICS();
    expect(revokeMock).not.toHaveBeenCalled();
    await new Promise(r => setTimeout(r, 1100));
    expect(revokeMock).toHaveBeenCalledWith('blob:test-export');
  });

  it('ICS-exports respecteren het medewerker-filter', async () => {
    withList({ userId: 1 });
    exportPlanningICS();
    const content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-1@fisc-account.nl');
    expect(content).not.toContain('UID:planning-2@fisc-account.nl');
  });

  it('CSV-exports respecteren het medewerker-filter', async () => {
    withList({ userId: 2 });
    exportPlanning();
    const content = await blobText(captured as Blob);
    expect(content).toContain('De Wit B.V.');
    expect(content).not.toContain('Brouwer BV');
    expect(content).toContain('Bram');
    expect(content).not.toContain('Anna');
  });

  it('respecteert status-, klant-, klantsoort- en zoekfilters', async () => {
    withList({ statusFilter: 'gereed' });
    exportPlanningICS();
    let content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-2@fisc-account.nl');
    expect(content).not.toContain('UID:planning-1@fisc-account.nl');

    withList({ search: 'brouwer' });
    exportPlanningICS();
    content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-1@fisc-account.nl');
    expect(content).not.toContain('UID:planning-2@fisc-account.nl');

    withList({ clientId: 20 });
    exportPlanningICS();
    content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-2@fisc-account.nl');
    expect(content).not.toContain('UID:planning-1@fisc-account.nl');

    withList({ clientType: 'person' });
    exportPlanningICS();
    content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-2@fisc-account.nl');
    expect(content).not.toContain('UID:planning-1@fisc-account.nl');
  });

  it('valt terug op de filter-selects als het component ontbreekt', async () => {
    document.body.innerHTML = `
      <select id="planning-filter-user"><option value="">Alle medewerkers</option><option value="2">Bram</option></select>
      <select id="planning-filter-status"><option value="">Alle statussen</option><option value="gereed">Gereed</option></select>
      <select id="planning-filter-client"><option value="">Alle klanten</option><option value="20">De Wit B.V.</option></select>
      <select id="planning-filter-client-type"><option value="">Alle klanten</option><option value="person">Personen</option></select>
      <input id="planning-search" value="wit">
    `;
    (document.getElementById('planning-filter-user') as HTMLSelectElement).value = '2';
    (document.getElementById('planning-filter-status') as HTMLSelectElement).value = 'gereed';
    (document.getElementById('planning-filter-client') as HTMLSelectElement).value = '20';
    (document.getElementById('planning-filter-client-type') as HTMLSelectElement).value = 'person';

    exportPlanningICS();
    const content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-2@fisc-account.nl');
    expect(content).not.toContain('UID:planning-1@fisc-account.nl');
  });

  it('exporteert alles zonder filters', async () => {
    withList({});
    exportPlanningICS();
    const content = await blobText(captured as Blob);
    expect(content).toContain('UID:planning-1@fisc-account.nl');
    expect(content).toContain('UID:planning-2@fisc-account.nl');
  });

  it('neutraliseert formule-tekens aan het celbegin (CSV-injectie)', async () => {
    store.planningItems = [
      { id: 1, client_id: 10, user_id: 1, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', client_name: 'Brouwer BV', typeCode: 'IB', typeLabel: 'IB', statusLabel: 'Open', notes: '=2+3' },
    ] as never[] as never;
    exportPlanning();
    const content = await blobText(captured as Blob);
    expect(content).toContain("'=2+3");
    expect(content).not.toContain(',=2+3');
  });

  it('quote en behoudt een CR binnen een cel (geen valse rij-breuk)', async () => {
    store.planningItems = [
      { id: 1, client_id: 10, user_id: 1, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', client_name: 'Brouwer BV', typeCode: 'IB', typeLabel: 'IB', statusLabel: 'Open', notes: 'bedrag\rteruggave' },
    ] as never[] as never;
    exportPlanning();
    const content = await blobText(captured as Blob);
    const rows = content.replace(/^\uFEFF/, '').split('\n');
    expect(rows).toHaveLength(2); // header + 1 rij
    expect(rows[1]).toContain('"bedrag\rteruggave"');
  });

  it('maakt alleen een injectie-neutrale cel van een tab-aanhef', async () => {
    store.planningItems = [
      { id: 1, client_id: 10, user_id: 1, type: 'ib', year: 2026, deadline: '2026-05-01', status: 'open', client_name: 'Brouwer BV', typeCode: 'IB', typeLabel: 'IB', statusLabel: 'Open', notes: '\tgescheiden' },
    ] as never[] as never;
    exportPlanning();
    const content = await blobText(captured as Blob);
    expect(content).toContain("'\tgescheiden");
  });

  it('exporteert klanten als CSV met type- en adresopbouw', async () => {
    store.planningClients = [
      { id: 10, name: 'Brouwer BV', client_number: '1001', type: 'organization', email: 'info@brouwer.nl', phone: '030-123', street: 'Dorpsstraat', house_number: '1', addition: 'A', postcode: '1234AB', city: 'Utrecht' },
      { id: 20, name: 'De Wit', type: 'person' },
      { id: 30, name: 'Oud BV', type: 'organization', is_active: 0 },
    ] as never[] as never;
    exportClients();
    const content = await blobText(captured as Blob);
    expect(content).toContain('Brouwer BV');
    expect(content).toContain('Organisatie');
    expect(content).toContain('Dorpsstraat 1 A');
    expect(content).toContain('Persoon');
    expect(content).not.toContain('Oud BV');
  });
});
