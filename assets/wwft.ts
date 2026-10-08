import { apiRequest } from './api.ts';
import { API_BASE } from './config.ts';
import { RiskFactorRegistry } from './wwft-registries.js';
import { riskAssessmentEngine } from './wwft-workflow-engine.js';
import { rulesetEngine } from './wwft-ruleset-engine.js';
import { DossierTeam } from './wwft-domain.js';
import type { WwftOsrHit, WwftOsrResearch } from './wwft-osr.ts';

export type WwftDossierStatus =
  | 'nieuw'
  | 'in_onderzoek'
  | 'goedgekeurd'
  | 'geweigerd'
  | 'verlopen'
  | 'herbeoordeling';

export type WwftRiskClass = 'laag' | 'standaard' | 'hoog';
export type WwftStepStatus = 'open' | 'in_progress' | 'gereed';

export interface WwftStep {
  id?: number;
  step_number: number;
  status: WwftStepStatus;
  completed_by?: number | null;
  completed_at?: string | null;
  reference_folder?: string | null;
  reference_detail?: string | null;
  notes?: string | null;
  data?: Record<string, unknown> | null;
}

export interface WwftDossier {
  id: number;
  client_id: number;
  client_name: string;
  /** Klanttype ('organization'/'person') voor de klanttypefilter in de lijst. */
  client_type?: string | null;
  client_number?: string | null;
  dossier_status: WwftDossierStatus;
  risk_class: WwftRiskClass;
  risk_override: boolean;
  risk_reason?: string | null;
  risk_factors: string[];
  kvk_number?: string | null;
  legal_form?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  next_review_date?: string | null;
  /** Laatste vastgelegde actualisatie; anker voor de afgeleide reviewtermijn. */
  last_review_date?: string | null;
  relationship_ended_at?: string | null;
  relationship_refused_at?: string | null;
  regime?: 'WWFT' | 'AMLR';
  regime_effective_date?: string | null;
  applicable_ruleset_version?: string | null;
  created_at: string;
  updated_at: string;
  handler_id?: number | null;
  reviewer_id?: number | null;
  steps_total?: number;
  steps_done?: number;
}

export interface WwftDossierDetail extends WwftDossier {
  steps: WwftStep[];
  workflow?: WwftWorkflowSnapshot;
  screening_findings?: WwftScreeningFinding[];
  cdd_failures?: WwftCddFailure[];
  suspicions?: WwftSuspicion[];
  ubo_structure?: WwftStoredUboStructure;
  regulatory_context?: WwftStoredRegulatoryContext;
  team?: DossierTeam;
}

export interface WwftScreeningFinding {
  findingId?: string;
  type: string;
  status?: string;
  details: string;
  source?: string;
  screenedAt?: string;
  reviewedAt?: string;
  reviewedBy?: number;
  resolution?: string;
  linkedMandatoryMeasures?: string[];
  regulatorySource?: string;
  legalBasis?: string;
}

export interface WwftCddFailure {
  failureId?: string;
  type: string;
  details?: string;
  status?: string;
  investigationSteps: Array<{ stepId?: string; description: string; performedAt?: string; performedBy?: number; result?: string }>;
  consequence?: string;
  resolution?: string;
}

export interface WwftMandatoryMeasure {
  id?: number;
  measureId: string;
  type: string;
  legalBasis: string;
  label: string;
  description: string;
  blocksCompletion: boolean;
  prohibitsRelationship: boolean;
  requiresSeniorApproval: boolean;
  appliesToProfiles: string[];
  requiredActions: string[];
  completed: boolean;
  status: 'PENDING' | 'COMPLETED' | 'WAIVED';
  completedAt?: string | null;
  completedBy?: number | null;
  evidenceDocId?: number | null;
  seniorApproval?: {
    approvedBy: number;
    approvedAt: string;
    note: string;
  } | null;
}

export interface WwftSuspicion {
  suspicionId?: string;
  type: string;
  description: string;
  status?: string;
  strReportedAt?: string;
  strReference?: string;
  legalBasis?: string;
}

export interface WwftUboNode {
  id: string;
  type: 'PERSON' | 'ENTITY' | 'CONSTRUCTION';
  name: string;
  isUbo?: boolean;
  ownershipPct?: number;
  controlPct?: number;
  controlType?: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  identifiers?: WwftUboIdentifier[];
  address?: WwftUboAddress | null;
  nationality?: string | null;
  fin?: string | null;
  dateOfBirth?: string | null;
  dataQuality?: 'VERIFIED' | 'SELF_DECLARED' | 'UNVERIFIED';
  legalBasis?: string | null;
}

export interface WwftUboIdentifier {
  type: string;
  value: string;
  issuingAuthority?: string;
}

export interface WwftUboAddress {
  street?: string;
  houseNumber?: string;
  addition?: string;
  postcode?: string;
  city?: string;
  country?: string;
}

export interface WwftUboEdge {
  from: string;
  to: string;
  ownershipPct: number;
  controlPct: number;
  controlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  evidence?: { note?: string } | null;
  legalBasis?: string | null;
}

export interface WwftUboAssessment {
  uboIdentified: boolean;
  gaps: Array<{ type: string; description: string; affectedNodeIds?: string[]; severity: string }>;
  complexStructure: boolean;
  determinationStatus: string;
  legalBasis: string[];
  lastAssessedAt?: string;
  assessedBy?: number;
}

export interface WwftStoredUboStructure {
  nodes: WwftUboNode[];
  edges: WwftUboEdge[];
  rootNodeId: string;
  determinationStatus?: string;
  assessment?: WwftUboAssessment;
}

