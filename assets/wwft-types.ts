/**
 * Het WWFT/AMLR-domeinmodel: alle types en interfaces van een dossier, de
 * bijbehorende bevindingen, de UBO-structuur en de workflow-snapshot.
 */
import type { DossierTeam } from './wwft-domain.js';

export type WwftDossierStatus =
  | 'nieuw'
  | 'in_onderzoek'
  | 'goedgekeurd'
  | 'geweigerd'
  | 'verlopen'
  | 'herbeoordeling';

export type WwftRiskClass = 'laag' | 'normaal' | 'hoog';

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
  /** Bevestiging dat de risico-indicatoren zijn nagelopen zonder treffers. */
  risk_indicators_reviewed: boolean;
  kvk_number?: string | null;
  legal_form?: string | null;
  /** Wettelijke minimumgegevens (art. 33 lid 2); alleen van toepassing bij een rechtspersoon. */
  statutory_name?: string | null;
  trade_name?: string | null;
  entity_address_line?: string | null;
  entity_postal_code?: string | null;
  entity_city?: string | null;
  entity_country?: string | null;
  seat_country?: string | null;
  /** Waar de entiteitsgegevens vandaan kwamen. */
  entity_data_source?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  /** Acceptatiebeslissing: apart van de risicoklasse, want "onacceptabel" is een besluit, geen risiconiveau. */
  acceptance_decision?: 'accepteren' | 'accepteren_met_maatregelen' | 'weigeren' | 'beeindigen' | null;
  /** Vorm van het cliëntenonderzoek (art. 3/6/8); expliciet vastgelegd met motivering. */
  cdd_form?: 'standaard' | 'vereenvoudigd' | 'verscherpt' | null;
  cdd_form_reason?: string | null;
  /**
   * Cliëntenonderzoek (deels) door een derde: uitbesteed of overgenomen
   * (reliance). Null betekent: volledig zelf uitgevoerd. De
   * eindverantwoordelijkheid blijft altijd bij het kantoor.
   */
  cdd_third_party?: WwftThirdPartyCdd | null;
  next_review_date?: string | null;
  /** Laatste vastgelegde actualisatie; anker voor de afgeleide reviewtermijn. */
  last_review_date?: string | null;
  /** Waarom is geactualiseerd; zonder reden is een actualisatie niet toetsbaar. */
  last_review_reason?: string | null;
  relationship_ended_at?: string | null;
  relationship_refused_at?: string | null;
  /**
   * Cliëntinformatie (art. 34a): wanneer en hoe de cliënt is geïnformeerd.
   * Soft requirement: ontbreken toont een signaal, maar blokkeert de
   * goedkeuring niet.
   */
  client_informed_at?: string | null;
  client_info_method?: 'brief' | 'email' | 'mondeling' | 'anders' | null;
  regime?: 'WWFT' | 'AMLR';
  regime_effective_date?: string | null;
  applicable_ruleset_version?: string | null;
  created_at: string;
  updated_at: string;
  handler_id?: number | null;
  reviewer_id?: number | null;
  steps_total?: number;
  steps_done?: number;
  /** OSR-bevindingen in dit dossier die nog bevestigd moeten worden. */
  osr_pending?: number;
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

/**
 * Cliëntenonderzoek (deels) door een derde. `outsourcing`: het kantoor besteedt
 * de uitvoering uit maar blijft verantwoordelijk; `reliance`: het kantoor
 * steunt op onderzoek van een derde-instelling. In beide gevallen blijft de
 * eindverantwoordelijkheid bij het kantoor en is de motivering verplicht.
 */
export interface WwftThirdPartyCdd {
  type: 'outsourcing' | 'reliance';
  /** Welke instelling het (deel)onderzoek uitvoerde of aanleverde. */
  institution: string;
  /** Wanneer (YYYY-MM-DD). */
  date: string;
  /** Waarom op deze derde wordt gesteund. */
  motivation: string;
  /** Intern verantwoordelijke medewerker; null betekent geen. */
  responsibleId: number | null;
}

