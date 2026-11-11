<?php
$code = file_get_contents(__DIR__ . '/check_full_sync_final.php');
echo "Code length: " . strlen($code) . "\n";
eval('?>' . $code);
echo "Eval done\n";