/** Labels voor de UBO-determiniestatus (Art. 51-60 / Art. 57). */
export const WWFT_UBO_STATUS_LABELS: Record<string, string> = {
  NOT_INVESTIGATED: 'Niet onderzocht',
  INFORMATION_MISSING: 'Informatie ontbreekt',
  CONFLICTING_INFORMATION: 'Tegenstrijdige informatie',
  CANNOT_BE_ESTABLISHED: 'Niet vast te stellen — Art. 57 (senior official)',
  SENIOR_OFFICIAL_DESIGNATED: 'Senior official aangewezen — Art. 57',
};

export const WWFT_UBO_TYPE_LABELS: Record<string, string> = {
  PERSON: 'Natuurlijke persoon',
  ENTITY: 'Rechtspersoon',
  CONSTRUCTION: 'Constructie',
};

export const WWFT_UBO_CONTROL_LABELS: Record<string, string> = {
  SHARES: 'Aandelen',
  VOTING: 'Stemrecht',
  CONTRACT: 'Contract',
  OTHER: 'Overig',
  INDIRECT: 'Indirect',
};

export interface WwftStoredRegulatoryContext {
  assessmentDate?: string;
  framework?: 'WWFT' | 'AMLR';
  applicableRulesetVersion?: string;
  applicableArticles?: string[];
}

/**
 * Werkstroom-snapshot zoals de server die levert bij de dossiersdetails.
 * De server is de enige bron van waarheid; de UI spiegelt uitsluitend wat
 * hier staat (geen tweede state machine in de UI).
 */
export interface WwftWorkflowSnapshot {
  allowed_statuses: WwftDossierStatus[];
  approval_ready: boolean;
  approval_blocked_reasons: string[];
  missing_steps: number[];
  /**
   * Categorie van de cliënt die bepaalt welke onderzoeksstappen van toepassing
   * zijn (cliëntenonderzoek voor natuurlijke personen): 'rechtspersoon'
   * (alle 8 stappen), 'eenmanszaak' (KvK + kernstappen 5-8) of 'particulier'
   * (kernstappen 5-8). De server is de enige bron van waarheid; zonder deze
   * velden geldt de volledige stappenreeks.
   */
  client_category?: 'rechtspersoon' | 'eenmanszaak' | 'particulier';
  /** Nummers van de onderzoeksstappen die voor dit dossier van toepassing zijn. */
  applicable_steps?: number[];
  blocking_measures: Array<{
    measure_id?: string;
    type?: string;
    label?: string;
    status?: string;
  }>;
  open_cdd_failures: Array<{
    failure_id?: string;
    type?: string;
    details?: string;
    status?: string;
  }>;
  /**
   * Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
   * Samenvatting in het workflow-snapshot; de volledige gegevens staan in de
   * lijst die via `fetchWwftIdentityVerifications` wordt opgehaald. Minstens
   * één registratie is vereist om een dossier goed te keuren.
   */
  identity_verifications?: WwftWorkflowIdentity[];
  review_due: boolean;
  next_review_date: string | null;
  /**
   * Reviewbeleid (AMLR art. 26 lid 2). De server leidt de volgende reviewdatum
   * hieruit af; de UI toont alleen wat de server heeft berekend en verstuurt
   * `next_review_date` niet meer mee.
   */
  last_review_date: string | null;
  review_interval_months: number;
  review_anchor_date: string;
  derived_review_date: string;
  /** False als de opgeslagen datum afwijkt van het afgeleide beleid. */
  review_in_policy: boolean;
  /**
   * Bewaartermijn (F7). De server levert dit mee zodat de UI geen eigen
   * datum berekent. Er wordt niets verwijderd; `overdue` betekent alleen dat de
   * termijn verstreken is en dat de compliancefunctionaris een besluit moet
   * nemen.
   */
  retention?: WwftRetention;
}

/** Samenvatting van één identificatieregistratie in het workflow-snapshot. */
export interface WwftWorkflowIdentity {
  person_key: string;
  full_name: string;
  role: string;
  document_type: string;
  document_valid_until: string | null;
  /** Afgeleid door de server: het identiteitsbewijs is verlopen. */
  document_expired: boolean;
}

export type WwftIdentityRole = 'CLIENT' | 'REPRESENTATIVE' | 'UBO' | 'CONTACT';

export type WwftIdentityDocumentType =
  | 'PASSPORT'
  | 'ID_CARD'
  | 'DRIVERS_LICENSE'
  | 'RESIDENCE_PERMIT'
  | 'OTHER';

export type WwftIdentityGender = 'M' | 'V' | 'OVERIG' | 'ONBEKEND';

/**
 * Identificatie en verificatie van één natuurlijk persoon (Wwft art. 10-13).
 * 
 * `personKey` is een dossier-lokale sleutel die de server heeft toegekend. Die
 * moet ongewijzigd worden teruggestuurd bij een volgende opslag: zo blijft
 * onderscheidbaar of een persoon wordt bijgewerkt of nieuw is, en blijft
 * vastgelegd wie de identificatie heeft uitgevoerd.
 */
