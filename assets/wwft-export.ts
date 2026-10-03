import { PDFDocument, rgb, StandardFonts, PDFPage } from 'pdf-lib';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType } from 'docx';
import { formatDateNL, formatDateTimeNL } from './utils.js';
import { WWFT_STATUS_LABELS, WWFT_RISK_LABELS, WWFT_UBO_STATUS_LABELS } from './wwft.js';
import type { WwftDossierDetail, WwftStep } from './wwft.js';

export interface WwftExportData {
  dossier: WwftDossierDetail;
  steps: WwftStep[];
  uboStructure?: {
    nodes: Array<{ id: string; type: string; name: string; isUbo?: boolean; ownershipPct?: number; controlPct?: number; controlType?: string; nationality?: string | null }>;
    edges: Array<{ from: string; to: string; ownershipPct: number; controlPct: number; controlType: string }>;
    determinationStatus?: string;
  } | null;
  screeningFindings?: Array<{ type: string; details: string; status?: string; regulatorySource?: string }> | null;
  cddFailures?: Array<{ type: string; details?: string; status?: string; investigationSteps?: Array<{ description: string; performedAt?: string; performedBy?: number }> }> | null;
  mandatoryMeasures?: Array<{ measureId: string; label: string; status: string; blocksCompletion: boolean }> | null;
}

/**
 * Genereert een PDF van het WWFT/AMLR-dossier.
 */
export async function generatePdf(data: WwftExportData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pageSize: [number, number] = [595.28, 841.89]; // A4
  const margin = 40;

  const { dossier, steps, uboStructure, screeningFindings, cddFailures, mandatoryMeasures } = data;

  let currentPage: PDFPage = pdfDoc.addPage(pageSize);
  let y = pageSize[1] - margin;

  const addPage = (): PDFPage => {
    currentPage = pdfDoc.addPage(pageSize);
    y = pageSize[1] - margin;
    return currentPage;
  };

  const writeText = (text: string, fontSize = 10, fontToUse = font, color = rgb(0, 0, 0), x = margin): void => {
    if (y < margin + 20) addPage();
    currentPage.drawText(text, { x, y, size: fontSize, font: fontToUse, color });
    y -= fontSize + 4;
  };

  const writeHeading = (text: string, level = 1): void => {
    const sizes: Record<number, number> = { 1: 16, 2: 14, 3: 12 };
    writeText(text, sizes[level] ?? 12, boldFont);
    y -= 4;
  };

  const writeKeyValue = (key: string, value: string): void => {
    writeText(`${key}: ${value}`, 10, boldFont);
  };

  // --- Kop ---
  writeHeading('WWFT/AMLR Cliëntenonderzoek', 1);
  writeText(`Dossier: ${dossier.client_name} (${dossier.client_number ?? '-'})`, 12);
  writeText(`Status: ${WWFT_STATUS_LABELS[dossier.dossier_status]?.label ?? dossier.dossier_status}`, 10);
  writeText(`Risicoklasse: ${WWFT_RISK_LABELS[dossier.risk_class]?.label ?? dossier.risk_class}`, 10);
  writeText(`Aangemaakt: ${formatDateTimeNL(dossier.created_at)}`, 10);
  writeText(`Laatst bijgewerkt: ${formatDateTimeNL(dossier.updated_at)}`, 10);
  y -= 10;

  // --- Algemeen ---
  writeHeading('Algemene gegevens', 2);
  writeKeyValue('KvK-nummer', dossier.kvk_number ?? 'niet ingevuld');
  writeKeyValue('Rechtsvorm', dossier.legal_form ?? 'niet ingevuld');
  writeKeyValue('Doel en aard', dossier.purpose ?? 'niet ingevuld');
  y -= 6;

  // --- Stappen ---
  writeHeading('Stappen', 2);
  for (const step of steps) {
    const statusLabel = step.status === 'gereed' ? 'Gereed' : step.status === 'in_progress' ? 'In onderzoek' : 'Open';
    writeText(`Stap ${step.step_number} - ${statusLabel}`, 10, boldFont);
    if (step.reference_folder) writeText(`  Map: ${step.reference_folder}`, 9);
    if (step.reference_detail) writeText(`  Bronverwijzing: ${step.reference_detail}`, 9);
    if (step.notes) writeText(`  Opmerkingen: ${step.notes}`, 9);
  }
  y -= 6;

  // --- Risicofactoren ---
  writeHeading('Risicobeoordeling', 2);
  const riskFactors = (dossier.risk_factors as string[]) ?? [];
  if (riskFactors.length > 0) {
    for (const f of riskFactors) writeText(`- ${f}`, 9);
  } else {
    writeText('Geen risicofactoren aangevinkt', 9);
  }
  if (dossier.risk_override && dossier.risk_reason) {
    writeText(`Afwijking: ${dossier.risk_reason}`, 9, boldFont);
  }
  y -= 6;

  // --- UBO ---
  if (uboStructure) {
    writeHeading('UBO-structuur', 2);
    const status = WWFT_UBO_STATUS_LABELS[uboStructure.determinationStatus ?? 'NOT_INVESTIGATED'] ?? uboStructure.determinationStatus ?? 'Onbekend';
    writeText(`Determinatie: ${status}`, 10);
    for (const n of uboStructure.nodes) {
      const parts = [`${n.name} (${n.type})`];
      if (n.isUbo) parts.push('UBO');
      if (n.ownershipPct) parts.push(`Eigendom ${n.ownershipPct}%`);
      if (n.controlPct) parts.push(`Controle ${n.controlPct}%`);
      writeText(`- ${parts.join(' - ')}`, 9);
    }
    for (const e of uboStructure.edges) {
      const from = uboStructure.nodes.find(n => n.id === e.from)?.name ?? e.from;
      const to = uboStructure.nodes.find(n => n.id === e.to)?.name ?? e.to;
      writeText(`  ${from} -> ${to} (Eigendom ${e.ownershipPct}%, Controle ${e.controlPct}%)`, 9);
    }
    y -= 6;
  }

  // --- Screening ---
  if (screeningFindings && screeningFindings.length > 0) {
    writeHeading('Screening-bevindingen', 2);
    for (const f of screeningFindings) {
      writeText(`- ${f.type}: ${f.details} [${f.status ?? '-'}] (${f.regulatorySource ?? '-'})`, 9);
    }
    y -= 6;
  }

  // --- CDD-failures ---
  if (cddFailures && cddFailures.length > 0) {
    writeHeading('CDD-failures', 2);
    for (const f of cddFailures) {
      writeText(`- ${f.type}: ${f.details ?? ''} [${f.status ?? 'OPEN'}]`, 9);
      for (const s of f.investigationSteps ?? []) writeText(`  - ${s.description} (${s.performedAt?.slice(0, 10) ?? '?'})`, 8);
    }
    y -= 6;
  }

  // --- Verplichte maatregelen ---
  if (mandatoryMeasures && mandatoryMeasures.length > 0) {
    writeHeading('Verplichte maatregelen', 2);
    for (const m of mandatoryMeasures) {
      const flags: string[] = [];
      if (m.blocksCompletion) flags.push('blokkeert goedkeuring');
      writeText(`- ${m.label} [${m.status}] ${flags.join(', ')}`, 9);
    }
    y -= 6;
  }

  // --- Conclusie & besluit ---
  writeHeading('Conclusie & Besluit', 2);
  if (dossier.conclusion) writeText(`Conclusie: ${dossier.conclusion}`, 9);
  if (dossier.decision) writeText(`Beslissing: ${dossier.decision}`, 9);
  if (dossier.next_review_date) writeText(`Volgende review: ${formatDateNL(dossier.next_review_date)}`, 9);

  return pdfDoc.save();
}

