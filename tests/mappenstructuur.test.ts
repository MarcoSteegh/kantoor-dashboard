import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFolderTree, countFolderNodes, expandFolderPaths } from '../assets/mappenstructuur.ts';

const realTemplates = JSON.parse(
  readFileSync(resolve('api/folder-templates.json'), 'utf8')
) as { business: string[]; private: string[] };

describe('expandFolderPaths', () => {
  const templates = [
    '{year}/01 - Jaardossier/J1 - VPB',
    '{year}/02 - IB-dossier/I1 - IB man',
    '{year}/03 - Aantekeningen',
    '{year}/04 - Advies',
    'Permanent dossier/P0 - WWFT',
    'Permanent dossier/P1 - Basisgegevens',
  ];

  it('herhaalt jaarmappen per jaar', () => {
    const paths = expandFolderPaths(templates, 2026, 2027, false);
    expect(paths).toContain('2026/01 - Jaardossier/J1 - VPB');
    expect(paths).toContain('2027/01 - Jaardossier/J1 - VPB');
  });

  it('telt permanente mappen maar één keer over meerdere jaren', () => {
    const paths = expandFolderPaths(templates, 2024, 2026, false);
    expect(paths.filter(p => p.startsWith('Permanent dossier/'))).toEqual([
      'Permanent dossier/P0 - WWFT',
      'Permanent dossier/P1 - Basisgegevens',
    ]);
  });

  it('levert unieke paden zonder duplicaten', () => {
    const paths = expandFolderPaths(templates, 2025, 2026, false);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('houdt permanente mappen ook bij een lege jaarreeks', () => {
    const paths = expandFolderPaths(templates, 2026, 2025, false);
    expect(paths).toEqual(['Permanent dossier/P0 - WWFT', 'Permanent dossier/P1 - Basisgegevens']);
  });

  it('sluit het IB-dossier uit en hernummert 03/04', () => {
    const paths = expandFolderPaths(templates, 2026, 2026, true);
    expect(paths).not.toContain('2026/02 - IB-dossier/I1 - IB man');
    expect(paths).toContain('2026/02 - Aantekeningen');
    expect(paths).toContain('2026/03 - Advies');
  });

  it('komt overeen met de zakelijke templates (2 jaar = 38 paden)', () => {
    expect(expandFolderPaths(realTemplates.business, 2026, 2027, false)).toHaveLength(38);
  });

  it('komt overeen met de particuliere templates (2 jaar = 20 paden)', () => {
    expect(expandFolderPaths(realTemplates.private, 2026, 2027, false)).toHaveLength(20);
  });
});

describe('countFolderNodes', () => {
  it('telt alle mappen inclusief tussenmappen en de klantmap', () => {
    const paths = expandFolderPaths(
      ['{year}/01 - Jaardossier/J1 - VPB', 'Permanent dossier/P0 - WWFT'],
      2026,
      2027,
      false
    );
    expect(countFolderNodes(buildFolderTree(paths))).toBe(9);
  });

  it('telt de zakelijke structuur inclusief tussenmappen (2 jaar = 46)', () => {
    const paths = expandFolderPaths(realTemplates.business, 2026, 2027, false);
    expect(countFolderNodes(buildFolderTree(paths))).toBe(46);
  });

  it('komt overeen met de particuliere templates (2 jaar = 24 mappen)', () => {
    expect(buildFolderTree(realTemplates.private).constructor).toBe(Object);
    const paths = expandFolderPaths(realTemplates.private, 2026, 2027, false);
    expect(countFolderNodes(buildFolderTree(paths))).toBe(24);
  });
});