<?php
declare(strict_types=1);

/**
 * Kantoor-Dashboard Updater
 * 
 * Alleen voor beheerders. Toont huidige databaseversie + beschikbare migraties.
 * Kan back-up maken vóór het uitvoeren van migraties.
 */

require_once __DIR__ . '/api/config.php';
require_once __DIR__ . '/api/db.php';
require_once __DIR__ . '/api/auth.php';
require_once __DIR__ . '/api/migrate.php';
require_once __DIR__ . '/api/mysqldump.php';

$user = requireAdmin();
ensureCsrfToken();
$pdo = db();

$currentVersion = getDbVersion($pdo);
$pending = getPendingMigrations($currentVersion);
$results = [];
$backupError = '';

// Verwerk actie
$action = $_POST['action'] ?? '';

if ($action !== '') {
    requireCsrfToken();
}

if ($action === 'backup') {
    $backupDir = dirname(__DIR__, 2) . '/backups';
    if (!is_dir($backupDir)) mkdir($backupDir, 0777, true);
    $ts = date('Y-m-d_Hi');
    $file = $backupDir . "/pre_update_{$ts}.sql";

    if (findMysqldump() === null) {
        $backupError = 'mysqldump niet gevonden. Back-up overgeslagen.';
    } else {
        $exitCode = -1;
        $stderr = '';
        $dump = runMysqldump(['--no-tablespaces', DB_NAME], $exitCode, $stderr);
        if ($exitCode !== 0 || $dump === null || $dump === '') {
            $backupError = 'mysqldump commando mislukt: ' . trim($stderr !== '' ? $stderr : 'exit-code ' . $exitCode);
        } else {
            file_put_contents($file, $dump);
        }
    }
}

if ($action === 'migrate') {
    $results = runPendingMigrations($pdo);
    $currentVersion = getDbVersion($pdo);
    $pending = getPendingMigrations($currentVersion);
}
?>
<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Update — Kantoor-Dashboard</title>
<style>
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; background: #f0f2f5; margin: 0; padding: 20px; display: flex; justify-content: center; }
.card { background: #fff; border-radius: 12px; padding: 32px; max-width: 640px; width: 100%; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
h1 { font-size: 1.4rem; margin: 0 0 4px; }
.info { color: #555; font-size: .9rem; margin-bottom: 20px; }
label { display: block; font-weight: 600; margin-top: 14px; font-size: .85rem; }
.btn { display: inline-block; margin-top: 12px; padding: 10px 20px; border: none; border-radius: 6px; font-size: .95rem; cursor: pointer; }
.btn-primary { background: #2563eb; color: #fff; }
.btn-primary:hover { background: #1d4ed8; }
.btn-warning { background: #d97706; color: #fff; margin-right: 8px; }
.btn-warning:hover { background: #b45309; }
.btn:disabled { opacity: .5; cursor: default; }
.success { background: #f0fdf4; color: #15803d; padding: 12px; border-radius: 6px; margin-bottom: 12px; font-size: .85rem; }
.error { background: #fef2f2; color: #b91c1c; padding: 12px; border-radius: 6px; margin-bottom: 12px; font-size: .85rem; }
table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: .85rem; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e5e7eb; }
th { font-weight: 600; }
.badge-ok { background: #dcfce7; color: #15803d; padding: 2px 8px; border-radius: 10px; font-size: .8rem; }
.badge-fail { background: #fef2f2; color: #b91c1c; padding: 2px 8px; border-radius: 10px; font-size: .8rem; }
.badge-pending { background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 10px; font-size: .8rem; }
.nav { margin-top: 20px; }
.nav a { color: #2563eb; text-decoration: none; font-size: .9rem; }
.nav a:hover { text-decoration: underline; }
</style>
</head>
<body>
<div class="card">
  <h1>🔄 Database-updates</h1>
  <p class="info">Ingelogd als <strong><?= htmlspecialchars($user['name'] ?? '') ?></strong></p>

  <p>Huidige databaseversie: <strong>v<?= $currentVersion ?></strong></p>

  <?php if ($currentVersion < 2): ?>
    <div class="error">
      <strong>Verse installatie: de migraties hieronder zijn verplicht.</strong><br>
      De installer (<code>install.php</code>) laadt alleen <code>schema.sql</code> met de
      basistabellen van het kantoorgedeelte. De WWFT/AMLR-module, de kantoorbrede
      instellingen en alle overige onderdelen komen uit migratiebestanden.
      Voer alles hieronder uit, anders ontbreekt de cliëntenonderzoek-module.
    </div>
  <?php elseif (count($pending) > 0): ?>
    <div class="error">
      Er staan <strong><?= count($pending) ?></strong> migratie(s) open. De app werkt
      niet volledig zolang die niet zijn uitgevoerd.
    </div>
  <?php else: ?>
    <div class="success">De database is bij; er zijn geen migraties open.</div>
  <?php endif; ?>

  <?php if ($backupError): ?><div class="error"><?= htmlspecialchars($backupError) ?></div><?php endif; ?>

  <?php if ($results): ?>
    <h3>Resultaten</h3>
    <table>
      <tr><th>Versie</th><th>Migratie</th><th>Status</th></tr>
      <?php foreach ($results as $r): ?>
        <tr>
          <td><?= $r['version'] ?></td>
          <td><?= htmlspecialchars($r['name']) ?></td>
          <td><?= $r['ok']
                ? '<span class="badge-ok">✓ gelukt</span>'
                    . (!empty($r['skipped'])
                        ? ' <span class="badge-ok">' . (int) $r['skipped'] . ' al aanwezig</span>'
                        : '')
                : '<span class="badge-fail">✗ ' . htmlspecialchars((string) $r['error']) . '</span>' ?></td>
        </tr>
      <?php endforeach; ?>
    </table>
  <?php endif; ?>

  <?php if ($pending): ?>
    <h3>Beschikbare updates</h3>
    <table>
      <tr><th>Versie</th><th>Bestand</th></tr>
      <?php foreach ($pending as $m): ?>
        <tr>
          <td><?= $m['version'] ?></td>
          <td><?= htmlspecialchars($m['name']) ?></td>
          <td><span class="badge-pending">klaar om uit te voeren</span></td>
        </tr>
      <?php endforeach; ?>
    </table>

    <form method="post" style="display:inline">
      <input type="hidden" name="_csrf_token" value="<?= htmlspecialchars($_SESSION['csrf_token']) ?>">
      <input type="hidden" name="action" value="backup">
      <button class="btn btn-warning">💾 Eerst back-up maken</button>
    </form>
    <form method="post" style="display:inline">
      <input type="hidden" name="_csrf_token" value="<?= htmlspecialchars($_SESSION['csrf_token']) ?>">
      <input type="hidden" name="action" value="migrate">
      <button class="btn btn-primary">Updates uitvoeren</button>
    </form>
  <?php else: ?>
    <div class="success">✓ Database is up-to-date (v<?= $currentVersion ?>). Geen updates beschikbaar.</div>
  <?php endif; ?>

  <div class="nav"><a href="index.html">← Terug naar dashboard</a></div>
</div>
</body>
</html>