export interface WwftSuspicion {
  suspicionId?: string;
  type: string;
  /** Aanleiding: ook een mislukt onderzoek of beëindigde relatie (subjectieve indicator). */
  trigger?: 'unusual_transaction' | 'failed_cdd' | 'relationship_ended' | 'other';
  linkedFailureId?: string | null;
  linkedFindingId?: string | null;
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
  role?: 'DIRECTOR' | 'PARTNER' | 'OTHER';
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
  interest?: 'SHAREHOLDING' | 'VOTING' | 'ECONOMIC' | 'ENTITLEMENT' | 'FACTUAL';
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

/**
 * UBO-registercontrole (art. 4 lid 2, 10c Wwft): of het register is geraadpleegd,
 * met welke uitkomst, en bij een discrepantie of is teruggemeld aan de KvK.
 */
export interface WwftUboRegisterCheck {
  id?: number;
  checked_at?: string | null;
  checked_by?: number | null;
  method?: 'raadpleging' | 'uittreksel' | 'bevestigingsbrief' | null;
  source?: string | null;
  outcome?: 'match' | 'no_registration' | 'discrepancy' | null;
  discrepancy_details?: string | null;
  reported_to_kvk_at?: string | null;
  kvk_reference?: string | null;
  notes?: string | null;
}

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
  /**
   * Identificaties op afstand (fase 3.2, P2-2). Alleen toegestaan bij laag of
   * normaal risico; stijgt het risico naar hoog, dan toont de UI een signaal
   * (geen blokkade).
   */
  remote_identifications?: Array<{ person_key: string; full_name: string }>;
  /**
   * Openstaande OSR-bevindingen (te beoordelen/onbeslist) als signaal; geen
   * blokkade. Plus of de heronderzoek-datum is verstreken.
   */
  open_osr_hits?: Array<{ id: number; subject_label: string; outcome: string }>;
  osr_review_due?: boolean;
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
  /**
   * UBO-registercontrole (art. 4 lid 2, 10c Wwft). Null als er nog geen controle is
   * vastgelegd; voor een rechtspersoon blokkeert dat de goedkeuring.
   */
  ubo_register?: WwftUboRegisterCheck | null;
  /** Aantal vastgelegde monitoringsignalen; de lijst zelf via fetchWwftMonitoringSignals. */
  monitoring_signals_count?: number;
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
  /**
   * Wijze van identificatie (fase 3.2, P2-2): in persoon, op afstand of
   * overgenomen van een derde. Null betekent: niet vastgelegd. Afstand mag
   * alleen bij laag of normaal risico; overname vereist een reden.
   */
  identificationMode?: 'in_person' | 'remote' | 'taken_over' | null;
  /** Reden van overname; verplicht bij `taken_over`. */
  modeReason?: string | null;
  /** Bronformulier en versie; server-canoniek en niet door de client te sturen. */
  sourceForm?: string;
  sourceFormVersion?: string | null;
  /** Verplicht door de server; de gate telt vanaf deze datum. */
  identifiedAt: string | null;
  identifiedBy?: number | null;
}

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
  /**
   * Verwijzing naar het vastgestelde bewaarbeleid; null als er geen
   * verwijzing is vastgelegd. Alleen informatief in het overzicht.
   */
  policy_reference?: string | null;
}

/**
 * Omvang van een bewaartermijn-purge (POST action=retention_purge). Alleen
 * aantallen, nooit inhoud: de server verwijdert rijen en maakt kolommen leeg,
 * maar het dossier, de meldreferenties, de audit trail en het purge-logboek
 * blijven bewaard.
 */
export interface WwftPurgeScope {
  dossier_id: number;
  retention_until: string;
  policy_years: number;
  basis: 'relationship_ended_at' | 'relationship_refused_at' | null;
  /** Te verwijderen rijen per dossiertabel. */
  tables: Record<string, number>;
  /** Meldingen waarvan alleen de beschrijving wordt leeggemaakt. */
  suspicions_anonymized: number;
  /** Dossierkolommen die op NULL worden gezet. */
  dossier_columns_cleared: string[];
}

/** Antwoord op POST action=retention_purge (dry-run of echte purge). */
export interface WwftPurgeResult {
  dry_run: boolean;
  purged: boolean;
  purge_id: number | null;
  scope: WwftPurgeScope;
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
  description?: string;
  amlr?: string;
  /** Label boven het vrije "wat is er gevonden" veld; valt terug op "Extra gegevens". */
  extraLabel?: string;
  /** Invulvoorbeeld dat verduidelijkt wat het veld voor deze stap oplevert. */
  extraPlaceholder?: string;
}

export type WwftRiskGroup = 'integriteit' | 'organisatie' | 'geografisch' | 'verlagend';

