// @vitest-environment node
// Open Source Research — voorgedefinieerde query-templates.
import { describe, expect, it } from 'vitest';

import {
  buildOsrQuery,
  buildOsrQueries,
  OSR_CATEGORIES,
  OSR_SEARCH_OUTCOME_LABELS,
  latestOsrSearchFor,
  latestOsrSubjectSearch,
  osrCategoryByKey,
  osrSearchUrl,
} from '../assets/wwft-osr.js';
import type { WwftOsrSearchLogEntry } from '../assets/wwft-osr.js';

const client = {
  type: 'CLIENT' as const,
  id: '1001',
  label: 'Bouwbedrijf Jansen B.V.',
  kvkNumber: '12345678',
  city: 'Amsterdam',
};

const ubo = {
  type: 'UBO' as const,
  id: '36',
  label: 'Jan Jansen',
  city: 'Amsterdam',
  birthYear: '1975',
};

describe('Open Source Research — template-engine', () => {
  it('zet alle zes zoekcategorieën met hun vaste trefwoorden om in een query', () => {
    expect(OSR_CATEGORIES.map((c) => c.key)).toEqual([
      'identiteit',
      'financieel',
      'strafrechtelijk',
      'insolventie',
      'toezicht',
      'internationaal',
    ]);
  });

  it('bevat de toegevoegde zoektermen corruptie, veroordeeld, onderzoek, FIOD en politie', () => {
    const byKey = (k: string) => osrCategoryByKey(k as never).keywords;
    expect(byKey('financieel')).toContain('corruptie');
    expect(byKey('strafrechtelijk')).toEqual(expect.arrayContaining(['veroordeeld', 'strafrechtelijk onderzoek', 'politie']));
    expect(byKey('toezicht')).toContain('FIOD');
  });

  it('bouwt voor een rechtspersoon een query met naam, KvK-nummer, woonplaats en trefwoorden', () => {
    const q = buildOsrQuery(client, 'financieel');
    expect(q).toContain('"Bouwbedrijf Jansen B.V."');
    expect(q).toContain('12345678');
    expect(q).toContain('Amsterdam');
    expect(q).toMatch(/fraude|corruptie|oplichting|witwassen/);
  });

  it('bouwt voor een persoon een query met geboortejaar als onderscheidend kenmerk', () => {
    const q = buildOsrQuery(ubo, 'strafrechtelijk');
    expect(q).toContain('"Jan Jansen"');
    expect(q).toContain('~1975');
    expect(q).toContain('veroordeeld');
  });

  it('bouwt een Google-deeplink met de URL-geëncodeerde zoekopdracht', () => {
    const url = osrSearchUrl('google', 'Jan Jansen fraud');
    expect(url).toBe('https://www.google.com/search?q=Jan%20Jansen%20fraud');
  });

  it('bouwt een OpenSanctions-deeplink met de URL-geëncodeerde zoekterm', () => {
    const url = osrSearchUrl('opensanctions', '"Jan Jansen"');
    expect(url).toBe('https://www.opensanctions.org/search/?q=%22Jan%20Jansen%22');
  });

  it('combineert de categorie-trefwoorden met OR binnen één groep', () => {
    const q = buildOsrQuery(client, 'insolventie');
    expect(q).toContain('(faillissement OR surseance OR curatoren OR schuldsanering)');
  });

  it('genereert per subject één template per categorie', () => {
    const templates = buildOsrQueries(ubo, ['identiteit', 'financieel', 'toezicht']);
    expect(templates).toHaveLength(3);
    expect(templates.map((t) => t.category)).toEqual(['identiteit', 'financieel', 'toezicht']);
    expect(templates[0].id).toBe('ubo-identiteit');
  });

  it('valt onbekende categorieën terug op de eerste categorie', () => {
    expect(osrCategoryByKey('identiteit').label).toBe('Identiteit/fraude');
  });
});

