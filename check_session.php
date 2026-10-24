<?php
// Eindquick-check voor sessie-probleem bij inloggen
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

session_start();
$_SESSION['test'] = 'ok-' . time();
echo "Session-ID: " . session_id() . "\n";
echo "Session-dir-writable: " . (is_writable(ini_get('session.save_path') ?: sys_get_temp_dir()) ? 'JA' : 'NEE') . "\n";
echo "Cookie-params: " . (ini_get('session.cookie_path') || '/') . "\n";
echo "DB-verbinding: ";
require_once __DIR__ . '/api/db.php';
echo "OK\n";
echo "Resultaat: als DB=OK en Session-ID bestaat -> probleem zit in login-flow/auth, niet sessie-config.\n";
