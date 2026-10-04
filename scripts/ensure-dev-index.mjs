/**
 * scripts/ensure-dev-index.mjs
 *
 * De webroot is deze git-checkout, dus 'npm run deploy:local' overschrijft
 * index.html met de gebouwde versie (verwijzingen naar assets/index-<hash>.js
 * en base /kantoor-dashboard/). De dev-server gebruikt hetzelfde bestand als
 * entry en zou dan naar een niet-bestaand build-artefact verwijzen.
 *
 * Draait als pre-hook van 'npm run dev' en zet de entry terug naar de
 * dev-versie uit git als er nog build-output in staat. Idempotent: als index.html
 * al de dev-entry is, gebeurt er niets.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = join(root, 'index.html');

const DEV_ENTRY = 'src="assets/main.ts"';
// Build-output is herkenbaar aan een gehashte bundleverwijzing; het pad bevat
// de Vite-base, terwijl de dev-entry dat niet doet.
const BUILD_OUTPUT = /(?:src|href)="(?:\/kantoor-dashboard\/)?assets\/[^"]*-[A-Za-z0-9_-]{8}\.(?:js|css)"/;

let html;
try {
  html = readFileSync(indexPath, 'utf8');
} catch {
  console.error('index.html niet gevonden op %s', indexPath);
  process.exit(1);
}

if (html.includes(DEV_ENTRY)) {
  process.exit(0);
}

if (!BUILD_OUTPUT.test(html)) {
  console.warn(
    'index.html bevat geen dev-entry (%s) maar ook geen herkenbare build-output; ' +
      'laat hem ongemoeid en controleer het bestand zelf.',
    DEV_ENTRY
  );
  process.exit(0);
}

try {
  execFileSync('git', ['checkout', '--', 'index.html'], { cwd: root, stdio: 'pipe' });
} catch {
  console.error(
    'Kon index.html niet uit git terugzetten. Doe dit handmatig: git checkout -- index.html'
  );
  process.exit(1);
}

console.log(
  'index.html bevatte build-output en is teruggezet op de dev-entry (assets/main.ts).\n' +
    'Let op: als Apache deze map als webroot serveert, is die pagina nu weer de\n' +
    'dev-versie. Zet de productie-output terug met: npm run deploy:local'
);