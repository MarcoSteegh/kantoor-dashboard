<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/validate.php';

handleApiRequest(function($method) {
    if ($method !== 'GET') {
        return ['ok' => false, 'error' => 'Methode niet toegestaan.'];
    }

    $planningTypeLabels = [];
    foreach (VALID_PLANNING_TYPES as $key) {
        $info = PLANNING_TYPE_LABELS[$key] ?? ['code' => strtoupper($key), 'label' => $key];
        $planningTypeLabels[] = ['key' => $key, 'code' => $info['code'], 'label' => $info['label']];
    }
    $planningStatusLabels = [];
    foreach (VALID_PLANNING_STATUSES as $key) {
        $info = PLANNING_STATUS_LABELS[$key] ?? ['label' => $key, 'class' => ''];
        $planningStatusLabels[] = ['key' => $key, 'label' => $info['label'], 'class' => $info['class']];
    }

    return [
        'ok' => true,
        'data' => [
            'statuses' => VALID_STATUSES,
            'priorities' => VALID_PRIORITIES,
            'dossierTypes' => VALID_DOSSIER_TYPES,
            'planningTypes' => VALID_PLANNING_TYPES,
            'planningStatuses' => VALID_PLANNING_STATUSES,
            'planningTypeLabels' => $planningTypeLabels,
            'planningStatusLabels' => $planningStatusLabels,
        ],
    ];
});
