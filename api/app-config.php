<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/version.php';

handleApiRequest(function($method) {
    if ($method !== 'GET') return error('Methode niet toegestaan.');

    $planningTypeLabels = [];
    foreach (VALID_PLANNING_TYPES as $key) {
        $info = PLANNING_TYPE_LABELS[$key];
        $planningTypeLabels[] = ['key' => $key, 'code' => $info['code'], 'label' => $info['label']];
    }
    $planningStatusLabels = [];
    foreach (VALID_PLANNING_STATUSES as $key) {
        $info = PLANNING_STATUS_LABELS[$key];
        $planningStatusLabels[] = ['key' => $key, 'label' => $info['label'], 'class' => $info['class']];
    }

    return ok([
        'version' => APP_VERSION,
        'statuses' => VALID_STATUSES,
        'priorities' => VALID_PRIORITIES,
        'dossierTypes' => VALID_DOSSIER_TYPES,
        'planningTypes' => VALID_PLANNING_TYPES,
        'planningStatuses' => VALID_PLANNING_STATUSES,
        'planningTypeLabels' => $planningTypeLabels,
        'planningStatusLabels' => $planningStatusLabels,
        'credentialRotationMonths' => CREDENTIAL_ROTATION_MONTHS,
    ]);
});