export interface WwftRiskFactor {
  code: string;
  group: WwftRiskGroup;
  label: string;
  weight: 'hoog' | 'middel' | 'verlagend';
  description?: string;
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

export interface WwftSimplicateInfo {
  kvk_number: string | null;
  legal_form: string | null;
  /** Statutaire naam (alleen organisaties, niet bij eenmanszaak). */
  statutory_name: string | null;
  /** Handelsnaam (alleen organisaties). */
  trade_name: string | null;
  /** Eén adresregel uit straat, huisnummer en toevoeging. */
  entity_address_line: string | null;
  entity_postal_code: string | null;
  entity_city: string | null;
  /** Nederlandse landnaam (uit de ISO-code van Simplicate). */
  entity_country: string | null;
}

export interface WwftDossierPayload {
  dossier_status?: WwftDossierStatus;
  risk_class?: WwftRiskClass;
  risk_override?: boolean;
  risk_reason?: string | null;
  risk_factors?: string[];
  risk_indicators_reviewed?: boolean;
  kvk_number?: string | null;
  legal_form?: string | null;
  statutory_name?: string | null;
  trade_name?: string | null;
  entity_address_line?: string | null;
  entity_postal_code?: string | null;
  entity_city?: string | null;
  entity_country?: string | null;
  seat_country?: string | null;
  entity_data_source?: string | null;
  purpose?: string | null;
  conclusion?: string | null;
  decision?: string | null;
  acceptance_decision?: 'accepteren' | 'accepteren_met_maatregelen' | 'weigeren' | 'beeindigen' | null;
  cdd_form?: 'standaard' | 'vereenvoudigd' | 'verscherpt' | null;
  cdd_form_reason?: string | null;
  cdd_third_party?: WwftThirdPartyCdd | null;
  next_review_date?: string | null;
  last_review_date?: string | null;
  /** Waarom is geactualiseerd; zonder reden is een actualisatie niet toetsbaar. */
  last_review_reason?: string | null;
  relationship_ended_at?: string | null;
  relationship_refused_at?: string | null;
  client_informed_at?: string | null;
  client_info_method?: 'brief' | 'email' | 'mondeling' | 'anders' | null;
  handler_id?: number | null;
  reviewer_id?: number | null;
  steps?: WwftStep[];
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

/** Audit trail entry. */
export interface WwftAuditTrailEntry {
  id: number;
  dossier_id: number | null;
  timestamp: string;
  user_id: number;
  /** Naam van de uitvoerder (server-JOIN); null bij systeemacties en verwijderde gebruikers. */
  user_name?: string | null;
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

/**
 * Kantoorbrede compliance-instellingen: één keer per kantoor ingesteld en
 * beheerd door de rol `beheerder`. Vervangt de dode `OfficeComplianceSettings`
 * uit `wwft-domain.ts`, waar `retentionYears` nog ontbrak.
 */
export interface WwftOfficeCompliance {
  /** Verplicht een tweede beoordeling bij risicoklasse hoog. */
  requireSecondReviewForHigh: boolean;
  /** Standaard-reviewer voor hoog-risicodossiers; null betekent: geen. */
  defaultReviewerId: number | null;
  /** Bewaartermijn in jaren, vanaf het einde van de cliëntrelatie. */
  retentionYears: number;
/** Ondergrens van `retentionYears`, meegeleverd door de server. */
  retentionYearsMin: number;
  /** Bovengrens van `retentionYears`, meegeleverd door de server. */
  retentionYearsMax: number;
  /**
   * Verwijzing naar het vastgestelde bewaarbeleid (vrije tekst); null als er
   * geen verwijzing is vastgelegd.
   */
  retentionPolicyReference: string | null;
  /** Dagelijks beleidsbepaler (art. 2d lid 1): naam, functie en sinds wanneer. */
  dailyPolicymaker: { name: string | null; position: string | null; since: string | null };
  /** Compliancefunctie (art. 2d lid 2): wie, beschikbare tijd en bevoegdheid. */
  complianceOfficer: { name: string | null; timeAvailable: string | null; authority: string | null };
  /** Auditfunctie (art. 2d lid 4): onafhankelijke controleur en controlemomenten. */
  auditFunction: { auditor: string | null; lastReviewAt: string | null; nextReviewAt: string | null; reportReference: string | null };
  /** Intern meldpunt / klokkenluiders (art. 20a): waar belegd en procedureverwijzing. */
  whistleblowing: { contact: string | null; procedureRef: string | null };
  /** Sanctiescreening als gedateerd proces: laatste screening, reikwijdte, uitslag. */
  sanctionsScreening: { lastScreenedAt: string | null; scope: string | null; result: string | null };
}

/**
 * Opleiding, doorlichting en VOG-status per medewerker (fase 4). Alles
 * optioneel; een ontbrekende rij betekent: niets vastgelegd.
 */
export interface WwftStaffCompliance {
  userId: number;
  userName?: string | null;
  trainingTopic: string | null;
  trainingAt: string | null;
  screenedAt: string | null;
  screeningResult: string | null;
  vogValidUntil: string | null;
}

/**
 * Eén versie van de kantoorbrede risicoanalyse (KRA) of het schriftelijke
 * risicobeleid (Wwft art. 2b/2c). Versies worden toegevoegd, niet vervangen.
 */
export interface WwftOfficeDocument {
  id: number;
  doc_type: 'risk_assessment' | 'policy';
  version: string;
  title: string;
  summary: string | null;
  approved_by: number | null;
  approved_at: string | null;
  effective_date: string | null;
  review_due_date: string | null;
  evidence_reference: string | null;
  created_at: string | null;
  /** Nieuwste versie van dit type. */
  is_current: boolean;
  /** De reviewdatum is verstreken; signaal, geen blokkade. */
  is_overdue: boolean;
}

/**
 * Eén monitoringsignaal (art. 3 lid 10/11): wat is waargenomen, wat is ermee
 * gedaan en door wie. Signalen worden toegevoegd, niet vervangen.
 */
export interface WwftMonitoringSignal {
  id?: number;
  signal_date?: string | null;
  type?: string | null;
  description?: string | null;
  /** Vervolgactie. Heet zo omdat `action` de dispatch-sleutel van de API is. */
  follow_up?: string | null;
  recorded_by?: number | null;
}
