/**
 * scripts/report-deploy-state.mjs
 *
 * Draait na 'npm run deploy:local' en meldt wat er in de webroot staat:
 *   - of index.html de gebouwde versie is (en dus niet gecommit mag worden),
 *   - of alle bundels/ stylesheets die index.html aanroept ook echt bestaan,
 *     zodat een mislukte of onvolledige copy direct zichtbaar is.
 *
 * Bewust alleen een melding: het script wijzigt niets en faalt niet, want een
 * deploy die technisch gelukt is maar een ontbrekend artefact heeft, moet
 * zichtbaar zijn voor een mens.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = join(root, 'index.html');

let html;
try {
  html = readFileSync(indexPath, 'utf8');
} catch {
  console.error('Deploy-rapport: index.html niet gevonden op %s', indexPath);
  process.exit(1);
}

const isDevEntry = html.includes('src="assets/main.ts"');
console.log(
  isDevEntry
    ? 'Deploy-rapport: index.html is de DEV-entry (assets/main.ts). De webroot serveert dus geen gebouwde bundel.'
    : 'Deploy-rapport: index.html is de gebouwde versie. Git toont hem als gewijzigd - commit hem niet.'
);

const base = /\/kantoor-dashboard\//.test(html) ? '/kantoor-dashboard/' : '/';
// De build-HTML verwijst met de Vite-base ("/kantoor-dashboard/assets/...");
// voor de bestandscontrole strippen we die, want het webroot is deze map zelf.
const stripBase = (ref) => (base !== '/' && ref.startsWith(base) ? ref.slice(base.length) : ref);

const refs = [
  ...new Set(
    [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((match) => match[1])
      .map(stripBase)
      .filter((ref) => ref.startsWith('assets/'))
  ),
];

const missing = [];
for (const ref of refs) {
  const path = join(root, ref);
  if (existsSync(path)) {
    console.log('  aanwezig  %s', ref);
  } else {
    missing.push(ref);
    console.log('  ONTBREEKT %s', ref);
  }
}

console.log(
  '  base      %s | %d van %d artefacten aanwezig',
  base,
  refs.length - missing.length,
  refs.length
);