<?php
declare(strict_types=1);

/**
 * scripts/sql-runner.php
 *
 * Gedeelde tolerante SQL-runner voor DB-provisioning (schema.sql + migraties).
 * Gebruikt door scripts/api-integration-setup.php en scripts/docker-init.php,
 * zodat verse installaties en de CI-testdatabase exact dezelfde provisioning krijgen.
 *
 * Principes:
 *   - statement-splitsing respecteert lijn-/blokcommentaar en string-literals
 *   - duplicate column/key en 'can't drop' worden genegeerd (idempotent)
 */

/** Voer SQL uit, negeer 'duplicate column/index' en 'can't drop' (idempotent). */
function execTolerant(PDO $pdo, string $sql, array &$errors, string $label): void {
    try {
        $pdo->exec($sql);
    } catch (PDOException $e) {
        $code = (int)($e->errorInfo[1] ?? 0); // MySQL-specifieke DDL-foutcode
        // 1060 = duplicate column, 1061 = duplicate key, 1091 = can't drop (ontbreekt al), 1359 = trigger bestaat al
        if (in_array($code, [1060, 1061, 1091, 1359], true)) {
            return;
        }
        // MariaDB meldt een dubbele foreign key als 1005 met errno 121
        // ("Duplicate key on write or update") in plaats van MySQLs 1826.
        if ($code === 1005
            && ((int)($e->errorInfo[2] ?? 0) === 121
                || stripos($e->getMessage(), 'Duplicate key') !== false)
        ) {
            return;
        }
        $errors[] = "$label: " . $e->getMessage();
        // 1419 = CREATE TRIGGER/TRIGGERFUNCTION geweigerd: binaire logging staat aan
        // en de gebruiker heeft geen SUPER. Zet log_bin_trust_function_creators=1
        // (MySQL 8: --log-bin-trust-function-creators=1) of geef de user SUPER.
        if ($code === 1419) {
            $errors[] = "$label: hint voor 1419 - de DB-verbinding mag geen triggers aanmaken "
                . "zolang log_bin_trust_function_creators=0; start MySQL met "
                . "--log-bin-trust-function-creators=1 of verbind als root.";
        }
    }
}

/**
 * Splits SQL op ';' maar respecteert commentaar en string-literals,
 * zodat een ';' in een commentaar of string het statement niet breekt.
 * Ondersteunt -- / # lijncommentaar en blokcommentaar.
 */
function splitStatements(string $sql): array {
    $statements = [];
    $current = '';
    $len = strlen($sql);
    $inString = null;
    $inLineComment = false;
    $inBlockComment = false;

    for ($i = 0; $i < $len; $i++) {
        $c = $sql[$i];
        $next = $i + 1 < $len ? $sql[$i + 1] : '';

        if ($inLineComment) {
            $current .= $c;
            if ($c === "\n") $inLineComment = false;
            continue;
        }
        if ($inBlockComment) {
            $current .= $c;
            if ($c === '*' && $next === '/') {
                $current .= $next;
                $inBlockComment = false;
                $i++;
            }
            continue;
        }
        if ($inString !== null) {
            $current .= $c;
            if ($c === '\\' && $next !== '') {
                $current .= $next;
                $i++;
                continue;
            }
            if ($c === $inString) $inString = null;
            continue;
        }

        if ($c === '-' && $next === '-') {
            $inLineComment = true;
            $current .= '--';
            $i++;
            continue;
        }
        if ($c === '#') {
            $inLineComment = true;
            $current .= '#';
            continue;
        }
        if ($c === '/' && $next === '*') {
            $inBlockComment = true;
            $current .= '/*';
            $i++;
            continue;
        }
        if ($c === "'" || $c === '"' || $c === '`') {
            $inString = $c;
            $current .= $c;
            continue;
        }
        if ($c === ';') {
            $trimmed = trim($current);
            if ($trimmed !== '') $statements[] = $trimmed;
            $current = '';
            continue;
        }
        $current .= $c;
    }
    $trimmed = trim($current);
    if ($trimmed !== '') $statements[] = $trimmed;

    return $statements;
}

/** Strip voorafgaande SQL-commentaar (--, #, blok) van een statement voor patroonherkenning. */
function stripLeadingComments(string $stmt): string {
    // trim(): na het strippen van commentaarregels blijft een lege regel staan
    // vóór het eigenlijke statement (bijv. '\nINSERT INTO db_version...'), waardoor
    // ankers als '^INSERT' anders niet matchen.
    return trim(preg_replace('/^\s*((--[^\n]*(?:\n|$))|(\#[^\n]*(?:\n|$))|(\/\*.*?\*\/))+/is', '', $stmt) ?? $stmt);
}

/** Voer een SQL-bestand uit, statement voor statement, tolerant bij duplicates. */
function execSqlFile(PDO $pdo, string $path, array &$errors, callable $shouldSkip): void {
    $sql = file_get_contents($path);
    if ($sql === false) {
        $errors[] = "Kan bestand niet lezen: $path";
        return;
    }
    foreach (splitStatements($sql) as $stmt) {
        if ($shouldSkip($stmt)) continue;
        execTolerant($pdo, $stmt, $errors, basename($path));
    }
}
