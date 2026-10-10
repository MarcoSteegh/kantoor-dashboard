<?php
declare(strict_types=1);

/**
 * scripts/api-integration-sections-documents.php
 *
 * Documenten: de modellenbank (upload, vervangen, bewerken, verwijderen).
 *
 * Onderdeel van de HTTP-integratietests; uitgevoerd via
 * scripts/api-integration.php.
 */

use PhpOffice\PhpWord\IOFactory as WordIOFactory;

/**
 * Modellenbank
 */
function section_modellenbank(TestContext $ctx): void
{
    extract($ctx->bind());

    // ---------- Modellenbank ----------
    $t->section('Modellenbank');

    $tplName = 'E2E Concept ' . $stamp;
    $docName = 'E2E Handboek ' . $stamp;

    // Testbestanden maken: een echte docx met variabelen en een minimale PDF.
    $docxPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.docx';
    $phpWord = new \PhpOffice\PhpWord\PhpWord();
    $section = $phpWord->addSection();
    $section->addText('Aan: {klantnaam}');
    $section->addText('Betreft: concept VPB over {jaar}');
    $writer = WordIOFactory::createWriter($phpWord, 'Word2007');
    $writer->save($docxPath);

    $pdfPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.pdf';
    file_put_contents($pdfPath, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
        . "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
        . "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]>>endobj\n"
        . "trailer<</Root 1 0 R/Size 4>>\n%%EOF\n");

    $fakePdfPath = tempnam(sys_get_temp_dir(), 'tpl_test_') . '.pdf';
    file_put_contents($fakePdfPath, 'Dit is geen PDF, maar gewone tekst.');

    $r = $admin->request('GET', '/api/templates.php');
    $t->ok('lijst ophalen', ($r['json']['ok'] ?? null) === true);
    $t->ok('lijst heeft templates-array', is_array($r['json']['data']['templates'] ?? null));
    $t->ok('lijst heeft categories-array', is_array($r['json']['data']['categories'] ?? null));

    $r = $admin->upload('/api/templates.php', [
        'name' => $tplName,
        'category' => 'fiscaal',
        'type' => 'template',
        'template_file' => new CURLFile($docxPath, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'concept.docx'),
    ]);
    $t->ok('sjabloon uploaden', ($r['json']['ok'] ?? null) === true);
    $t->eq('sjabloon type=template', $r['json']['data']['type'] ?? null, 'template');
    $t->eq('sjabloon file_type=docx', $r['json']['data']['file_type'] ?? null, 'docx');
    $t->eq('sjabloon replaced=false', $r['json']['data']['replaced'] ?? null, false);
    $t->ok('sjabloon variabelen gedetecteerd', count($r['json']['data']['variables'] ?? []) >= 2);
    $tplId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('sjabloon heeft id', $tplId > 0);

    $r = $admin->upload('/api/templates.php', [
        'name' => $docName,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'handboek.pdf'),
    ]);
    $t->ok('vast document uploaden', ($r['json']['ok'] ?? null) === true);
    $t->eq('document type=document', $r['json']['data']['type'] ?? null, 'document');
    $t->eq('document file_type=pdf', $r['json']['data']['file_type'] ?? null, 'pdf');
    $t->eq('document variabelen leeg', $r['json']['data']['variables'] ?? ['x'], []);
    $docId = (int)($r['json']['data']['id'] ?? 0);
    $t->ok('document heeft id', $docId > 0);

    $r = $admin->upload('/api/templates.php', [
        'name' => 'E2E Geen Pdf ' . $stamp,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($fakePdfPath, 'application/octet-stream', 'nep.pdf'),
    ]);
    $t->ok('nep-PDF afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->upload('/api/templates.php', [
        'name' => 'E2E Pdf Als Sjabloon ' . $stamp,
        'category' => 'overig',
        'type' => 'template',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'sjabloon.pdf'),
    ]);
    $t->ok('PDF als sjabloon afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('GET', '/api/templates.php?type=document');
    $t->ok('filter type=document ok', ($r['json']['ok'] ?? null) === true);
    $docRows = array_filter($r['json']['data']['templates'] ?? [], static fn(array $row): bool => ($row['id'] ?? 0) === $docId);
    $docRow = array_values($docRows)[0] ?? null;
    $t->ok('document in lijst met type en pin', is_array($docRow)
        && ($docRow['type'] ?? null) === 'document'
        && is_bool($docRow['is_pinned'] ?? null)
        && is_string($docRow['updated_at'] ?? null) && ($docRow['updated_at'] ?? '') !== '');

    $r = $admin->request('GET', '/api/templates.php?type=document');
    $foundTplInDocumentFilter = false;
    foreach ($r['json']['data']['templates'] ?? [] as $row) {
        if ((int)($row['id'] ?? 0) === $tplId) $foundTplInDocumentFilter = true;
    }
    $t->ok('sjabloon niet in document-filter', $foundTplInDocumentFilter === false);

    $r = $admin->request('GET', '/api/templates.php?search=' . urlencode($tplName));
    $t->ok('zoeken op naam vindt sjabloon', ($r['json']['data']['templates'][0]['id'] ?? null) === $tplId);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'pin', 'template_id' => $docId, 'pinned' => true]);
    $t->ok('pin document', ($r['json']['ok'] ?? null) === true);
    $t->eq('pin resultaat is_pinned', $r['json']['data']['is_pinned'] ?? null, true);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'pin', 'template_id' => $docId, 'pinned' => false]);
    $t->ok('unpin document', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('POST', '/api/templates.php', ['action' => 'download', 'template_id' => $tplId]);
    $t->status($r, 'download docx -> 200', 200);
    $t->ok('download docx mime', str_contains($r['content_type'], 'openxmlformats'));

    $r = $admin->request('GET', '/api/templates.php?id=' . $docId . '&action=view');
    $t->status($r, 'view pdf inline -> 200', 200);
    $t->ok('view pdf mime', str_contains($r['content_type'], 'application/pdf'));

    $r = $admin->request('GET', '/api/templates.php?id=' . $tplId . '&action=view');
    $t->status($r, 'view docx inline -> 400', 400);

    $r = $admin->request('GET', '/api/templates.php?id=' . $docId . '&action=download');
    $t->status($r, 'download pdf via GET -> 200', 200);

    // Vervangen: zelfde naam overschrijft het bestaande item.
    $r = $admin->upload('/api/templates.php', [
        'name' => $docName,
        'category' => 'overig',
        'type' => 'document',
        'template_file' => new CURLFile($pdfPath, 'application/pdf', 'handboek-v2.pdf'),
    ]);
    $t->ok('vervangen bij zelfde naam', ($r['json']['ok'] ?? null) === true);
    $t->eq('vervangen geeft zelfde id', $r['json']['data']['id'] ?? null, $docId);
    $t->eq('vervangen replaced=true', $r['json']['data']['replaced'] ?? null, true);

    // Bewerken via PUT: naam + categorie wijzigen zonder opnieuw te uploaden.
    $newDocName = $docName . ' Gewijzigd ' . $stamp;
    $r = $admin->request('PUT', '/api/templates.php?id=' . $docId, ['name' => $newDocName, 'category' => 'accountancy']);
    $t->ok('bewerken naam/categorie', ($r['json']['ok'] ?? null) === true);
    $t->eq('bewerken id', $r['json']['data']['id'] ?? null, $docId);
    $t->eq('bewerken naam', $r['json']['data']['name'] ?? null, $newDocName);
    $t->eq('bewerken categorie', $r['json']['data']['category'] ?? null, 'accountancy');

    $r = $admin->request('GET', '/api/templates.php?search=' . urlencode($newDocName));
    $t->ok('zoeken op nieuwe naam vindt document', ($r['json']['data']['templates'][0]['id'] ?? null) === $docId);

    $r = $admin->request('PUT', '/api/templates.php?id=' . $tplId, ['name' => $newDocName, 'category' => 'fiscaal']);
    $t->ok('bewerken met bestaande naam afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('PUT', '/api/templates.php?id=' . $tplId, ['name' => '', 'category' => 'fiscaal']);
    $t->ok('bewerken zonder naam afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('PUT', '/api/templates.php?id=999999999', ['name' => 'Onbekend', 'category' => 'overig']);
    $t->ok('bewerken onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    $r = $admin->request('DELETE', '/api/templates.php?id=' . $tplId);
    $t->ok('sjabloon verwijderen', ($r['json']['ok'] ?? null) === true);
    $r = $admin->request('DELETE', '/api/templates.php?id=' . $docId);
    $t->ok('document verwijderen', ($r['json']['ok'] ?? null) === true);

    $r = $admin->request('DELETE', '/api/templates.php?id=999999999');
    $t->ok('verwijderen onbekend id afgewezen', ($r['json']['ok'] ?? null) === false);

    foreach ([$docxPath, $pdfPath, $fakePdfPath] as $tmp) {
        @unlink($tmp);
    }


    $ctx->absorb(get_defined_vars());
}
