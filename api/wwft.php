<?php
declare(strict_types=1);
require_once __DIR__ . '/apiRequest.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/validate.php';
require_once __DIR__ . '/wwft-ubo-policy.php';
require_once __DIR__ . '/log.php';
require_once __DIR__ . '/Simplicate.php';
require_once __DIR__ . '/sync-functions.php';
require_once __DIR__ . '/wwft-constants.php';
require_once __DIR__ . '/wwft-persistence.php';
require_once __DIR__ . '/wwft-services.php';
require_once __DIR__ . '/wwft-routes.php';

/*
 * Alle modules hierboven laden constanten en functies vóór
 * handleApiRequest(): dat beëindigt het request met exit, en constanten
 * worden — anders dan functies — niet door PHP gehoist. Daarom staan
 * alle require_once-aanroepen vóór de dispatch hieronder.
 */
handleApiRequest('wwftHandleRequest');
