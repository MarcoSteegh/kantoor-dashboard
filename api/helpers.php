<?php
declare(strict_types=1);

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

function lockedReadJson(string $path): array {
    if (!file_exists($path)) return [];
    $fp = fopen($path, 'r');
    if (!$fp) return [];
    flock($fp, LOCK_SH);
    $content = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    if ($content === false) return [];
    try {
        $data = json_decode($content, true, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        error_log('lockedReadJson: ongeldige JSON in ' . $path . ': ' . $e->getMessage());
        return [];
    }
    return is_array($data) ? $data : [];
}

function lockedModifyJson(string $path, callable $callback): mixed {
    $fp = @fopen($path, 'c+');
    if (!$fp) return false;
    flock($fp, LOCK_EX);
    $content = stream_get_contents($fp);
    if ($content === false || trim($content) === '') $content = '[]';
    try {
        $data = json_decode($content, true, 512, JSON_THROW_ON_ERROR) ?: [];
    } catch (JsonException $e) {
        error_log('lockedModifyJson: ongeldige JSON in ' . $path . ': ' . $e->getMessage());
        flock($fp, LOCK_UN);
        fclose($fp);
        return false;
    }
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
