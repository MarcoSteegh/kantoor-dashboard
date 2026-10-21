import { PDFDocument, rgb, StandardFonts, PDFPage } from 'pdf-lib';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType } from 'docx';
import { formatDateNL, formatDateTimeNL } from './utils.js';
import { WWFT_STATUS_LABELS, wwftRiskBadge, wwftAuditActorName, WWFT_UBO_STATUS_LABELS, WWFT_IDENTITY_ROLE_LABELS, WWFT_IDENTITY_DOCUMENT_TYPE_LABELS, WWFT_IDENTITY_GENDER_LABELS } from './wwft.js';
import type { WwftAuditTrailEntry, WwftDossierDetail, WwftIdentityVerification, WwftStep, WwftUboRegisterCheck } from './wwft.js';
import type { WwftOsrHit, WwftOsrResearch } from './wwft-osr.js';
import {
  OSR_CATEGORY_LABELS,
  OSR_IDENTITY_MATCH_LABELS,
  OSR_OUTCOME_LABELS,
  OSR_RELEVANCE_LABELS,
  OSR_SEARCH_OUTCOME_LABELS,
  OSR_SOURCE_RELIABILITY_LABELS,
  OSR_SOURCE_TYPE_LABELS,
  OSR_STATUS_LABELS,
  OSR_SUBJECT_LABELS,
} from './wwft-osr.js';

/**
 * Eén regel per geregistreerde zoekopdracht: wie zocht wanneer naar wie met
 * welke uitkomst. Oudere regels zonder uitkomst tonen een terugvaltekst.
 */
export function osrSearchLogLine(logRow: { at: string; byName: string | null; entry: { subjectLabel: string; subjectType: string; category: string; query: string; outcome?: string; engine?: string } }): string {
  const outcome = logRow.entry.outcome;
  const label = outcome === 'NO_HIT' || outcome === 'HIT_PENDING'
    ? OSR_SEARCH_OUTCOME_LABELS[outcome]
    : 'uitkomst niet vastgelegd';
  // OpenSanctions-registraties zijn subject-breed (geen categorie).
  const scope = logRow.entry.engine === 'opensanctions'
    ? 'OpenSanctions'
    : (OSR_CATEGORY_LABELS[logRow.entry.category as keyof typeof OSR_CATEGORY_LABELS] ?? logRow.entry.category);
  return `- ${logRow.entry.subjectLabel} (${scope}): ${label}, ${formatDateTimeNL(logRow.at)} door ${logRow.byName ?? 'onbekende medewerker'}`;
}

/**
 * Splits de stappen in de stappen die voor dit dossier van toepassing zijn en
 * de structuurstappen die het systeem op basis van de cliëntgegevens heeft
 * uitgesloten (natuurlijke persoon of eenmanszaak). Zonder servergegevens
 * (`workflow.applicable_steps`) worden alle acht stappen getoond.
 */
function applicableStepSplit(
  steps: WwftStep[],
  dossier: WwftDossierDetail,
): { visible: WwftStep[]; excluded: WwftStep[] } {
  const applicable = dossier.workflow?.applicable_steps;
  if (!applicable || applicable.length === 0) return { visible: steps, excluded: [] };
  return {
    visible: steps.filter((s) => applicable.includes(s.step_number)),
    excluded: steps.filter((s) => !applicable.includes(s.step_number)),
  };
}

export interface WwftExportData {
  dossier: WwftDossierDetail;
  steps: WwftStep[];
  team?: { handlerName?: string; reviewerName?: string };
  uboStructure?: {
    nodes: Array<{
      id: string;
      type: string;
      name: string;
      isUbo?: boolean;
      ownershipPct?: number;
      controlPct?: number;
      controlType?: string;
      nationality?: string | null;
      fin?: string | null;
      dateOfBirth?: string | null;
      dataQuality?: string;
      legalBasis?: string | null;
      address?: object | null;
      identifiers?: Array<{ type: string; value: string; issuingAuthority?: string }>;
    }>;
    edges: Array<{
      from: string;
      to: string;
      ownershipPct: number;
      controlPct: number;
      controlType: string;
      evidence?: { note?: string } | null;
      legalBasis?: string | null;
    }>;
    determinationStatus?: string;
  } | null;
  screeningFindings?: Array<{
    type: string;
    details: string;
    status?: string;
    source?: string;
    screenedAt?: string;
    screenedBy?: number;
    referenceId?: string | null;
    reviewedAt?: string;
    reviewedBy?: number;
    resolution?: string;
    regulatorySource?: string;
    legalBasis?: string;
  }> | null;
  cddFailures?: Array<{
    failureId?: string;
    type: string;
    details?: string;
    detectedAt?: string;
    detectedBy?: number;
    status?: string;
    investigationSteps?: Array<{ description: string; performedAt?: string; performedBy?: number; result?: string }>;
    consequence?: string;
    resolvedAt?: string;
    resolvedBy?: number;
    resolution?: string;
  }> | null;
  mandatoryMeasures?: Array<{
    measureId: string;
    label: string;
    description?: string;
    legalBasis?: string;
    status: string;
    blocksCompletion: boolean;
    requiresSeniorApproval?: boolean;
    requiredActions?: string[];
    completedAt?: string | null;
    completedBy?: number | null;
    evidenceDocId?: number | null;
    seniorApproval?: { approvedBy: number; approvedAt: string; note: string } | null;
  }> | null;
  suspicions?: Array<{
    suspicionId?: string;
    type: string;
    trigger?: string | null;
    status?: string;
    strReportedAt?: string;
    strReference?: string;
    legalBasis?: string;
  }> | null;
  auditTrail?: WwftAuditTrailEntry[] | null;
  /** UBO-registercontrole (art. 4 lid 2, 10c Wwft); null als er geen is vastgelegd. */
  uboRegister?: WwftUboRegisterCheck | null;
  /** Open Source Research: status van het onderzoek; null als nooit gestart. */
  osrResearch?: WwftOsrResearch | null;
  /** Open Source Research-bevindingen; lege lijst betekent geen bevindingen. */
  osrHits?: WwftOsrHit[] | null;
  /**
   * Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
   * Eigen onderdeel naast de onderzoeksstappen; niet meer afgeleid uit de
   * data van stap 1.
   */
  identityVerifications?: WwftIdentityVerification[] | null;
}

