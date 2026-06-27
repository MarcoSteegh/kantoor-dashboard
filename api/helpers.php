<?php
declare(strict_types=1);

function readJsonFile(string $path): array {
    if (!file_exists($path)) {
        return [];
    }
    $data = json_decode(file_get_contents($path), true);
    return is_array($data) ? $data : [];
}

function writeJsonFile(string $path, array $data): bool {
    $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        return false;
    }
    $tmp = $path . '.tmp.' . getmypid();
    if (file_put_contents($tmp, $json, LOCK_EX) === false) {
        return false;
    }
    return rename($tmp, $path);
}

/**
 * Lees een JSON-bestand onder shared lock — blokkeert schrijvers.
 */
function lockedReadJson(string $path): array {
    if (!file_exists($path)) return [];
    $fp = @fopen($path, 'r');
    if (!$fp) return [];
    flock($fp, LOCK_SH);
    $data = json_decode(stream_get_contents($fp), true);
    flock($fp, LOCK_UN);
    fclose($fp);
    return is_array($data) ? $data : [];
}

/**
 * Read-modify-write onder exclusive lock.
 * De callback krijgt de huidige data en moet data teruggeven (array = terugschrijven).
 * Blokkeert alle andere lezers/schrijvers tot de callback klaar is.
 */
function lockedModifyJson(string $path, callable $callback): mixed {
    if (!file_exists($path)) {
        file_put_contents($path, '[]');
    }
    $fp = @fopen($path, 'c+');
    if (!$fp) return false;
    flock($fp, LOCK_EX);
    $data = json_decode(stream_get_contents($fp), true) ?: [];
    $result = $callback($data);
    if (is_array($result)) {
        $json = json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        if ($json === false) {
            flock($fp, LOCK_UN);
            fclose($fp);
            return false;
        }
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, $json);
        fflush($fp);
    }
    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}
