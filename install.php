<?php
declare(strict_types=1);

/**
 * Kantoor-Dashboard Installer
 * 
 * Eerste keer: toont formulier voor DB-gegevens + admin-account.
 * Als .env al bestaat: redirect naar index.html.
 */

$envPath = __DIR__ . '/.env';
$step = $_POST['step'] ?? 'form';
$error = '';

// Helper: test of .env + DB connectie werkt
function isInstalled(string $envPath): bool {
    if (!file_exists($envPath)) return false;
    require_once __DIR__ . '/api/config.php';
    try {
        $pdo = new PDO(
            'mysql:host=' . DB_HOST . ';port=' . DB_PORT . ';dbname=' . DB_NAME . ';charset=utf8mb4',
            DB_USER,
            DB_PASS,
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
        );
        return true;
    } catch (PDOException $e) {
        return false;
    }
}

// Al geïnstalleerd? Redirect.
if ($step === 'form' && isInstalled($envPath)) {
    header('Location: index.html');
    exit;
}

// Verwerk installatie
if ($step === 'install') {
    require_once __DIR__ . '/api/validate.php';

    $dbHost = trim($_POST['db_host'] ?? '');
    $dbPort = trim($_POST['db_port'] ?? '');
    $dbName = trim($_POST['db_name'] ?? '');
    $dbUser = trim($_POST['db_user'] ?? '');
    $dbPass = $_POST['db_pass'] ?? '';
    $adminName = trim($_POST['admin_name'] ?? '');
    $adminPass = $_POST['admin_pass'] ?? '';

    if ($dbHost === '' || $dbPort === '' || $dbName === '' || $dbUser === '') {
        $error = 'Vul alle database-velden in.';
    } elseif ($adminName === '' || $adminPass === '') {
        $error = 'Vul een beheerdersnaam en -wachtwoord in.';
    } elseif (($passwordError = validatePassword($adminPass, 'Wachtwoord')) !== null) {
        $error = $passwordError;
    } else {
        try {
            // Test connectie zonder database (CREATE DATABASE kan nodig zijn)
            $dsn = 'mysql:host=' . $dbHost . ';port=' . $dbPort . ';charset=utf8mb4';
            $pdo = new PDO($dsn, $dbUser, $dbPass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

            // Database aanmaken als die nog niet bestaat
            $pdo->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '``', $dbName) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
            $pdo->exec('USE `' . str_replace('`', '``', $dbName) . '`');

            // Schema uitvoeren (exclusief CREATE DATABASE / CREATE USER / GRANT)
            $schema = file_get_contents(__DIR__ . '/schema.sql');
            $statements = explode(';', $schema);
            foreach ($statements as $stmt) {
                $stmt = trim($stmt);
                if ($stmt === '') continue;
                // Sla CREATE DATABASE / USER / GRANT / FLUSH / USE over (die zijn voor handmatig gebruik)
                $upper = strtoupper(substr($stmt, 0, 20));
                if (str_contains($upper, 'CREATE DATABASE') || str_contains($upper, 'CREATE USER') || str_contains($upper, 'GRANT') || str_contains($upper, 'FLUSH') || str_contains($upper, 'USE ')) continue;
                try {
                    $pdo->exec($stmt);
                } catch (PDOException $e) {
                    // Negeer 'duplicate column/index' etc.
                }
            }

            // Zet db_version op 1 (initiële schema-versie)
            $pdo->exec("INSERT IGNORE INTO db_version (version, name) VALUES (1, '001_initial.sql')");

            // Admin aanmaken
            $hash = password_hash($adminPass, PASSWORD_DEFAULT);
            $stmt = $pdo->prepare('INSERT INTO users (name, password_hash, role) VALUES (?, ?, ?)');
            $stmt->execute([$adminName, $hash, 'beheerder']);

            // .env schrijven (inclusief unieke encryptie-/MFA-sleutel)
            $envContent = "DB_HOST={$dbHost}\nDB_PORT={$dbPort}\nDB_NAME={$dbName}\nDB_USER={$dbUser}\nDB_PASS={$dbPass}\nAPP_DEBUG=false\nCREDENTIALS_KEY=" . bin2hex(random_bytes(32)) . "\n";
            file_put_contents($envPath, $envContent);

            // Installer beschermen tegen hergebruik
            rename(__DIR__ . '/install.php', __DIR__ . '/install.php.bak');

            // Klaar — redirect naar login
            header('Location: index.html');
            exit;

        } catch (PDOException $e) {
            $error = 'Databasefout: ' . $e->getMessage();
        } catch (Exception $e) {
            $error = 'Fout: ' . $e->getMessage();
        }
    }
}

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'ON' : 'UIT';
?>
<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Installatie — Kantoor-Dashboard</title>
<style>
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; background: #f0f2f5; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
.card { background: #fff; border-radius: 12px; padding: 32px; max-width: 520px; width: 100%; box-shadow: 0 2px 12px rgba(0,0,0,.08); }
h1 { font-size: 1.4rem; margin: 0 0 4px; }
p { color: #555; margin: 0 0 20px; font-size: .9rem; }
label { display: block; font-weight: 600; margin-top: 14px; font-size: .85rem; }
input, select { width: 100%; padding: 10px 12px; border: 1px solid #ccc; border-radius: 6px; font-size: .95rem; margin-top: 4px; }
input:focus { border-color: #2563eb; outline: none; box-shadow: 0 0 0 3px rgba(37,99,235,.15); }
.btn { margin-top: 20px; width: 100%; padding: 12px; background: #2563eb; color: #fff; border: none; border-radius: 6px; font-size: 1rem; cursor: pointer; }
.btn:hover { background: #1d4ed8; }
.error { background: #fef2f2; color: #b91c1c; padding: 10px 14px; border-radius: 6px; margin-bottom: 16px; font-size: .85rem; }
.info { background: #f0f9ff; padding: 8px 12px; border-radius: 6px; font-size: .82rem; margin-top: 10px; color: #1e40af; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.full { grid-column: 1 / -1; }
</style>
</head>
<body>
<div class="card">
  <h1>📋 Kantoor-Dashboard installeren</h1>
  <p>Vul de databasegegevens in en maak een eerste beheerder aan.</p>

  <?php if ($error): ?><div class="error"><?= htmlspecialchars($error) ?></div><?php endif; ?>

  <div class="info">HTTPS: <strong><?= $https ?></strong> — de installer detecteert dit automatisch.</div>

  <form method="post">
    <input type="hidden" name="step" value="install">

    <h3 style="margin:20px 0 0;font-size:1rem;">Database</h3>
    <div class="grid">
      <div>
        <label for="db_host">Host</label>
        <input id="db_host" name="db_host" value="127.0.0.1" required>
      </div>
      <div>
        <label for="db_port">Poort</label>
        <input id="db_port" name="db_port" value="3306" required>
      </div>
    </div>
    <label for="db_name">Database naam</label>
    <input id="db_name" name="db_name" value="kantoor_dashboard" required>
    <div class="grid">
      <div>
        <label for="db_user">Gebruiker</label>
        <input id="db_user" name="db_user" value="kantoor" required>
      </div>
      <div>
        <label for="db_pass">Wachtwoord</label>
        <input id="db_pass" name="db_pass" type="password" placeholder="(leeg als geen wachtwoord)">
      </div>
    </div>

    <h3 style="margin:20px 0 0;font-size:1rem;">Eerste beheerder</h3>
    <div class="grid">
      <div>
        <label for="admin_name">Naam</label>
        <input id="admin_name" name="admin_name" required>
      </div>
      <div>
        <label for="admin_pass">Wachtwoord (min. 10 tekens, hoofdletter en cijfer)</label>
        <input id="admin_pass" name="admin_pass" type="password" minlength="10" required>
      </div>
    </div>

    <button class="btn">Installeren</button>
  </form>
</div>
</body>
</html>