export interface WwftIdentityVerification {
  id?: number;
  personKey?: string;
  role: WwftIdentityRole;
  fullName: string;
  addressLine?: string | null;
  postalCode?: string | null;
  city?: string | null;
  phoneFixed?: string | null;
  phoneMobile?: string | null;
  email?: string | null;
  verificationMethod?: string | null;
  documentType: WwftIdentityDocumentType;
  documentNumber: string;
  documentIssueDate?: string | null;
  documentIssuePlace?: string | null;
  /** Verplicht door de server zodat een verlopen bewijs de gate kan blokkeren. */
  documentValidUntil: string | null;
  /** Afgeleid door de server; niet door de client te sturen. */
  documentExpired?: boolean;
  birthDate?: string | null;
  birthPlace?: string | null;
  gender?: WwftIdentityGender | null;
  nationality?: string | null;
  evidenceReference?: string | null;
  /** Bronformulier en versie; server-canoniek en niet door de client te sturen. */
  sourceForm?: string;
  sourceFormVersion?: string | null;
  /** Verplicht door de server; de gate telt vanaf deze datum. */
  identifiedAt: string | null;
  identifiedBy?: number | null;
}

export const WWFT_IDENTITY_ROLE_LABELS: Record<WwftIdentityRole, string> = {
  CLIENT: 'Cliënt (natuurlijk persoon)',
  REPRESENTATIVE: 'Vertegenwoordiger',
  UBO: 'Uiteindelijk belanghebbende',
  CONTACT: 'Contactpersoon',
};

export const WWFT_IDENTITY_DOCUMENT_TYPE_LABELS: Record<
  WwftIdentityDocumentType,
  string
> = {
  PASSPORT: 'Paspoort',
  ID_CARD: 'Identiteitskaart',
  DRIVERS_LICENSE: 'Rijbewijs',
  RESIDENCE_PERMIT: 'Verblijfsvergunning',
  OTHER: 'Ander identiteitsbewijs',
};

export const WWFT_IDENTITY_GENDER_LABELS: Record<WwftIdentityGender, string> = {
  M: 'Man',
  V: 'Vrouw',
  OVERIG: 'Overig',
  ONBEKEND: 'Onbekend',
};

/**
 * Versie van het kantoorformulier waarop een identificatieregistratie is
 * gebaseerd. De bron van deze datavorm is P1-02, versie 1 februari 2022.
 */
export const WWFT_IDENTITY_SOURCE_FORM = 'P1-02 (1 februari 2022)';

export interface WwftRetention {
  policy_years: number;
  base_date: string | null;
  basis: 'relationship_ended_at' | 'relationship_refused_at' | null;
  retention_until: string | null;
  eligible: boolean;
  overdue: boolean;
  days_remaining: number | null;
  next_review_date: string | null;
}

export interface WwftRetentionOverview {
  policy_years: number;
  total: number;
  eligible: number;
  overdue: number;
  dossiers: Array<{
    dossier_id: number;
    client_name: string;
    dossier_status: string;
    risk_class: string;
    handler_id: number | null;
    next_review_date: string | null;
    base_date: string | null;
    basis: 'relationship_ended_at' | 'relationship_refused_at' | null;
    retention_until: string | null;
    eligible: boolean;
    overdue: boolean;
    days_remaining: number | null;
  }>;
}

export interface WwftClient {
  id: number;
  name: string;
  client_number?: string | null;
  legal_form?: string | null;
  type?: string | null;
}

export interface WwftStepDef {
  number: number;
  title: string;
  description: string;
  amlr?: string;
  /** Label boven het vrije "wat is er gevonden" veld; valt terug op "Extra gegevens". */
  extraLabel?: string;
  /** Invulvoorbeeld dat verduidelijkt wat het veld voor deze stap oplevert. */
  extraPlaceholder?: string;
}

export const WWFT_STEPS: WwftStepDef[] = [
  {
    number: 1,
    title: 'KvK-controle',
    description:
      'Verifieer het KvK-nummer en de actuele inschrijving bij de Kamer van Koophandel. Leg vast waarop de controle is gebaseerd.',
    extraLabel: 'Uitkomst KvK-controle',
    extraPlaceholder:
      'Handelsregisteruittreksel T2-2026: inschrijving actief, KvK genummerd bevestigd.',
  },
  {
    number: 2,
    title: 'Organogram',
    description:
      'Stel een organogram op van de eigendoms- en zeggenschapsstructuur en wijzigingen daarin.',
    extraLabel: 'Inhoud organogram',
    extraPlaceholder:
      'Structuur en zeggenschap in het kort; bewaar het organogram als 02 - Organogram - <naam> - JJJJ-MM-DD.pdf.',
  },
  {
    number: 3,
    title: 'Tekenbevoegden',
    description:
      'Bepaal wie tekenbevoegd is en controleer de identiteit van alle vertegenwoordigers.',
    amlr: 'AMLR: per tekenbevoegde ook woonadres, nationaliteiten en financiële identiteit (FIN) vastleggen.',
    extraLabel: 'Tekenbevoegdheden',
    extraPlaceholder:
      'Wie tekent alleen en wie samen; de identiteit staat in "Identificatie en verificatie" (rol Vertegenwoordiger).',
  },
  {
    number: 4,
    title: 'UBO\u2019s',
    description:
      'Bepaal wie uiteindelijk eigenaar of feitelijke zeggenschap heeft (vanaf minimaal 25%) en verifieer dit.',
    amlr: 'AMLR: UBO-grens is minimaal 25% (was meer-dan-25%); extra gegevens: woonadres, nationaliteiten en FIN per UBO.',
    extraLabel: 'UBO-bevindingen (aanvullend)',
    extraPlaceholder:
      'De UBO-graaf legt dit gestructureerd vast; hier alleen een toelichting op het overzicht.',
  },
  {
    number: 5,
    title: 'Documenten en vragen',
    description:
      'Haal documenten op (statuten, handelsregisteruittreksel) en stel vragen over het doel en de aard van de zakelijke relatie.',
    extraLabel: 'Documenten en antwoorden',
    extraPlaceholder:
      'Statuten, uittreksel, antwoorden op vragen over doel en aard van de relatie.',
  },
  {
    number: 6,
    title: 'Risico\u2019s beoordelen',
    description:
      'Loop de risico-indicatoren na en bepaal de risicoklasse. Het systeem doet een voorstel; je kunt dat aanpassen.',
    amlr: 'AMLR: vereenvoudigd, standaard of verscherpt cliëntenonderzoek afhankelijk van de risicoklasse.',
    extraLabel: 'Risico-onderbouwing',
    extraPlaceholder:
      'Kernindicatoren die het voorstel onderbouwen, naast de risicolijst.',
  },
  {
    number: 7,
    title: 'Vastlegging en conclusie',
    description:
      'Leg alle bevindingen vast in het dossier, inclusief conclusie en beslissing. Dit is het bewijsmateriaal voor de toezichthouder.',
    extraLabel: 'Onderbouwing',
    extraPlaceholder:
      'Referenties naar de bevindingen die deze conclusie dragen.',
  },
  {
    number: 8,
    title: 'Actueel houden',
    description:
      'Plan de periodieke review. Hoog risico: minimaal eenmaal per jaar, overige relaties: minimaal eenmaal per vijf jaar.',
    amlr: 'AMLR: review-intervallen \u2014 hoog risico minstens 1\u00d7/jaar, overige maximaal 1\u00d7/5 jaar.',
    extraLabel: 'Wat is geactualiseerd',
    extraPlaceholder:
      'Gewijzigd adres, statuten, bestuur; nieuwe KvK-check.',
  },
];

