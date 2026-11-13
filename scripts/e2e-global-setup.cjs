// scripts/e2e-global-setup.cjs - Playwright global setup.
// Ruimt E2E-testdata op in de test-database vóór de testsuite.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function globalSetup() {
  const root = path.resolve(__dirname, '..');
  const phpBin = process.env.PHP_BIN || 'C:\\xampp\\php\\php.exe';
  const testEnv = process.env.KANTOOR_ENV_FILE || path.join(root, '.env.test');

  // Load env
  const env = {};
  const raw = require('node:fs').readFileSync(testEnv, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2];
  }

  const res = spawnSync(phpBin, [path.join(root, 'scripts', 'e2e-cleanup.php')], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 30_000,
  });

  if (res.status !== 0) {
    console.error('[e2e-global-setup] cleanup mislukt:', res.stderr || res.stdout);
  } else {
    console.log('[e2e-global-setup]', (res.stdout || '').trim());
  }
};