/**
 * Genereert een Word-document (.docx) van het WWFT/AMLR-dossier.
 */
export async function generateDocx(data: WwftExportData): Promise<Blob> {
  const { dossier, steps, uboStructure, screeningFindings, cddFailures, mandatoryMeasures } = data;
  const rows: Array<Paragraph | Table> = [];

  const addHeading = (text: string, level: 1 | 2 | 3 = 2): void => {
    rows.push(new Paragraph({
      text,
      heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
      spacing: { after: 120, before: 240 },
    }));
  };

  const addKeyValue = (key: string, value: string): void => {
    rows.push(new Paragraph({
      children: [
        new TextRun({ text: `${key}: `, bold: true, size: 22 }),
        new TextRun({ text: value, size: 22 }),
      ],
      spacing: { after: 80 },
    }));
  };

  rows.push(new Paragraph({
    text: 'WWFT/AMLR Cliëntenonderzoek',
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    spacing: { after: 240 },
  }));

  rows.push(new Paragraph({
    children: [new TextRun({ text: `Dossier: ${dossier.client_name} (${dossier.client_number ?? '-'})`, size: 22 })],
    spacing: { after: 80 },
  }));
  addKeyValue('Status', WWFT_STATUS_LABELS[dossier.dossier_status]?.label ?? dossier.dossier_status);
  addKeyValue('Risicoklasse', WWFT_RISK_LABELS[dossier.risk_class]?.label ?? dossier.risk_class);
  addKeyValue('Aangemaakt', formatDateTimeNL(dossier.created_at));
  addKeyValue('Laatst bijgewerkt', formatDateTimeNL(dossier.updated_at));

  addHeading('Algemene gegevens');
  addKeyValue('KvK-nummer', dossier.kvk_number ?? 'niet ingevuld');
  addKeyValue('Rechtsvorm', dossier.legal_form ?? 'niet ingevuld');
  addKeyValue('Doel en aard', dossier.purpose ?? 'niet ingevuld');

  addHeading('Stappen');
  rows.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: ['Stap', 'Status', 'Map', 'Bronverwijzing', 'Opmerkingen'].map(
          h => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20 })] })] }),
        ),
      }),
      ...steps.map(step => new TableRow({
        children: [
          new TableCell({ children: [new Paragraph(`Stap ${step.step_number}`)] }),
          new TableCell({ children: [new Paragraph(step.status)] }),
          new TableCell({ children: [new Paragraph(step.reference_folder ?? '')] }),
          new TableCell({ children: [new Paragraph(step.reference_detail ?? '')] }),
          new TableCell({ children: [new Paragraph(step.notes ?? '')] }),
        ],
      })),
    ],
  }));

  addHeading('Risicobeoordeling');
  const riskFactors = (dossier.risk_factors as string[]) ?? [];
  for (const f of riskFactors) {
    rows.push(new Paragraph({ text: `- ${f}`, spacing: { after: 60 } }));
  }
  if (riskFactors.length === 0) {
    rows.push(new Paragraph({ text: 'Geen risicofactoren aangevinkt', spacing: { after: 60 } }));
  }
  if (dossier.risk_override && dossier.risk_reason) {
    rows.push(new Paragraph({
      children: [new TextRun({ text: `Afwijking: ${dossier.risk_reason}`, bold: true, size: 22 })],
      spacing: { after: 120 },
    }));
  }

  if (uboStructure) {
    addHeading('UBO-structuur');
    const status = WWFT_UBO_STATUS_LABELS[uboStructure.determinationStatus ?? 'NOT_INVESTIGATED'] ?? 'Onbekend';
    rows.push(new Paragraph({ text: `Determinatie: ${status}`, spacing: { after: 120 } }));
    for (const n of uboStructure.nodes) {
      const parts = [`${n.name} (${n.type})`];
      if (n.isUbo) parts.push('UBO');
      if (n.ownershipPct) parts.push(`Eigendom ${n.ownershipPct}%`);
      if (n.controlPct) parts.push(`Controle ${n.controlPct}%`);
      rows.push(new Paragraph({ text: `- ${parts.join(' - ')}`, spacing: { after: 60 } }));
    }
    for (const e of uboStructure.edges) {
      const from = uboStructure.nodes.find(n => n.id === e.from)?.name ?? e.from;
      const to = uboStructure.nodes.find(n => n.id === e.to)?.name ?? e.to;
      rows.push(new Paragraph({ text: `  ${from} -> ${to} (Eigendom ${e.ownershipPct}%, Controle ${e.controlPct}%)`, spacing: { after: 60 } }));
    }
  }

  for (const f of screeningFindings ?? []) {
    rows.push(new Paragraph({ text: `- ${f.type}: ${f.details} [${f.status ?? '-'}] (${f.regulatorySource ?? '-'})`, spacing: { after: 80 } }));
  }

  for (const f of cddFailures ?? []) {
    rows.push(new Paragraph({ text: `- ${f.type}: ${f.details ?? ''} [${f.status ?? 'OPEN'}]`, spacing: { after: 80 } }));
    for (const s of f.investigationSteps ?? []) {
      rows.push(new Paragraph({ text: `  - ${s.description} (${s.performedAt?.slice(0, 10) ?? '?'})`, spacing: { after: 60 } }));
    }
  }

  for (const m of mandatoryMeasures ?? []) {
    const flags: string[] = [];
    if (m.blocksCompletion) flags.push('blokkeert goedkeuring');
    rows.push(new Paragraph({ text: `- ${m.label} [${m.status}] ${flags.join(', ')}`, spacing: { after: 80 } }));
  }

  addHeading('Conclusie & Besluit');
  if (dossier.conclusion) rows.push(new Paragraph({ text: `Conclusie: ${dossier.conclusion}`, spacing: { after: 120 } }));
  if (dossier.decision) rows.push(new Paragraph({ text: `Beslissing: ${dossier.decision}`, spacing: { after: 120 } }));
  if (dossier.next_review_date) rows.push(new Paragraph({ text: `Volgende review: ${formatDateNL(dossier.next_review_date)}`, spacing: { after: 120 } }));

  const doc = new Document({ sections: [{ properties: {}, children: rows }] });
  return Packer.toBlob(doc);
}

/**
 * Genereert een bestandsnaam op basis van het dossier.
 */
export function generateFilename(dossier: { client_name: string; client_number?: string | null }, ext: 'pdf' | 'docx'): string {
  const safeName = dossier.client_name.replace(/[^a-zA-Z0-9-_]/g, '_');
  const number = dossier.client_number ? `_${dossier.client_number}` : '';
  const date = new Date().toISOString().slice(0, 10);
  return `WWFT_${safeName}${number}_${date}.${ext}`;
}