/**
 * Eén vaste, platte opslagmap voor al het WWFT-bewijs in het permanente dossier.
 * Er zijn bewust géén submappen per stap; de stap orden je via de bestandsnaam.
 */
export const WWFT_STORAGE_FOLDER = 'Permanent dossier/P0 - WWFT';

/**
 * Verkorte code die als `reference_folder` in de database wordt opgeslagen
 * (moet binnen de kolombreedte `VARCHAR(10)` passen).
 */
export const WWFT_STORAGE_CODE = 'P0 - WWFT';

/**
 * Vaste bestandsnaamconventie: `NN - <onderwerp> - <subject> - <YYYY-MM-DD>`,
 * waarin `NN` het tweecijferige stapnummer is (01-08). `99` is gereserveerd
 * voor overige stukken.
 */
export function wwftFileNameHint(stepNumber: number, title: string): string {
  const nn = String(stepNumber).padStart(2, '0');
  return `${nn} - ${title} - <onderwerp> - JJJJ-MM-DD`;
}

export type WwftRiskGroup = 'integriteit' | 'organisatie' | 'geografisch' | 'verlagend';

export interface WwftRiskFactor {
  code: string;
  group: WwftRiskGroup;
  label: string;
  weight: 'hoog' | 'middel' | 'verlagend';
  description?: string;
}

export const WWFT_RISK_GROUPS: { key: WwftRiskGroup; label: string }[] = [
  { key: 'integriteit', label: 'Integriteitsrisico\u2019s' },
  { key: 'organisatie', label: 'Organisatie en activiteiten' },
  { key: 'geografisch', label: 'Geografische factoren' },
  { key: 'verlagend', label: 'Omstandigheden die het risico verlagen' },
];

/** Groepering per risicofactorcode voor de weergave in de UI. */
const WWFT_RISK_GROUP_BY_CODE: Record<string, WwftRiskGroup> = {
  pep: 'integriteit',
  sanctie: 'integriteit',
  adverse: 'integriteit',
  toezichthouder: 'integriteit',
  sector: 'organisatie',
  complex: 'organisatie',
  offshore: 'organisatie',
  geldintensief: 'organisatie',
  grensoverschrijdend: 'organisatie',
  hoogrisicoland: 'geografisch',
  'niet-eu': 'geografisch',
  beursgenoteerd: 'verlagend',
  overheidsinstantie: 'verlagend',
  eenvoudige_structuur: 'verlagend',
};

/** Impact (domein) → legacy gewicht voor weergave en suggestie. */
const WWFT_WEIGHT_BY_IMPACT: Record<string, WwftRiskFactor['weight']> = {
  HIGHER: 'hoog',
  NEUTRAL: 'middel',
  LOWER: 'verlagend',
};

/**
 * Risicofactoren afgeleid van RiskFactorRegistry (één bron van waarheid).
 * Groepering en gewicht blijven identiek aan de historische weergave.
 */
export const WWFT_RISK_FACTORS: WwftRiskFactor[] = RiskFactorRegistry.getAll().map((f) => ({
  code: f.code,
  group: WWFT_RISK_GROUP_BY_CODE[f.code] ?? 'organisatie',
  label: f.label,
  weight: WWFT_WEIGHT_BY_IMPACT[f.impact] ?? 'middel',
  description: f.description ?? f.label,
}));

export const WWFT_STATUS_LABELS: Record<WwftDossierStatus, { label: string; cls: string }> = {
  nieuw: { label: 'Nieuw', cls: 'w-status-nieuw' },
  in_onderzoek: { label: 'In onderzoek', cls: 'w-status-onderzoek' },
  goedgekeurd: { label: 'Goedgekeurd', cls: 'w-status-goedgekeurd' },
  geweigerd: { label: 'Geweigerd', cls: 'w-status-geweigerd' },
  verlopen: { label: 'Verlopen', cls: 'w-status-verlopen' },
  herbeoordeling: { label: 'Herbeoordeling', cls: 'w-status-herbeoordeling' },
};