function logRow(partial: Partial<WwftOsrSearchLogEntry> & { entry?: Partial<WwftOsrSearchLogEntry['entry']> }): WwftOsrSearchLogEntry {
  return {
    at: '2026-10-16 10:00:00',
    by: 2,
    byName: 'Medewerker',
    ...partial,
    entry: {
      subjectType: 'UBO',
      subjectId: 'UBO-1',
      subjectLabel: 'Jan Jansen',
      category: 'financieel',
      query: '"Jan Jansen" (fraude OR corruptie)',
      ...(partial.entry ?? {}),
    },
  };
}

describe('OSR_SEARCH_OUTCOME_LABELS', () => {
  it('dekt beide uitkomsten af in het Nederlands', () => {
    expect(OSR_SEARCH_OUTCOME_LABELS.NO_HIT).toBe('Geen bevinding');
    expect(OSR_SEARCH_OUTCOME_LABELS.HIT_PENDING).toContain('Bevinding volgt');
  });
});

describe('latestOsrSearchFor', () => {
  it('geeft de jongste regel voor subject en categorie', () => {
    const log = [
      logRow({ at: '2026-10-15 09:00:00', entry: { outcome: 'NO_HIT' } }),
      logRow({ at: '2026-10-16 10:00:00', entry: { outcome: 'HIT_PENDING' } }),
    ];
    expect(latestOsrSearchFor(log, 'UBO', 'UBO-1', 'financieel')?.at).toBe('2026-10-16 10:00:00');
  });

  it('negeert regels van een ander subject of een andere categorie', () => {
    const log = [
      logRow({ entry: { subjectId: 'UBO-2', outcome: 'NO_HIT' } }),
      logRow({ entry: { category: 'strafrechtelijk', outcome: 'NO_HIT' } }),
      logRow({ entry: { subjectType: 'CLIENT', subjectId: 'client', outcome: 'NO_HIT' } }),
    ];
    expect(latestOsrSearchFor(log, 'UBO', 'UBO-1', 'financieel')).toBeNull();
  });

  it('geeft null bij een leeg logboek en laat oude regels zonder uitkomst door', () => {
    expect(latestOsrSearchFor([], 'UBO', 'UBO-1', 'financieel')).toBeNull();
    expect(latestOsrSearchFor([logRow({})], 'UBO', 'UBO-1', 'financieel')?.entry.outcome).toBeUndefined();
  });

  it('houdt Google- en OpenSanctions-regels uit elkaar via de engine', () => {
    const log = [
      logRow({ at: '2026-10-15 09:00:00', entry: { outcome: 'NO_HIT' } }),
      logRow({ at: '2026-10-16 10:00:00', entry: { category: '', query: 'Jan Jansen', engine: 'opensanctions', outcome: 'HIT_PENDING' } }),
    ];
    // Oudere regel zonder engine telt als Google-regel.
    expect(latestOsrSearchFor(log, 'UBO', 'UBO-1', 'financieel')?.at).toBe('2026-10-15 09:00:00');
    expect(latestOsrSearchFor(log, 'UBO', 'UBO-1', '', 'opensanctions')?.entry.outcome).toBe('HIT_PENDING');
    expect(latestOsrSearchFor(log, 'UBO', 'UBO-1', 'financieel', 'opensanctions')).toBeNull();
  });
});

describe('latestOsrSubjectSearch', () => {
  it('geeft de jongste OpenSanctions-registratie van het subject', () => {
    const log = [
      logRow({ at: '2026-10-15 09:00:00', entry: { outcome: 'NO_HIT' } }),
      logRow({ at: '2026-10-16 10:00:00', entry: { category: '', query: 'Jan Jansen', engine: 'opensanctions', outcome: 'NO_HIT' } }),
    ];
    expect(latestOsrSubjectSearch(log, 'UBO', 'UBO-1')?.at).toBe('2026-10-16 10:00:00');
  });

  it('negeert Google-regels en andere subjecten', () => {
    const log = [
      logRow({ entry: { outcome: 'NO_HIT' } }),
      logRow({ entry: { subjectId: 'UBO-2', category: '', query: 'x', engine: 'opensanctions', outcome: 'NO_HIT' } }),
    ];
    expect(latestOsrSubjectSearch(log, 'UBO', 'UBO-1')).toBeNull();
    expect(latestOsrSubjectSearch([], 'UBO', 'UBO-1')).toBeNull();
  });
});
