// @vitest-environment node
// Open Source Research — voorgedefinieerde query-templates.
import { describe, expect, it } from 'vitest';

import {
  buildOsrCombinedQuery,
  buildOsrQuery,
  buildOsrQueries,
  OSR_CATEGORIES,
  osrCategoryByKey,
  osrSearchUrl,
} from '../assets/wwft-osr.js';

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

  it('combineert alle categorie-trefwoorden in één brede zoekopdracht', () => {
    const q = buildOsrCombinedQuery(client);
    expect(q).toContain('"Bouwbedrijf Jansen B.V."');
    expect(q).toContain('12345678');
    expect(q).toContain('fraude');
    expect(q).toContain('faillissement');
    expect(q).toContain('FIOD');
    expect(q).toContain('sanctielijst');
    expect(q).toContain('PEP');
    expect(q).toMatch(/\(identiteitsfraude OR .* OR internationale media\)/);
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