export const WWFT_RISK_LABELS: Record<WwftRiskClass, { label: string; cls: string }> = {
  laag: { label: 'Laag', cls: 'w-risk-laag' },
  standaard: { label: 'Standaard', cls: 'w-risk-standaard' },
  hoog: { label: 'Hoog', cls: 'w-risk-hoog' },
};

/**
 * Een dossier kan zonder risicoklasse bestaan (de server accepteert een lege
 * klasse; dan blijft de jaarlijkse reviewtermijn gelden). De lijst mag daar
 * niet op klappen, dus niet-beoordeeld dossiers krijgen een eigen badge.
 */
export function wwftRiskBadge(riskClass: string | null | undefined): { label: string; cls: string } {
  return WWFT_RISK_LABELS[(riskClass ?? '') as WwftRiskClass]
    ?? { label: 'Niet beoordeeld', cls: 'w-risk-onbekend' };
}

/**
 * Bereken de voorgestelde risicoklasse op basis van de aangevinkte
 * risico-indicatoren. Delegateert naar RiskAssessmentEngine (domeinregels).
 * PEP en adverse media verhogen het profiel niet automatisch: deze leiden
 * tot een verplichte maatregel (Art. 42 resp. intern beleid), niet tot
 * een hogere risicoklasse.
 */
export function suggestRiskClass(factors: string[]): WwftRiskClass {
  const byImpact = new Map<string, WwftRiskFactor['weight']>();
  for (const f of RiskFactorRegistry.getAll()) {
    byImpact.set(f.code, WWFT_WEIGHT_BY_IMPACT[f.impact] ?? 'middel');
  }
  const weighted = factors
    .map((code) => ({ code, weight: byImpact.get(code) ?? ('middel' as const) }))
    .filter((f) => WWFT_RISK_FACTORS.some((rf) => rf.code === f.code));
  const res = riskAssessmentEngine.assess(weighted);
  const toClass: Record<string, WwftRiskClass> = {
    LOW: 'laag',
    STANDARD: 'standaard',
    HIGH: 'hoog',
    UNDETERMINED: 'standaard',
  };
  return toClass[res.profile];
}

export function riskFactorByCode(code: string): WwftRiskFactor | undefined {
  return WWFT_RISK_FACTORS.find((f) => f.code === code);
}

/**
 * Toepasselijk wettelijk regime + regelset voor een beoordelingsdatum.
 * Centraal geregeld via RulesetEngine; geen hardcoded artikelen in de UI.
 */
export interface WwftRegulatoryContext {
  framework: 'WWFT' | 'AMLR';
  rulesetVersion: string;
  applicableArticles: string[];
  amlrEffectiveDate: string;
  pendingReviews: string[];
  transitionRuleVersion?: string;
}

export function regulatoryContextFor(assessmentDate?: string): WwftRegulatoryContext {
  const date = assessmentDate ?? new Date().toISOString().slice(0, 10);
  const { context, pendingReviews } = rulesetEngine.createRegulatoryContext(date);
  return {
    framework: context.framework,
    rulesetVersion: context.applicableRulesetVersion,
    applicableArticles: context.applicableArticles,
    amlrEffectiveDate: rulesetEngine.getAmlrEffectiveDate(),
    pendingReviews,
    transitionRuleVersion: context.transitionRuleVersion,
  };
}

export async function fetchWwftDossiers(
  status?: string,
  page = 1,
  pageSize = 50,
): Promise<{ data: WwftDossier[]; pagination: { page: number; page_size: number; total: number; total_pages: number } }> {
  const params = new URLSearchParams({ action: 'list' });
  if (status) params.set('status', status);
  params.set('page', String(page));
  params.set('page_size', String(pageSize));
  const res = await apiRequest<{ data: WwftDossier[]; pagination: { page: number; page_size: number; total: number; total_pages: number } }>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data || { data: [], pagination: { page: 1, page_size: 50, total: 0, total_pages: 0 } };
}

export async function fetchWwftClients(): Promise<WwftClient[]> {
  const params = new URLSearchParams({ action: 'clients' });
  const res = await apiRequest<WwftClient[]>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
}

export async function fetchWwftUsers(): Promise<Array<{ id: number; name: string }>> {
  const params = new URLSearchParams({ action: 'users' });
  const res = await apiRequest<Array<{ id: number; name: string }>>('GET', `${API_BASE}/api/wwft.php?${params.toString()}`);
  return res.data || [];
}

export interface WwftSimplicateInfo {
  kvk_number: string | null;
  legal_form: string | null;
}

/** Haal KvK-nummer en rechtsvorm van een klant uit Simplicate (voor invullen bij aanmaken). */
export async function fetchWwftSimplicateInfo(
  clientId: number,
): Promise<WwftSimplicateInfo> {
  const params = new URLSearchParams({ action: 'simplicate', client_id: String(clientId) });
  const res = await apiRequest<WwftSimplicateInfo>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data ?? { kvk_number: null, legal_form: null };
}

export async function fetchWwftDossier(id: number): Promise<WwftDossierDetail | null> {
  const params = new URLSearchParams({ action: 'detail', id: String(id) });
  const res = await apiRequest<WwftDossierDetail | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return res.data ?? null;
}

