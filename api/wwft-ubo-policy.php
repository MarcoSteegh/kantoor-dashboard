<?php
declare(strict_types=1);

function wwftEffectiveDossierLegalForm(PDO $pdo, int $dossierId, ?string $override = null): string
{
    $override = trim((string)$override);
    if ($override !== '') return mb_strtolower($override);

    $stmt = $pdo->prepare(
        "SELECT COALESCE(NULLIF(TRIM(d.legal_form), ''), NULLIF(TRIM(c.legal_form), ''), '') " .
        'FROM wwft_dossiers d JOIN clients c ON c.id = d.client_id WHERE d.id = ?'
    );
    $stmt->execute([$dossierId]);
    return mb_strtolower(trim((string)$stmt->fetchColumn()));
}

function wwftDossierIsSoleProprietorship(PDO $pdo, int $dossierId, ?string $override = null): bool
{
    return wwftEffectiveDossierLegalForm($pdo, $dossierId, $override) === 'eenmanszaak';
}

function wwftDossierHasUboClaims(PDO $pdo, int $dossierId): bool
{
    $stmt = $pdo->prepare(
        'SELECT nodes_json, edges_json, ubo_identified, gaps_json, determination_status ' .
        'FROM wwft_ubo_structure WHERE dossier_id = ?'
    );
    $stmt->execute([$dossierId]);
    $row = $stmt->fetch();
    if (!$row) return false;

    $nodes = json_decode((string)($row['nodes_json'] ?? '[]'), true);
    $edges = json_decode((string)($row['edges_json'] ?? '[]'), true);
    $gaps = json_decode((string)($row['gaps_json'] ?? '[]'), true);
    $nodes = is_array($nodes) ? $nodes : [];
    $edges = is_array($edges) ? $edges : [];
    $gaps = is_array($gaps) ? $gaps : [];

    if ((bool)($row['ubo_identified'] ?? false)
        || count($nodes) > 1
        || count($edges) > 0
        || count($gaps) > 0
        || ($row['determination_status'] ?? 'NOT_INVESTIGATED') !== 'NOT_INVESTIGATED'
    ) {
        return true;
    }

    foreach ($nodes as $node) {
        if (is_array($node) && (($node['type'] ?? '') === 'PERSON' || !empty($node['isUbo']))) {
            return true;
        }
    }
    return false;
}

function wwftClientHasUboClaims(PDO $pdo, int $clientId): bool
{
    $stmt = $pdo->prepare('SELECT id FROM wwft_dossiers WHERE client_id = ?');
    $stmt->execute([$clientId]);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $dossierId) {
        if (wwftDossierHasUboClaims($pdo, (int)$dossierId)) return true;
    }
    return false;
}
