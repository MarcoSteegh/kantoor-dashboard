<?php
$r = 'created';
echo match($r) { 'created' => 'yes', default => 'no' } . PHP_EOL;
echo "match works\n";