export async function createWwftDossier(
  clientId: number,
  prefill?: { kvk_number?: string | null; legal_form?: string | null },
): Promise<number | null> {
  const body: Record<string, unknown> = { action: 'create', client_id: clientId };
  if (prefill) {
    const kvk = prefill.kvk_number?.trim() ?? '';
    const legalForm = prefill.legal_form?.trim() ?? '';
    if (kvk !== '') body.kvk_number = kvk;
    if (legalForm !== '') body.legal_form = legalForm;
  }
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, body);
  return res.data?.id ?? null;
}

export interface WwftDossierPayload {
  dossier_status?: WwftDossierStatus;
  risk_class?: WwftRiskClass;
  risk_override?: boolean;
  risk_reason?: string | null;
  risk_factors?: string[];
  kvk_number?: string | null;
  legal_form?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  next_review_date?: string | null;
  last_review_date?: string | null;
  relationship_ended_at?: string | null;
  relationship_refused_at?: string | null;
  handler_id?: number | null;
  reviewer_id?: number | null;
  steps?: WwftStep[];
}

export async function updateWwftDossier(
  id: number,
  payload: WwftDossierPayload,
): Promise<void> {
  await apiRequest('PUT', `${API_BASE}/api/wwft.php?id=${id}`, payload as Record<string, unknown>);
}

export async function deleteWwftDossier(id: number): Promise<void> {
  await apiRequest('DELETE', `${API_BASE}/api/wwft.php?id=${id}`);
}

export async function saveWwftScreeningFindings(
  dossierId: number,
  findings: WwftScreeningFinding[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'screening_findings',
    dossier_id: dossierId,
    findings,
  });
}

export async function saveWwftCddFailures(
  dossierId: number,
  failures: WwftCddFailure[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'cdd_failures',
    dossier_id: dossierId,
    failures,
  });
}

export async function saveWwftMandatoryMeasures(
  dossierId: number,
  measures: WwftMandatoryMeasure[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'mandatory_measures',
    dossier_id: dossierId,
    measures,
  });
}

export async function approveWwftSeniorMeasure(
  dossierId: number,
  measureId: string,
  approvalNote: string,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'senior_approval',
    dossier_id: dossierId,
    measure_id: measureId,
    approval_note: approvalNote,
  });
}

/**
 * Vervangt de volledige lijst van geïdentificeerde natuurlijke personen. Dit is
 * een vervangende opslag: de lijst die hierbij hoort, is daarna de lijst van
 * het dossier. `personKey` van een bestaande registratie blijft ongewijzigd
 * meegestuurd, zodat de vastgelegde identificator behouden blijft.
 */
export async function saveWwftIdentityVerifications(
  dossierId: number,
  persons: WwftIdentityVerification[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'identity_verifications',
    dossier_id: dossierId,
    persons: persons.map((person) => {
      // documentExpired is een afgeleid veld van de server en wordt nooit
      // meegestuurd; anders zou de client de vastlegging kunnen overschrijven
      // met een eigen berekening. Idem sourceForm/sourceFormVersion: het
      // bronformulier is server-canoniek, net als identifiedBy.
      const {
        documentExpired: _ignored,
        id: _ignoredId,
        identifiedBy: _ignoredBy,
        sourceForm: _ignoredForm,
        sourceFormVersion: _ignoredFormVersion,
        ...rest
      } = person;
      return rest;
    }),
  });
}

export interface WwftRiskFactorRecord {
  factorId: string;
  category: string;
  code: string;
  label: string;
  description?: string;
  impact: string;
  value?: unknown;
  source?: string;
  assessedBy?: number;
  legalBasis?: string;
  version?: string;
}

/** Sla risicofactoren op in de registry-backed wwft_risk_factors-tabel (volledige vervanger). */
export async function saveWwftRiskFactors(
  dossierId: number,
  factors: WwftRiskFactorRecord[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'risk_factors',
    dossier_id: dossierId,
    factors,
  });
}

