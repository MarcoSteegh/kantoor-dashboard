<?php
declare(strict_types=1);
require __DIR__ . '/../vendor/autoload.php';

$docx = tempnam(sys_get_temp_dir(), 'tpl_debug_') . '.docx';
$phpWord = new \PhpOffice\PhpWord\PhpWord();
$section = $phpWord->addSection();
$section->addText('Aan: {klantnaam}');
$section->addText('Betreft: concept VPB over {jaar}');
(new \PhpOffice\PhpWord\Writer\Word2007($phpWord))->save($docx);
echo "docx: $docx\n";

$p = \PhpOffice\PhpWord\IOFactory::load($docx);
$text = '';
foreach ($p->getSections() as $sec) {
    foreach ($sec->getElements() as $el) {
        echo get_class($el), ': ', var_export(method_exists($el, 'getText') ? $el->getText() : null, true), "\n";
        if (method_exists($el, 'getText') && is_string($el->getText())) $text .= $el->getText() . ' ';
        if (method_exists($el, 'getElements')) {
            foreach ($el->getElements() as $child) {
                echo '  ', get_class($child), ': ', var_export(method_exists($child, 'getText') ? $child->getText() : null, true), "\n";
                if (method_exists($child, 'getText') && is_string($child->getText())) $text .= $child->getText() . ' ';
            }
        }
    }
}
preg_match_all('/\{(\w+)\}/', $text, $m);
echo "text: $text\n";
echo 'vars: ', json_encode(array_values(array_unique($m[1]))), "\n";
