<?php
declare(strict_types=1);
require_once __DIR__ . '/api/db.php';
$user = trim($_POST['user'] ?? '');
$pass = $_POST['pass'] ?? '';
$done = false;
if ($user !== '' && $pass !== '') {
    $hash = password_hash($pass, PASSWORD_DEFAULT);
    $stmt = db()->prepare('UPDATE users SET password_hash = ? WHERE name = ?');
    $stmt->execute([$hash, $user]);
    $done = true;
}
?>
<!DOCTYPE html><html lang="nl"><head><meta charset="UTF-8"><title>Wachtwoord resetten</title><style>body{font-family:system-ui;background:#f0f2f5;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}.card{background:#fff;padding:32px;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08);max-width:400px;width:100%}input{width:100%;padding:10px;border:1px solid #ccc;border-radius:6px;margin:6px 0 14px}.btn{background:#2563eb;color:#fff;border:none;padding:12px;border-radius:6px;width:100%;cursor:pointer}.done{background:#dcfce7;padding:12px;border-radius:6px;margin-bottom:16px}</style></head><body><div class="card">
<?php if ($done): ?><div class="done">Wachtwoord voor <strong><?= htmlspecialchars($user) ?></strong> is gereset.</div><?php endif; ?>
<form method="post">
<label>Gebruikersnaam</label><input name="user" value="Marco" required>
<label>Nieuw wachtwoord</label><input name="pass" type="password" required minlength="4">
<button class="btn">Reset</button>
</form>
<p style="margin-top:16px;font-size:.8rem;color:#888">Verwijder dit bestand na gebruik.</p>
</div></body></html>