function formatSnapshot(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2) ?? value;
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2) ?? String(value);
}

/**
 * Label bij de wijze van identificatie (fase 3.2, P2-2). Null bij een lege
 * wijze, zodat de exportregel wordt overgeslagen.
 */
function wwftIdentificationModeLabel(
  mode: 'in_person' | 'remote' | 'taken_over' | null | undefined,
): string | null {
  if (mode === 'in_person') return 'In persoon';
  if (mode === 'remote') return 'Op afstand';
  if (mode === 'taken_over') return 'Overgenomen van een derde';
  return null;
}

/**
 * Stapgegevens zonder de (verouderde) identiteitsvastlegging. Sinds migratie
 * 052 horen identiteit en verificatie in een eigen onderdeel; een oudere
 * stap-data.identityVerification mag niet opnieuw onder de stapgegevens
 * opduiken.
 */
function stepDataWithoutIdentity(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return value;
  }
  const copy = { ...(value as Record<string, unknown>) };
  delete copy.identityVerification;
  return copy;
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

  const { dossier, steps, team, uboStructure, uboRegister, screeningFindings, cddFailures, mandatoryMeasures, suspicions, auditTrail, osrResearch, osrHits } = data;

  let currentPage: PDFPage = pdfDoc.addPage(pageSize);
  let y = pageSize[1] - margin;

  const addPage = (): PDFPage => {
    currentPage = pdfDoc.addPage(pageSize);
    y = pageSize[1] - margin;
    return currentPage;
  };

  const writeText = (text: string, fontSize = 10, fontToUse = font, color = rgb(0, 0, 0), x = margin): void => {
    const maxCharacters = Math.max(24, Math.floor(980 / fontSize));
    const lines = text.split(/\r?\n/).flatMap((sourceLine) => {
      const wrapped: string[] = [];
      let remaining = sourceLine;
      while (remaining.length > maxCharacters) {
        let breakAt = remaining.lastIndexOf(' ', maxCharacters);
        if (breakAt < Math.floor(maxCharacters / 2)) breakAt = maxCharacters;
        wrapped.push(remaining.slice(0, breakAt));
        remaining = remaining.slice(breakAt).trimStart();
      }
      wrapped.push(remaining);
      return wrapped;
    });
    for (const line of lines) {
      if (y < margin + 20) addPage();
      currentPage.drawText(line, { x, y, size: fontSize, font: fontToUse, color });
      y -= fontSize + 4;
    }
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
  writeText(`Risicoklasse: ${wwftRiskBadge(dossier.risk_class).label}`, 10);
  writeText(`Regime: ${dossier.regime ?? 'WWFT'} (${dossier.applicable_ruleset_version ?? 'regels versie niet vastgelegd'})`, 10);
  if (team?.handlerName) writeText(`Behandelaar: ${team.handlerName} (#${dossier.handler_id ?? '-'})`, 10);
  if (team?.reviewerName) writeText(`Reviewer: ${team.reviewerName} (#${dossier.reviewer_id ?? '-'})`, 10);
  writeText(`Aangemaakt: ${formatDateTimeNL(dossier.created_at)}`, 10);
  writeText(`Laatst bijgewerkt: ${formatDateTimeNL(dossier.updated_at)}`, 10);
  y -= 10;

  // --- Algemeen ---
  writeHeading('Algemene gegevens', 2);
  writeKeyValue('KvK-nummer', dossier.kvk_number ?? 'niet ingevuld');
  writeKeyValue('Rechtsvorm', dossier.legal_form ?? 'niet ingevuld');
  // Wettelijke minimumgegevens (art. 33 lid 2 Wwft) onder de rechtsvorm, want die
  // maken de entiteit herkenbaar voor een toetsing.
  if (dossier.legal_form) {
    writeKeyValue('Statutaire naam', dossier.statutory_name ?? 'niet ingevuld');
    writeKeyValue('Handelsnaam', dossier.trade_name ?? 'niet ingevuld');
    writeKeyValue('Vestigingsadres', dossier.entity_address_line ?? 'niet ingevuld');
    writeKeyValue('Postcode', dossier.entity_postal_code ?? 'niet ingevuld');
    writeKeyValue('Plaats van vestiging', dossier.entity_city ?? 'niet ingevuld');
    writeKeyValue('Land van vestiging', dossier.entity_country ?? 'niet ingevuld');
    writeKeyValue('Land van statutaire zetel', dossier.seat_country ?? 'niet ingevuld');
    writeKeyValue('Bron van de gegevens', dossier.entity_data_source ?? 'niet vastgelegd');
  }
  writeKeyValue('Doel en aard', dossier.purpose ?? 'niet ingevuld');
  writeKeyValue('Einde zakelijke relatie', dossier.relationship_ended_at ?? 'niet vastgelegd');
  writeKeyValue('Weigering zakelijke relatie', dossier.relationship_refused_at ?? 'niet vastgelegd');
  writeKeyValue('Cliënt geïnformeerd op', dossier.client_informed_at ? formatDateNL(dossier.client_informed_at) : 'niet vastgelegd');
  writeKeyValue('Wijze van informeren', dossier.client_info_method ?? 'niet vastgelegd');
  y -= 6;

  // --- Stappen ---
  writeHeading('Stappen', 2);
  const { visible: visibleSteps, excluded: excludedSteps } = applicableStepSplit(steps, dossier);
  for (const step of visibleSteps) {
    const statusLabel = step.status === 'gereed' ? 'Gereed' : step.status === 'in_progress' ? 'In onderzoek' : 'Open';
    writeText(`Stap ${step.step_number} - ${statusLabel}`, 10, boldFont);
    if (step.reference_folder) writeText(`  Map: ${step.reference_folder}`, 9);
    if (step.reference_detail) writeText(`  Bronverwijzing: ${step.reference_detail}`, 9);
    if (step.notes) writeText(`  Opmerkingen: ${step.notes}`, 9);
    if (step.data?.extra) writeText(`  Extra gegevens: ${String(step.data.extra)}`, 9);
  }
  if (excludedSteps.length > 0) {
    writeText(`Niet van toepassing voor deze cliënt: ${excludedSteps.map((s) => s.step_number).join(', ')} (structuurstappen van entiteiten; door het systeem uitgesloten op basis van de cliëntgegevens).`, 9);
  }
  y -= 6;

  // --- Identificatie en verificatie (Wwft art. 10-13) ---
  // Eigen onderdeel naast de stappen. De identiteit van een natuurlijk persoon
  // hoort niet bij de stapnotitie van het cliëntenonderzoek.
  writeHeading('Identificatie en verificatie', 2);
  const identities = data.identityVerifications ?? [];
  if (identities.length === 0) {
    writeText('Niet vastgelegd. Het dossier kan niet zijn goedgekeurd.', 9, boldFont);
  }
  for (const person of identities) {
    const roleLabel =
      WWFT_IDENTITY_ROLE_LABELS[person.role] ?? String(person.role);
    const documentLabel =
      WWFT_IDENTITY_DOCUMENT_TYPE_LABELS[person.documentType] ??
      String(person.documentType);
    writeText(`${person.fullName} - ${roleLabel}`, 10, boldFont);
    for (const [label, value] of [
      ['Rol', roleLabel],
      ['Voornamen en achternaam', person.fullName],
      ['Geboortedatum', person.birthDate],
      ['Geboorteplaats', person.birthPlace],
      ['Geslacht', person.gender ? WWFT_IDENTITY_GENDER_LABELS[person.gender] : null],
      ['Nationaliteit', person.nationality],
      ['Adres', person.addressLine],
      ['Postcode', person.postalCode],
      ['Woonplaats', person.city],
      ['Telefoonnummer vast', person.phoneFixed],
      ['Telefoonnummer mobiel', person.phoneMobile],
      ['E-mailadres', person.email],
      ['Wijze van verificatie', person.verificationMethod],
      ['Aard identiteitsbewijs', documentLabel],
      ['Nummer identiteitsbewijs', person.documentNumber],
      ['Afgiftedatum', person.documentIssueDate],
      ['Plaats van afgifte', person.documentIssuePlace],
      ['Geldigheid identiteitsbewijs', person.documentValidUntil],
      ['Datum identificatie', person.identifiedAt],
      ['Bewijsverwijzing', person.evidenceReference],
      ['Wijze van identificatie', wwftIdentificationModeLabel(person.identificationMode)],
      ['Reden van overname', person.modeReason],
      ['Bronformulier', person.sourceForm ? `${person.sourceForm} (${person.sourceFormVersion})` : person.sourceFormVersion],
    ] as const) {
      if (!value) continue;
      writeText(`  ${label}: ${String(value)}`, 9);
    }
    if (person.documentExpired) {
      writeText('  Het identiteitsbewijs is verlopen.', 9, boldFont);
    }
  }
  y -= 6;

  // --- Risicofactoren ---
  writeHeading('Risicobeoordeling', 2);
  const riskFactors = (dossier.risk_factors as string[]) ?? [];
  if (riskFactors.length > 0) {
    for (const f of riskFactors) writeText(`- ${f}`, 9);
  } else if (dossier.risk_indicators_reviewed) {
    writeText('Alle indicatoren beoordeeld. Geen van deze indicatoren zijn van toepassing.', 9);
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
      if (n.dateOfBirth) parts.push(`Geboortedatum ${n.dateOfBirth}`);
      if (n.nationality) parts.push(`Nationaliteit ${n.nationality}`);
      if (n.fin) parts.push(`FIN ${n.fin}`);
      if (n.dataQuality) parts.push(`Datakwaliteit ${n.dataQuality}`);
      writeText(`- ${parts.join(' - ')}`, 9);
      if (n.legalBasis) writeText(`  Juridische basis: ${n.legalBasis}`, 8);
      if (n.address) writeText(`  Adres: ${formatSnapshot(n.address)}`, 8);
      for (const identifier of n.identifiers ?? []) {
        writeText(`  Identificator: ${identifier.type} ${identifier.value}${identifier.issuingAuthority ? ` (${identifier.issuingAuthority})` : ''}`, 8);
      }
    }
    for (const e of uboStructure.edges) {
      const from = uboStructure.nodes.find(n => n.id === e.from)?.name ?? e.from;
      const to = uboStructure.nodes.find(n => n.id === e.to)?.name ?? e.to;
      writeText(`  ${from} -> ${to} (Eigendom ${e.ownershipPct}%, Controle ${e.controlPct}%)`, 9);
      if (e.evidence?.note) writeText(`    Bewijsnotitie: ${e.evidence.note}`, 8);
      if (e.legalBasis) writeText(`    Juridische basis: ${e.legalBasis}`, 8);
    }
    y -= 6;
  }

  // --- UBO-register ---
  if (uboRegister) {
    writeHeading('UBO-register', 2);
    writeText(`Wijze: ${uboRegister.method ?? 'niet vastgelegd'}`, 9);
    writeText(`Geraadpleegd op: ${uboRegister.checked_at ?? 'niet vastgelegd'}`, 9);
    if (uboRegister.source) writeText(`Bron: ${uboRegister.source}`, 9);
    writeText(`Uitkomst: ${uboRegister.outcome ?? 'niet vastgelegd'}`, 9);
    if (uboRegister.discrepancy_details) writeText(`Verschil: ${uboRegister.discrepancy_details}`, 9);
    if (uboRegister.reported_to_kvk_at) writeText(`Teruggemeld aan de KvK op: ${uboRegister.reported_to_kvk_at}`, 9);
    if (uboRegister.kvk_reference) writeText(`Kenmerk terugmelding: ${uboRegister.kvk_reference}`, 9);
    if (uboRegister.notes) writeText(`Notitie: ${uboRegister.notes}`, 9);
    y -= 6;
  }

  // --- Screening ---
  if (screeningFindings && screeningFindings.length > 0) {
    writeHeading('Screening-bevindingen', 2);
    for (const f of screeningFindings) {
      writeText(`- ${f.type}: ${f.details} [${f.status ?? '-'}] (${f.regulatorySource ?? '-'})`, 9);
      if (f.screenedAt) writeText(`  Gescreend: ${formatDateTimeNL(f.screenedAt)}${f.screenedBy ? ` door gebruiker #${f.screenedBy}` : ''}`, 8);
      if (f.source) writeText(`  Bron: ${f.source}${f.referenceId ? ` · Referentie: ${f.referenceId}` : ''}`, 8);
      if (f.reviewedAt) writeText(`  Beoordeeld: ${formatDateTimeNL(f.reviewedAt)}${f.reviewedBy ? ` door gebruiker #${f.reviewedBy}` : ''}`, 8);
      if (f.resolution) writeText(`  Dispositie: ${f.resolution}`, 8);
      if (f.legalBasis) writeText(`  Juridische basis: ${f.legalBasis}`, 8);
    }
    y -= 6;
  }

  // --- Open Source Research ---
  if (osrResearch || (osrHits && osrHits.length > 0)) {
    writeHeading('Open Source Research', 2);
    if (osrResearch) {
      writeText(`Status onderzoek: ${OSR_STATUS_LABELS[osrResearch.status]?.label ?? osrResearch.status}`, 9);
      if (osrResearch.nextSearchAt) writeText(`Heronderzoek uiterlijk: ${formatDateNL(osrResearch.nextSearchAt)}`, 8);
      if (osrResearch.lastRunAt) writeText(`Laatst uitgevoerd: ${formatDateTimeNL(osrResearch.lastRunAt)}`, 8);
      if (osrResearch.reviewedAt) writeText(`Beoordeeld: ${formatDateTimeNL(osrResearch.reviewedAt)}`, 8);
      for (const logRow of osrResearch.researchLog ?? []) {
        writeText(`  Uitgevoerde zoekopdracht ${osrSearchLogLine(logRow)}`, 8);
      }
    }
    for (const hit of osrHits ?? []) {
      writeText(`- ${OSR_SUBJECT_LABELS[hit.subjectType] ?? hit.subjectType}: ${hit.subjectLabel} [${OSR_OUTCOME_LABELS[hit.outcome]?.label ?? hit.outcome}]`, 9);
      writeText(`  Zoekopdracht (${OSR_CATEGORY_LABELS[hit.category] ?? hit.category}): ${hit.query}`, 8);
      if (hit.sourceName) writeText(`  Bron: ${hit.sourceName}${hit.url ? ` (${hit.url})` : ''}`, 8);
      if (hit.title) writeText(`  Titel: ${hit.title}`, 8);
      const match = OSR_IDENTITY_MATCH_LABELS[hit.identityMatch] ?? '';
      if (match !== '') writeText(`  Identiteitsmatch: ${match}`, 8);
      const sourceType = OSR_SOURCE_TYPE_LABELS[hit.sourceType] ?? '';
      const reliability = OSR_SOURCE_RELIABILITY_LABELS[hit.sourceReliability] ?? '';
      if (sourceType !== '' || reliability !== '') writeText(`  Brontype: ${[sourceType, reliability].filter((part) => part !== '').join(' · ')}`, 8);
      const relevance = OSR_RELEVANCE_LABELS[hit.wwftRelevance] ?? '';
      if (relevance !== '') writeText(`  WWFT-relevantie: ${relevance}`, 8);
      if (hit.relevanceNote) writeText(`  Toelichting: ${hit.relevanceNote}`, 8);
      if (hit.foundAt) writeText(`  Gevonden: ${formatDateTimeNL(hit.foundAt)}${hit.foundByName ? ` door ${hit.foundByName}` : ''}`, 8);
      if (hit.confirmedAt) writeText(`  Bevestigd: ${formatDateTimeNL(hit.confirmedAt)}${hit.confirmedBy ? ` door gebruiker #${hit.confirmedBy}` : ''}`, 8);
    }
    y -= 6;
  }

  // --- CDD-failures ---
  if (cddFailures && cddFailures.length > 0) {
    writeHeading('CDD-failures', 2);
    for (const f of cddFailures) {
      writeText(`- ${f.type}: ${f.details ?? ''} [${f.status ?? 'OPEN'}]${f.failureId ? ` (${f.failureId})` : ''}`, 9);
      if (f.detectedAt) writeText(`  Vastgesteld: ${formatDateTimeNL(f.detectedAt)}${f.detectedBy ? ` door gebruiker #${f.detectedBy}` : ''}`, 8);
      for (const step of f.investigationSteps ?? []) writeText(`  - ${step.description} (${step.performedAt?.slice(0, 10) ?? '?'}; ${step.result ?? 'resultaat niet vastgelegd'})`, 8);
      if (f.consequence) writeText(`  Gevolg: ${f.consequence}`, 8);
      if (f.resolution) writeText(`  Oplossing: ${f.resolution}${f.resolvedAt ? ` (${formatDateTimeNL(f.resolvedAt)})` : ''}${f.resolvedBy ? ` door gebruiker #${f.resolvedBy}` : ''}`, 8);
    }
    y -= 6;
  }

  // --- Verplichte maatregelen ---
  if (mandatoryMeasures && mandatoryMeasures.length > 0) {
    writeHeading('Verplichte maatregelen', 2);
    for (const m of mandatoryMeasures) {
      const flags: string[] = [];
      if (m.blocksCompletion) flags.push('blokkeert goedkeuring');
      if (m.requiresSeniorApproval) flags.push('senior-goedkeuring vereist');
      writeText(`- ${m.label} [${m.status}] ${flags.join(', ')}`, 9);
      if (m.legalBasis) writeText(`  Juridische basis: ${m.legalBasis}`, 8);
      if (m.description) writeText(`  Maatregel: ${m.description}`, 8);
      if (m.requiredActions?.length) writeText(`  Vereiste acties: ${m.requiredActions.join(', ')}`, 8);
      if (m.completedAt) writeText(`  Afgerond: ${formatDateTimeNL(m.completedAt)}${m.completedBy ? ` door gebruiker #${m.completedBy}` : ''}`, 8);
      if (m.evidenceDocId) writeText(`  Bewijsdocument ID: ${m.evidenceDocId}`, 8);
      if (m.seniorApproval) {
        writeText(`  Seniorbesluit: goedgekeurd door gebruiker #${m.seniorApproval.approvedBy} op ${formatDateTimeNL(m.seniorApproval.approvedAt)}`, 8);
        writeText(`  Toelichting: ${m.seniorApproval.note}`, 8);
      }
    }
    y -= 6;
  }

  if (suspicions && suspicions.length > 0) {
    writeHeading('Verdenkingsregistraties (metadata)', 2);
    for (const suspicion of suspicions) {
      writeText(`- ${suspicion.type} [${suspicion.status ?? 'niet vastgelegd'}]`, 9, boldFont);
      if (suspicion.strReportedAt) writeText(`  Meldmoment: ${formatDateTimeNL(suspicion.strReportedAt)}`, 8);
      if (suspicion.trigger) writeText(`  Aanleiding: ${suspicion.trigger}`, 8);
      if (suspicion.strReference) writeText(`  Referentie: ${suspicion.strReference}`, 8);
      if (suspicion.legalBasis) writeText(`  Juridische basis: ${suspicion.legalBasis}`, 8);
    }
    y -= 6;
  }

  if (auditTrail && auditTrail.length > 0) {
    writeHeading(`Audittrail (${auditTrail.length} gebeurtenissen)`, 2);
    for (const entry of auditTrail) {
      writeText(`${formatDateTimeNL(entry.timestamp)} · ${entry.action} · ${entry.entity} #${entry.entity_id} · ${wwftAuditActorName(entry)}`, 8, boldFont);
      if (entry.field) writeText(`  Veld: ${entry.field}`, 8);
      if (entry.old_value_json !== null) writeText(`  Oud: ${formatSnapshot(entry.old_value_json)}`, 7);
      if (entry.new_value_json !== null) writeText(`  Nieuw: ${formatSnapshot(entry.new_value_json)}`, 7);
    }
    y -= 6;
  }

  // --- Conclusie & besluit ---
  writeHeading('Conclusie & Besluit', 2);
  if (dossier.conclusion) writeText(`Conclusie: ${dossier.conclusion}`, 9);
  if (dossier.decision) writeText(`Beslissing: ${dossier.decision}`, 9);
  if (dossier.acceptance_decision) writeText(`Acceptatiebeslissing: ${dossier.acceptance_decision}`, 9);
  if (dossier.cdd_form) writeText(`Vorm cliëntenonderzoek: ${dossier.cdd_form}`, 9);
  if (dossier.cdd_form_reason) writeText(`Motivering vorm: ${dossier.cdd_form_reason}`, 9);
  if (dossier.cdd_third_party) {
    const tp = dossier.cdd_third_party;
    writeText(
      `Derden-onderzoek (${tp.type === 'outsourcing' ? 'uitbesteed' : 'overgenomen'}): ${tp.institution}, ${formatDateNL(tp.date)}`,
      9,
    );
    if (tp.motivation) writeText(`Motivering derden: ${tp.motivation}`, 9);
  }
  if (dossier.next_review_date) writeText(`Volgende review: ${formatDateNL(dossier.next_review_date)}`, 9);

  return pdfDoc.save();
}

/**
 * Genereert een Word-document (.docx) van het WWFT/AMLR-dossier.
 */
export async function generateDocx(data: WwftExportData): Promise<Blob> {
  const { dossier, steps, team, uboStructure, uboRegister, screeningFindings, cddFailures, mandatoryMeasures, suspicions, auditTrail, osrResearch, osrHits } = data;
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
  addKeyValue('Risicoklasse', wwftRiskBadge(dossier.risk_class).label);
  addKeyValue('Regime', `${dossier.regime ?? 'WWFT'} (${dossier.applicable_ruleset_version ?? 'regels versie niet vastgelegd'})`);
  if (team?.handlerName) addKeyValue('Behandelaar', `${team.handlerName} (#${dossier.handler_id ?? '-'})`);
  if (team?.reviewerName) addKeyValue('Reviewer', `${team.reviewerName} (#${dossier.reviewer_id ?? '-'})`);
  addKeyValue('Aangemaakt', formatDateTimeNL(dossier.created_at));
  addKeyValue('Laatst bijgewerkt', formatDateTimeNL(dossier.updated_at));

  addHeading('Algemene gegevens');
  addKeyValue('KvK-nummer', dossier.kvk_number ?? 'niet ingevuld');
  addKeyValue('Rechtsvorm', dossier.legal_form ?? 'niet ingevuld');
  if (dossier.legal_form) {
    addKeyValue('Statutaire naam', dossier.statutory_name ?? 'niet ingevuld');
    addKeyValue('Handelsnaam', dossier.trade_name ?? 'niet ingevuld');
    addKeyValue('Vestigingsadres', dossier.entity_address_line ?? 'niet ingevuld');
    addKeyValue('Postcode', dossier.entity_postal_code ?? 'niet ingevuld');
    addKeyValue('Plaats van vestiging', dossier.entity_city ?? 'niet ingevuld');
    addKeyValue('Land van vestiging', dossier.entity_country ?? 'niet ingevuld');
    addKeyValue('Land van statutaire zetel', dossier.seat_country ?? 'niet ingevuld');
    addKeyValue('Bron van de gegevens', dossier.entity_data_source ?? 'niet vastgelegd');
  }
  addKeyValue('Doel en aard', dossier.purpose ?? 'niet ingevuld');
  addKeyValue('Einde zakelijke relatie', dossier.relationship_ended_at ?? 'niet vastgelegd');
  addKeyValue('Weigering zakelijke relatie', dossier.relationship_refused_at ?? 'niet vastgelegd');
  addKeyValue('Cliënt geïnformeerd op', dossier.client_informed_at ? formatDateNL(dossier.client_informed_at) : 'niet vastgelegd');
  addKeyValue('Wijze van informeren', dossier.client_info_method ?? 'niet vastgelegd');

  addHeading('Stappen');
  rows.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
  children: ['Stap', 'Status', 'Map', 'Bronverwijzing', 'Opmerkingen', 'Gegevens'].map(
          h => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20 })] })] }),
        ),
      }),
      ...(applicableStepSplit(steps, dossier).visible.map(step => new TableRow({
        children: [
          new TableCell({ children: [new Paragraph(`Stap ${step.step_number}`)] }),
          new TableCell({ children: [new Paragraph(step.status)] }),
          new TableCell({ children: [new Paragraph(step.reference_folder ?? '')] }),
          new TableCell({ children: [new Paragraph(step.reference_detail ?? '')] }),
          new TableCell({ children: [new Paragraph(step.notes ?? '')] }),
          new TableCell({ children: [new Paragraph(formatSnapshot(stepDataWithoutIdentity(step.data)))] }),
        ],
      }))),
    ],
  }));
  const excludedSteps = applicableStepSplit(steps, dossier).excluded;
  if (excludedSteps.length > 0) {
    rows.push(new Paragraph({
      children: [new TextRun({
        text: `Niet van toepassing voor deze cliënt: ${excludedSteps.map((s) => s.step_number).join(', ')} (structuurstappen van entiteiten; door het systeem uitgesloten op basis van de cliëntgegevens).`,
        italics: true,
        size: 20,
      })],
      spacing: { before: 120, after: 120 },
    }));
  }

  addHeading('Identificatie en verificatie');
  const identities = data.identityVerifications ?? [];
  if (identities.length === 0) {
    rows.push(new Paragraph({
      children: [new TextRun({ text: 'Niet vastgelegd. Het dossier kan niet zijn goedgekeurd.', bold: true })],
      spacing: { after: 120 },
    }));
  }
  for (const person of identities) {
    rows.push(new Paragraph({
      children: [
        new TextRun({ text: person.fullName, bold: true, size: 22 }),
        new TextRun({
          text: ` — ${WWFT_IDENTITY_ROLE_LABELS[person.role] ?? person.role}`,
          size: 22,
        }),
      ],
      spacing: { before: 120, after: 60 },
    }));
    for (const [label, value] of [
      ['Geboortedatum', person.birthDate],
      ['Geboorteplaats', person.birthPlace],
      ['Geslacht', person.gender ? WWFT_IDENTITY_GENDER_LABELS[person.gender] : null],
      ['Nationaliteit', person.nationality],
      ['Adres', person.addressLine],
      ['Postcode', person.postalCode],
      ['Woonplaats', person.city],
      ['Telefoonnummer vast', person.phoneFixed],
      ['Telefoonnummer mobiel', person.phoneMobile],
      ['E-mailadres', person.email],
      ['Wijze van verificatie', person.verificationMethod],
      ['Aard identiteitsbewijs', WWFT_IDENTITY_DOCUMENT_TYPE_LABELS[person.documentType] ?? person.documentType],
      ['Nummer identiteitsbewijs', person.documentNumber],
      ['Afgiftedatum', person.documentIssueDate],
      ['Plaats van afgifte', person.documentIssuePlace],
      ['Geldigheid identiteitsbewijs', person.documentValidUntil],
      ['Datum identificatie', person.identifiedAt],
      ['Bewijsverwijzing', person.evidenceReference],
      ['Wijze van identificatie', wwftIdentificationModeLabel(person.identificationMode)],
      ['Reden van overname', person.modeReason],
      ['Bronformulier', person.sourceForm ? `${person.sourceForm} (${person.sourceFormVersion})` : person.sourceFormVersion],
    ] as const) {
      if (!value) continue;
      rows.push(new Paragraph({ text: `${label}: ${String(value)}`, spacing: { after: 40 } }));
    }
    if (person.documentExpired) {
      rows.push(new Paragraph({
        children: [new TextRun({ text: 'Het identiteitsbewijs is verlopen.', bold: true })],
        spacing: { after: 60 },
      }));
    }
  }

  addHeading('Risicobeoordeling');
  const riskFactors = (dossier.risk_factors as string[]) ?? [];
  for (const f of riskFactors) {
    rows.push(new Paragraph({ text: `- ${f}`, spacing: { after: 60 } }));
  }
  if (riskFactors.length === 0) {
    rows.push(new Paragraph({
      text: dossier.risk_indicators_reviewed
        ? 'Alle indicatoren beoordeeld. Geen van deze indicatoren zijn van toepassing.'
        : 'Geen risicofactoren aangevinkt',
      spacing: { after: 60 },
    }));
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
      if (n.dateOfBirth) parts.push(`Geboortedatum ${n.dateOfBirth}`);
      if (n.nationality) parts.push(`Nationaliteit ${n.nationality}`);
      if (n.fin) parts.push(`FIN ${n.fin}`);
      if (n.dataQuality) parts.push(`Datakwaliteit ${n.dataQuality}`);
      rows.push(new Paragraph({ text: `- ${parts.join(' - ')}`, spacing: { after: 60 } }));
      if (n.legalBasis) rows.push(new Paragraph({ text: `  Juridische basis: ${n.legalBasis}`, spacing: { after: 60 } }));
      if (n.address) rows.push(new Paragraph({ text: `  Adres: ${formatSnapshot(n.address)}`, spacing: { after: 60 } }));
      for (const identifier of n.identifiers ?? []) {
        rows.push(new Paragraph({
          text: `  Identificator: ${identifier.type} ${identifier.value}${identifier.issuingAuthority ? ` (${identifier.issuingAuthority})` : ''}`,
          spacing: { after: 60 },
        }));
      }
    }
    for (const e of uboStructure.edges) {
      const from = uboStructure.nodes.find(n => n.id === e.from)?.name ?? e.from;
      const to = uboStructure.nodes.find(n => n.id === e.to)?.name ?? e.to;
      rows.push(new Paragraph({ text: `  ${from} -> ${to} (Eigendom ${e.ownershipPct}%, Controle ${e.controlPct}%)`, spacing: { after: 60 } }));
      if (e.evidence?.note) rows.push(new Paragraph({ text: `    Bewijsnotitie: ${e.evidence.note}`, spacing: { after: 60 } }));
      if (e.legalBasis) rows.push(new Paragraph({ text: `    Juridische basis: ${e.legalBasis}`, spacing: { after: 60 } }));
    }
  }

  if (uboRegister) {
    addHeading('UBO-register');
    rows.push(new Paragraph({ text: `Wijze: ${uboRegister.method ?? 'niet vastgelegd'}`, spacing: { after: 60 } }));
    rows.push(new Paragraph({ text: `Geraadpleegd op: ${uboRegister.checked_at ?? 'niet vastgelegd'}`, spacing: { after: 60 } }));
    if (uboRegister.source) rows.push(new Paragraph({ text: `Bron: ${uboRegister.source}`, spacing: { after: 60 } }));
    rows.push(new Paragraph({ text: `Uitkomst: ${uboRegister.outcome ?? 'niet vastgelegd'}`, spacing: { after: 60 } }));
    if (uboRegister.discrepancy_details) rows.push(new Paragraph({ text: `Verschil: ${uboRegister.discrepancy_details}`, spacing: { after: 60 } }));
    if (uboRegister.reported_to_kvk_at) rows.push(new Paragraph({ text: `Teruggemeld aan de KvK op: ${uboRegister.reported_to_kvk_at}`, spacing: { after: 60 } }));
    if (uboRegister.kvk_reference) rows.push(new Paragraph({ text: `Kenmerk terugmelding: ${uboRegister.kvk_reference}`, spacing: { after: 60 } }));
    if (uboRegister.notes) rows.push(new Paragraph({ text: `Notitie: ${uboRegister.notes}`, spacing: { after: 60 } }));
  }

  if (screeningFindings?.length) addHeading('Screening-bevindingen');
  for (const f of screeningFindings ?? []) {
    rows.push(new Paragraph({ text: `- ${f.type}: ${f.details} [${f.status ?? '-'}] (${f.regulatorySource ?? '-'})`, spacing: { after: 80 } }));
    if (f.screenedAt) rows.push(new Paragraph({ text: `  Gescreend: ${formatDateTimeNL(f.screenedAt)}${f.screenedBy ? ` door gebruiker #${f.screenedBy}` : ''}`, spacing: { after: 60 } }));
    if (f.source) rows.push(new Paragraph({ text: `  Bron: ${f.source}${f.referenceId ? ` · Referentie: ${f.referenceId}` : ''}`, spacing: { after: 60 } }));
    if (f.reviewedAt) rows.push(new Paragraph({ text: `  Beoordeeld: ${formatDateTimeNL(f.reviewedAt)}${f.reviewedBy ? ` door gebruiker #${f.reviewedBy}` : ''}`, spacing: { after: 60 } }));
    if (f.resolution) rows.push(new Paragraph({ text: `  Dispositie: ${f.resolution}`, spacing: { after: 60 } }));
    if (f.legalBasis) rows.push(new Paragraph({ text: `  Juridische basis: ${f.legalBasis}`, spacing: { after: 60 } }));
  }

  if (osrResearch || (osrHits && osrHits.length > 0)) addHeading('Open Source Research');
  if (osrResearch) {
    rows.push(new Paragraph({ text: `Status onderzoek: ${OSR_STATUS_LABELS[osrResearch.status]?.label ?? osrResearch.status}`, spacing: { after: 80 } }));
    if (osrResearch.nextSearchAt) rows.push(new Paragraph({ text: `Heronderzoek uiterlijk: ${formatDateNL(osrResearch.nextSearchAt)}`, spacing: { after: 60 } }));
    if (osrResearch.lastRunAt) rows.push(new Paragraph({ text: `Laatst uitgevoerd: ${formatDateTimeNL(osrResearch.lastRunAt)}`, spacing: { after: 60 } }));
    if (osrResearch.reviewedAt) rows.push(new Paragraph({ text: `Beoordeeld: ${formatDateTimeNL(osrResearch.reviewedAt)}`, spacing: { after: 60 } }));
    for (const logRow of osrResearch.researchLog ?? []) {
      rows.push(new Paragraph({ text: `Uitgevoerde zoekopdracht ${osrSearchLogLine(logRow)}`, spacing: { after: 60 } }));
    }
  }
  for (const hit of osrHits ?? []) {
    rows.push(new Paragraph({ text: `- ${OSR_SUBJECT_LABELS[hit.subjectType] ?? hit.subjectType}: ${hit.subjectLabel} [${OSR_OUTCOME_LABELS[hit.outcome]?.label ?? hit.outcome}]`, spacing: { after: 80 } }));
    rows.push(new Paragraph({ text: `  Zoekopdracht (${OSR_CATEGORY_LABELS[hit.category] ?? hit.category}): ${hit.query}`, spacing: { after: 60 } }));
    if (hit.sourceName) rows.push(new Paragraph({ text: `  Bron: ${hit.sourceName}${hit.url ? ` (${hit.url})` : ''}`, spacing: { after: 60 } }));
    if (hit.title) rows.push(new Paragraph({ text: `  Titel: ${hit.title}`, spacing: { after: 60 } }));
    const osrMatch = OSR_IDENTITY_MATCH_LABELS[hit.identityMatch] ?? '';
    if (osrMatch !== '') rows.push(new Paragraph({ text: `  Identiteitsmatch: ${osrMatch}`, spacing: { after: 60 } }));
    const osrSourceType = OSR_SOURCE_TYPE_LABELS[hit.sourceType] ?? '';
    const osrReliability = OSR_SOURCE_RELIABILITY_LABELS[hit.sourceReliability] ?? '';
    if (osrSourceType !== '' || osrReliability !== '') rows.push(new Paragraph({ text: `  Brontype: ${[osrSourceType, osrReliability].filter((part) => part !== '').join(' · ')}`, spacing: { after: 60 } }));
    const osrRelevance = OSR_RELEVANCE_LABELS[hit.wwftRelevance] ?? '';
    if (osrRelevance !== '') rows.push(new Paragraph({ text: `  WWFT-relevantie: ${osrRelevance}`, spacing: { after: 60 } }));
    if (hit.relevanceNote) rows.push(new Paragraph({ text: `  Toelichting: ${hit.relevanceNote}`, spacing: { after: 60 } }));
    if (hit.foundAt) rows.push(new Paragraph({ text: `  Gevonden: ${formatDateTimeNL(hit.foundAt)}${hit.foundByName ? ` door ${hit.foundByName}` : ''}`, spacing: { after: 60 } }));
    if (hit.confirmedAt) rows.push(new Paragraph({ text: `  Bevestigd: ${formatDateTimeNL(hit.confirmedAt)}${hit.confirmedBy ? ` door gebruiker #${hit.confirmedBy}` : ''}`, spacing: { after: 60 } }));
  }

  if (cddFailures?.length) addHeading('CDD-failures');  for (const f of cddFailures ?? []) {
    rows.push(new Paragraph({ text: `- ${f.type}: ${f.details ?? ''} [${f.status ?? 'OPEN'}]${f.failureId ? ` (${f.failureId})` : ''}`, spacing: { after: 80 } }));
    if (f.detectedAt) rows.push(new Paragraph({ text: `  Vastgesteld: ${formatDateTimeNL(f.detectedAt)}${f.detectedBy ? ` door gebruiker #${f.detectedBy}` : ''}`, spacing: { after: 60 } }));
    for (const s of f.investigationSteps ?? []) {
      rows.push(new Paragraph({ text: `  - ${s.description} (${s.performedAt?.slice(0, 10) ?? '?'}; ${s.result ?? 'resultaat niet vastgelegd'})`, spacing: { after: 60 } }));
    }
    if (f.consequence) rows.push(new Paragraph({ text: `  Gevolg: ${f.consequence}`, spacing: { after: 60 } }));
    if (f.resolution) rows.push(new Paragraph({ text: `  Oplossing: ${f.resolution}${f.resolvedAt ? ` (${formatDateTimeNL(f.resolvedAt)})` : ''}${f.resolvedBy ? ` door gebruiker #${f.resolvedBy}` : ''}`, spacing: { after: 60 } }));
  }

  for (const m of mandatoryMeasures ?? []) {
    const flags: string[] = [];
    if (m.blocksCompletion) flags.push('blokkeert goedkeuring');
    if (m.requiresSeniorApproval) flags.push('senior-goedkeuring vereist');
    rows.push(new Paragraph({ text: `- ${m.label} [${m.status}] ${flags.join(', ')}`, spacing: { after: 80 } }));
    if (m.legalBasis) rows.push(new Paragraph({ text: `  Juridische basis: ${m.legalBasis}`, spacing: { after: 60 } }));
    if (m.description) rows.push(new Paragraph({ text: `  Maatregel: ${m.description}`, spacing: { after: 60 } }));
    if (m.requiredActions?.length) rows.push(new Paragraph({ text: `  Vereiste acties: ${m.requiredActions.join(', ')}`, spacing: { after: 60 } }));
    if (m.completedAt) rows.push(new Paragraph({ text: `  Afgerond: ${formatDateTimeNL(m.completedAt)}${m.completedBy ? ` door gebruiker #${m.completedBy}` : ''}`, spacing: { after: 60 } }));
    if (m.evidenceDocId) rows.push(new Paragraph({ text: `  Bewijsdocument ID: ${m.evidenceDocId}`, spacing: { after: 60 } }));
    if (m.seniorApproval) {
      rows.push(new Paragraph({ text: `  Seniorbesluit: goedgekeurd door gebruiker #${m.seniorApproval.approvedBy} op ${formatDateTimeNL(m.seniorApproval.approvedAt)}`, spacing: { after: 60 } }));
      rows.push(new Paragraph({ text: `  Toelichting: ${m.seniorApproval.note}`, spacing: { after: 60 } }));
    }
  }

  if (suspicions && suspicions.length > 0) {
    addHeading('Verdenkingsregistraties (metadata)');
    for (const suspicion of suspicions) {
      rows.push(new Paragraph({ text: `- ${suspicion.type} [${suspicion.status ?? 'niet vastgelegd'}]`, spacing: { after: 80 } }));
      if (suspicion.strReportedAt) rows.push(new Paragraph({ text: `  Meldmoment: ${formatDateTimeNL(suspicion.strReportedAt)}`, spacing: { after: 60 } }));
      if (suspicion.trigger) rows.push(new Paragraph({ text: `  Aanleiding: ${suspicion.trigger}`, spacing: { after: 60 } }));
      if (suspicion.strReference) rows.push(new Paragraph({ text: `  Referentie: ${suspicion.strReference}`, spacing: { after: 60 } }));
      if (suspicion.legalBasis) rows.push(new Paragraph({ text: `  Juridische basis: ${suspicion.legalBasis}`, spacing: { after: 60 } }));
    }
  }

  if (auditTrail && auditTrail.length > 0) {
    addHeading(`Audittrail (${auditTrail.length} gebeurtenissen)`);
    for (const entry of auditTrail) {
      rows.push(new Paragraph({
        children: [new TextRun({ text: `${formatDateTimeNL(entry.timestamp)} · ${entry.action} · ${entry.entity} #${entry.entity_id} · ${wwftAuditActorName(entry)}`, bold: true, size: 20 })],
        spacing: { after: 60 },
      }));
      if (entry.field) rows.push(new Paragraph({ text: `Veld: ${entry.field}`, spacing: { after: 40 } }));
      for (const [label, value] of [['Oud', entry.old_value_json], ['Nieuw', entry.new_value_json]] as const) {
        if (value === null) continue;
        for (const line of formatSnapshot(value).split('\n')) {
          rows.push(new Paragraph({ text: `${label}: ${line}`, spacing: { after: 30 } }));
        }
      }
    }
  }

  addHeading('Conclusie & Besluit');
  if (dossier.conclusion) rows.push(new Paragraph({ text: `Conclusie: ${dossier.conclusion}`, spacing: { after: 120 } }));
  if (dossier.decision) rows.push(new Paragraph({ text: `Beslissing: ${dossier.decision}`, spacing: { after: 120 } }));
  if (dossier.acceptance_decision) rows.push(new Paragraph({ text: `Acceptatiebeslissing: ${dossier.acceptance_decision}`, spacing: { after: 120 } }));
  if (dossier.cdd_form) rows.push(new Paragraph({ text: `Vorm cliëntenonderzoek: ${dossier.cdd_form}`, spacing: { after: 120 } }));
  if (dossier.cdd_form_reason) rows.push(new Paragraph({ text: `Motivering vorm: ${dossier.cdd_form_reason}`, spacing: { after: 120 } }));
  if (dossier.cdd_third_party) {
    const tp = dossier.cdd_third_party;
    rows.push(new Paragraph({
      text: `Derden-onderzoek (${tp.type === 'outsourcing' ? 'uitbesteed' : 'overgenomen'}): ${tp.institution}, ${formatDateNL(tp.date)}`,
      spacing: { after: 120 },
    }));
    if (tp.motivation) rows.push(new Paragraph({ text: `Motivering derden: ${tp.motivation}`, spacing: { after: 120 } }));
  }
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