export async function fetchWwftOsrResearch(
  dossierId: number,
): Promise<{ research: WwftOsrResearch | null; hits: WwftOsrHit[] }> {
  const params = new URLSearchParams({
    action: 'open_source_research',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<{ research?: Record<string, unknown> | null; hits?: Array<Record<string, unknown>> } | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const data = res.data ?? {};
  const research = data.research;
  const hits = Array.isArray(data.hits) ? data.hits : [];
  return {
    research:
      research && typeof research === 'object'
        ? {
            id: research.id == null ? undefined : Number(research.id),
            dossierId: Number(research.dossier_id ?? 0),
            status: String(research.status ?? 'NOT_STARTED') as WwftOsrResearch['status'],
            nextSearchAt: research.next_search_at == null ? null : String(research.next_search_at),
            lastRunAt: research.last_run_at == null ? null : String(research.last_run_at),
            lastRunBy: research.last_run_by == null ? null : String(research.last_run_by),
            reviewedBy: research.reviewed_by == null ? null : Number(research.reviewed_by),
            reviewedAt: research.reviewed_at == null ? null : String(research.reviewed_at),
            hits: [],
          }
        : null,
    hits: hits
      .map(normalizeOsrHit)
      .filter((h): h is WwftOsrHit => h !== null),
  };
}

function normalizeOsrHit(row: Record<string, unknown>): WwftOsrHit | null {
  const id = row.id == null ? undefined : Number(row.id);
  const category = String(row.category ?? '');
  const validCategories = new Set(['identiteit', 'financieel', 'strafrechtelijk', 'insolventie', 'toezicht', 'internationaal']);
  const validSubjectTypes = new Set(['CLIENT', 'UBO', 'AUTHORIZED_PERSON']);
  const validOutcome = new Set(['PENDING', 'CLEAR', 'INCONCLUSIVE', 'HIT']);
  if (!validCategories.has(category)) return null;
  if (!validSubjectTypes.has(String(row.subject_type ?? ''))) return null;
  if (!validOutcome.has(String(row.outcome ?? 'PENDING'))) return null;
  return {
    id,
    dossierId: Number(row.dossier_id ?? 0),
    subjectType: String(row.subject_type ?? '') as WwftOsrHit['subjectType'],
    subjectId: String(row.subject_id ?? ''),
    subjectLabel: String(row.subject_label ?? ''),
    category: category as WwftOsrHit['category'],
    query: String(row.query ?? ''),
    sourceName: String(row.source_name ?? ''),
    url: row.url == null ? null : String(row.url),
    title: row.title == null ? null : String(row.title),
    foundAt: row.found_at == null ? null : String(row.found_at),
    foundByName: '',
    identityMatch: (row.identity_match ?? '') as WwftOsrHit['identityMatch'],
    sourceType: (row.source_type ?? '') as WwftOsrHit['sourceType'],
    sourceReliability: (row.source_reliability ?? '') as WwftOsrHit['sourceReliability'],
    wwftRelevance: (row.wwft_relevance ?? '') as WwftOsrHit['wwftRelevance'],
    relevanceNote: row.relevance_note == null ? null : String(row.relevance_note),
    riskFactorCategory: (row.risk_factor_category ?? '') as WwftOsrHit['riskFactorCategory'],
    outcome: (row.outcome ?? 'PENDING') as WwftOsrHit['outcome'],
    confirmedBy: row.confirmed_by == null ? null : Number(row.confirmed_by),
    confirmedAt: row.confirmed_at == null ? null : String(row.confirmed_at),
  };
}

export async function saveWwftOsrResearch(
  dossierId: number,
  status: WwftOsrResearch['status'],
  nextSearchAt: string | null,
  logEntry?: Record<string, unknown>,
): Promise<number> {
  const body: Record<string, unknown> = {
    action: 'open_source_research',
    dossier_id: dossierId,
    status,
    nextSearchAt,
  };
  if (logEntry) body.logEntry = logEntry;
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, body);
  return Number(res.data?.id ?? 0);
}

export async function saveWwftOsrHit(
  dossierId: number,
  hit: WwftOsrHit,
): Promise<number> {
  const res = await apiRequest<{ id?: number }>('POST', `${API_BASE}/api/wwft.php`, {
    action: 'osr_hits',
    dossier_id: dossierId,
    hit,
  });
  return Number(res.data?.id ?? 0);
}

export async function reviewWwftOsrHit(
  dossierId: number,
  hitId: number,
  outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT',
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'osr_review',
    dossier_id: dossierId,
    hit_id: hitId,
    outcome,
  });
}

export async function saveWwftSuspicions(
  dossierId: number,
  suspicions: WwftSuspicion[],
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'suspicions',
    dossier_id: dossierId,
    suspicions,
  });
}

export async function fetchWwftSuspicions(
  dossierId: number,
): Promise<WwftSuspicion[]> {
  const params = new URLSearchParams({
    action: 'suspicions',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Array<Record<string, unknown>> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!Array.isArray(res.data)) return [];
  return res.data.map((row) => ({
    suspicionId: String(row.suspicion_id ?? ''),
    type: String(row.type ?? ''),
    description: '',
    status: String(row.status ?? ''),
    strReportedAt: String(row.str_reported_at ?? ''),
    strReference: String(row.str_reference ?? ''),
    legalBasis: String(row.legal_basis ?? ''),
  }));
}

export async function saveWwftUboStructure(
  dossierId: number,
  structure: WwftStoredUboStructure,
  clientId?: number,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'ubo_structure',
    dossier_id: dossierId,
    client_id: clientId ?? 0,
    nodes: structure.nodes ?? [],
    edges: structure.edges ?? [],
    rootNodeId: structure.rootNodeId ?? '',
    assessment: structure.assessment,
  });
}

