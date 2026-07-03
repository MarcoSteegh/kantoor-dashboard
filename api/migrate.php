<?php
declare(strict_types=1);

define('MIGRATIONS_DIR', __DIR__ . '/migrations');

function getDbVersion(PDO $pdo): int {
    try {
        $stmt = $pdo->query('SELECT COALESCE(MAX(version), 0) FROM db_version');
        return (int)$stmt->fetchColumn();
    } catch (PDOException $e) {
        return 0;
    }
}

function getPendingMigrations(int $currentVersion): array {
    $files = glob(MIGRATIONS_DIR . '/*.sql');
    if ($files === false) return [];

    $pending = [];
    foreach ($files as $file) {
        $basename = basename($file);
        if (!preg_match('/^(\d+)_/', $basename, $m)) continue;
        $version = (int)$m[1];
        if ($version > $currentVersion) {
            $pending[] = ['file' => $file, 'version' => $version, 'name' => $basename];
        }
    }
    usort($pending, fn($a, $b) => $a['version'] - $b['version']);
    return $pending;
}

function runMigration(PDO $pdo, array $migration): ?string {
    $sql = file_get_contents($migration['file']);
    if ($sql === false || trim($sql) === '') return null;

    try {
        $pdo->beginTransaction();
        $pdo->exec($sql);
        $stmt = $pdo->prepare('INSERT INTO db_version (version, name) VALUES (?, ?)');
        $stmt->execute([$migration['version'], $migration['name']]);
        $pdo->commit();
        return null;
    } catch (Exception $e) {
        $pdo->rollBack();
        return $e->getMessage();
    }
}

function runPendingMigrations(PDO $pdo): array {
    $current = getDbVersion($pdo);
    $pending = getPendingMigrations($current);
    $results = [];

    foreach ($pending as $m) {
        $error = runMigration($pdo, $m);
        $results[] = [
            'version' => $m['version'],
            'name' => $m['name'],
            'ok' => $error === null,
            'error' => $error,
        ];
        if ($error !== null) break;
    }

    return $results;
}
