// scripts/e2e-server.cjs — start de E2E-omgeving voor Playwright.
//
// Start:
//  1. een PHP-server (127.0.0.1:8081) met docroot = deze worktree. Vite
//     verwijdert de frontend-prefix /kantoor-dashboard uit API-paden voordat
//     ze naar deze server gaan. KANTOOR_ENV_FILE wijst naar .env.test.
//  2. de Vite-devserver (127.0.0.1:5174, strictPort) met VITE_API_TARGET
//     naar de PHP-testserver, zodat de SPA én de API beide tegen de
//     test-database draaien en de live-statuscijfers niet vervuilen.
//
// Gebruikt door playwright.config.ts (webServer). Node CJS, geen build nodig.

const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const phpBin = process.env.PHP_BIN || 'C:\\xampp\\php\\php.exe';
const testEnv = process.env.KANTOOR_ENV_FILE || path.join(root, '.env.test');
const phpPort = 8081;
const vitePort = 5174;

const children = [];

function start(name, cmd, args, env) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });
  children.push(child);
  child.on('exit', (code) => {
    if (code && code !== 0) process.exitCode = code;
  });
  return child;
}

start('php', phpBin, ['-S', `127.0.0.1:${phpPort}`, '-t', root], {
  KANTOOR_ENV_FILE: testEnv,
});

// npm.cmd spawnen zonder shell geeft EINVAL op Windows; daarom Vite direct
// via node aanroepen (node_modules/vite/bin/vite.js).
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
start('vite', process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort'], {
  VITE_API_TARGET: `http://127.0.0.1:${phpPort}`,
  VITE_API_PREFIX_REWRITE: 'true',
});

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill();
  }
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', shutdown);

// Zorg dat de test-DB een klant van het type 'person' heeft, zodat de E2E-test
// voor planning-bulkgeneratie niet stilletjes skipt (de clients-API kan het
// type niet zetten; alleen directe inserts wel). Idempotent via naam-check.
function loadEnv(file) {
  const out = {};
  const raw = fs.readFileSync(file, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function seedPersonClient() {
  const env = loadEnv(testEnv);
  const php = [
    '-r',
    '$p=new PDO("mysql:host=".getenv("DB_HOST").";port=".getenv("DB_PORT").";dbname=".getenv("DB_NAME").";charset=utf8mb4",getenv("DB_USER"),getenv("DB_PASS"));' +
      '$s=$p->prepare("SELECT COUNT(*) FROM clients WHERE name=?");$s->execute(["E2E Batch Klant"]);' +
      'if((int)$s->fetchColumn()===0){$p->prepare("INSERT INTO clients(name,type) VALUES(?,?)")->execute(["E2E Batch Klant","person"]);echo "seeded";}else{echo "exists";}',
  ];
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = spawnSync(phpBin, php, {
      cwd: root,
      env: { ...process.env, ...env },
      encoding: 'utf8',
      timeout: 10_000,
    });
    if (res.status === 0) {
      console.log('[e2e-server] test-DB seed:', (res.stdout || '').trim());
      return;
    }
    if (attempt === 5) {
      console.error('[e2e-server] test-DB seed mislukt:', res.stderr || res.stdout);
      return;
    }
    sleep(1000);
  }
}

// Draai pending migraties op de test-DB vóór het seeden.
function runMigrations() {
  const env = loadEnv(testEnv);
  const res = spawnSync(phpBin, [path.join(root, 'scripts', 'migrate.php')], {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (res.status === 0) {
    console.log('[e2e-server] migraties:', (res.stdout || '').trim().split('\\n').pop());
  } else {
    console.error('[e2e-server] migraties mislukt:', res.stderr || res.stdout);
  }
}
runMigrations();

seedPersonClient();

function seedSeniorApprover() {
  const env = loadEnv(testEnv);
  const php = [
    '-r',
    '$p=new PDO("mysql:host=".getenv("DB_HOST").";port=".getenv("DB_PORT").";dbname=".getenv("DB_NAME").";charset=utf8mb4",getenv("DB_USER"),getenv("DB_PASS"));' +
      '$hash=password_hash("SeniorE2E1234!",PASSWORD_DEFAULT);' +
      '$s=$p->prepare("INSERT INTO users(name,password_hash,role,totp_secret,totp_enabled) VALUES(?,?,?,?,1) ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash),role=VALUES(role),totp_secret=VALUES(totp_secret),totp_enabled=1");' +
      '$s->execute(["e2e-senior",$hash,"senior_goedkeurder","KANTOOR2FATESTSEEDABCDEFGHIJKLMNOPQRSTUVWXYZ234567"]);echo "seeded";',
  ];
  const res = spawnSync(phpBin, php, {
    cwd: root,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (res.status === 0) {
    console.log('[e2e-server] senior-goedkeurder seed:', (res.stdout || '').trim());
  } else {
    console.error('[e2e-server] senior-goedkeurder seed mislukt:', res.stderr || res.stdout);
  }
}

seedSeniorApprover();