/** Haal de opgeslagen UBO-structuur op; null wanneer er nog geen structuur is vastgelegd. */
export async function fetchWwftUboStructure(
  dossierId: number,
): Promise<WwftStoredUboStructure | null> {
  const params = new URLSearchParams({
    action: 'ubo_structure',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Record<string, unknown> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  const raw = res.data;
  if (!raw || typeof raw !== 'object') return null;
  const nodes = (raw.nodes_json as WwftUboNode[] | undefined) ?? [];
  const edges = (raw.edges_json as WwftUboEdge[] | undefined) ?? [];
  const determinationStatus = raw.determination_status as string | undefined;
  return {
    nodes: Array.isArray(nodes) ? nodes : [],
    edges: Array.isArray(edges) ? edges : [],
    rootNodeId: (raw.root_node_id as string | undefined) ?? '',
    ...(determinationStatus ? { determinationStatus } : {}),
  };
}

/** Haal screening-bevindingen op. */
export async function fetchWwftScreeningFindings(
  dossierId: number,
): Promise<WwftScreeningFinding[]> {
  const params = new URLSearchParams({
    action: 'screening_findings',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<Array<Record<string, unknown>> | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!Array.isArray(res.data)) return [];
  return res.data.map((row) => ({
    findingId: String(row.finding_id ?? ''),
    type: String(row.type ?? ''),
    status: String(row.status ?? ''),
    details: String(row.details ?? ''),
    source: String(row.source ?? ''),
    screenedAt: String(row.screened_at ?? ''),
    screenedBy: Number(row.screened_by ?? 0) || undefined,
    referenceId: row.reference_id == null ? null : String(row.reference_id),
    reviewedAt: String(row.reviewed_at ?? ''),
    reviewedBy: Number(row.reviewed_by ?? 0) || undefined,
    resolution: String(row.resolution ?? ''),
    regulatorySource: String(row.regulatory_source ?? ''),
    legalBasis: String(row.legal_basis ?? ''),
  }));
}

/** Haal CDD-failures op. */
export async function fetchWwftCddFailures(
  dossierId: number,
): Promise<WwftCddFailure[]> {
  const params = new URLSearchParams({
    action: 'cdd_failures',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftCddFailure[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Haal de vastgelegde identificatie en verificatie op. */
export async function fetchWwftIdentityVerifications(
  dossierId: number,
): Promise<WwftIdentityVerification[]> {
  const params = new URLSearchParams({
    action: 'identity_verifications',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftIdentityVerification[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Haal verplichte maatregelen op. */
export async function fetchWwftMandatoryMeasures(
  dossierId: number,
): Promise<WwftMandatoryMeasure[]> {
  const params = new URLSearchParams({
    action: 'mandatory_measures',
    dossier_id: String(dossierId),
  });
  const res = await apiRequest<WwftMandatoryMeasure[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

/** Audit trail entry. */
export interface WwftAuditTrailEntry {
  id: number;
  dossier_id: number | null;
  timestamp: string;
  user_id: number;
  action: string;
  entity: string;
  entity_id: string;
  field: string | null;
  old_value_json: unknown | null;
  new_value_json: unknown | null;
  source: string;
  regime: string;
  workflow_version: string;
  calculation_version: string | null;
  ip_address: string | null;
  user_agent: string | null;
}

/** Haal audit trail op. */
export async function fetchWwftAuditTrail(
  dossierId: number,
  limit = 50,
  offset = 0,
): Promise<WwftAuditTrailEntry[]> {
  const params = new URLSearchParams({
    action: 'audit_trail',
    dossier_id: String(dossierId),
    limit: String(limit),
    offset: String(offset),
  });
  const res = await apiRequest<WwftAuditTrailEntry[] | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  return Array.isArray(res.data) ? res.data : [];
}

export async function saveWwftRegulatoryContext(
  dossierId: number,
  context: WwftStoredRegulatoryContext,
): Promise<void> {
  await apiRequest('POST', `${API_BASE}/api/wwft.php`, {
    action: 'regulatory_context',
    dossier_id: dossierId,
    context: {
      // `framework` wordt bewust niet meegestuurd: de server leidt het
      // toepasselijke regime af uit `assessmentDate` (grensdatum 2027-07-10).
      // Een clientwaarde zou de enige bron van waarheid kunnen ondermijnen.
      assessmentDate: context.assessmentDate ?? new Date().toISOString().slice(0, 10),
      applicableRulesetVersion: context.applicableRulesetVersion ?? null,
      applicableArticles: context.applicableArticles ?? [],
      regulatoryContext: context,
    },
  });
}

/** Openbaar event na het opslaan of verwijderen van een dossier. */
export function notifyWwftChanged(): void {
  window.dispatchEvent(new CustomEvent('wwft-dossiers-updated'));
}

/**
 * Bewaartermijn-overzicht (F7). Alleen voor beheerders beschikbaar; de API
 * weigert de actie voor andere rollen. Read-only: het overzicht meldt welke
 * termijnen verstreken zijn, maar verwijdert of anonymiseert niets.
 */
export async function fetchWwftRetentionOverview(): Promise<WwftRetentionOverview | null> {
  const params = new URLSearchParams({ action: 'retention_overview' });
  const res = await apiRequest<WwftRetentionOverview | null | undefined>(
    'GET',
    `${API_BASE}/api/wwft.php?${params.toString()}`,
  );
  if (!res.data) return null;
  const raw = res.data;
  const dossiers = Array.isArray(raw.dossiers) ? raw.dossiers : [];
  return {
    policy_years: Number(raw.policy_years ?? 0),
    total: Number(raw.total ?? dossiers.length),
    eligible: Number(raw.eligible ?? 0),
    overdue: Number(raw.overdue ?? 0),
    dossiers: dossiers.map((row) => ({
      dossier_id: Number(row.dossier_id ?? 0),
      client_name: String(row.client_name ?? ''),
      dossier_status: String(row.dossier_status ?? ''),
      risk_class: String(row.risk_class ?? ''),
      handler_id: row.handler_id == null ? null : Number(row.handler_id),
      next_review_date: row.next_review_date == null ? null : String(row.next_review_date),
      base_date: row.base_date == null ? null : String(row.base_date),
      basis: (row.basis ?? null) as WwftRetentionOverview['dossiers'][number]['basis'],
      retention_until: row.retention_until == null ? null : String(row.retention_until),
      eligible: Boolean(row.eligible),
      overdue: Boolean(row.overdue),
      days_remaining: row.days_remaining == null ? null : Number(row.days_remaining),
    })),
  };
}

/**
 * Initialiseer de WWFT/AMLR-view. Idempotent: bij een herhaald bezoek
 * wordt het component niet opnieuw toegevoegd.
 */
export function initWwft(): void {
  const view = document.getElementById('view-wwft');
  if (!view || view.querySelector('kc-wwft-overview')) return;
  const host = view.querySelector<HTMLElement>('#wwft-host') ?? view;
  host.appendChild(document.createElement('kc-wwft-overview'));
}
