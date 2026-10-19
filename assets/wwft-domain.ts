/**
 * WWFT/AMLR Domain Model — Juridisch gecorrigeerd conform AMLR 2024/1624
 * Alleen VERIFIED regels uit de juridische matrix zijn geïmplementeerd.
 * Openstaande juridische vragen zijn gemodelleerd als PENDING_LEGAL_REVIEW.
 */

// ============================================
// REGULATORY CONTEXT
// ============================================

export type RegulatoryFramework = 'WWFT' | 'AMLR';

export interface RegulatoryContext {
  assessmentDate: string;                    // ISO date van de beoordeling
  framework: 'WWFT' | 'AMLR';
  applicableRulesetVersion: string;          // bv. 'AMLR-2024.1' of 'WWFT-2023'
  transitionRuleVersion?: string;            // voor overgangsdossiers
  applicableArticles: string[];              // bv. ['AMLR_ART_19', 'AMLR_ART_20', 'AMLR_ART_22', 'AMLR_ART_26']
}

export interface LegalArticle {
  id: string;                         // bv. 'AMLR_ART_22'
  regime: 'WWFT' | 'AMLR';
  articleNumber: string;              // 'Art. 22'
  title: string;
  description: string;
  effectiveFrom: string;
  effectiveUntil?: string;
  status: 'VERIFIED' | 'ASSUMPTION' | 'UNVERIFIED' | 'NOT_APPLICABLE' | 'NOT_YET_EFFECTIVE' | 'PENDING_LEGAL_REVIEW';
  sourceUrl: string;
  lastVerifiedAt: string;
  verifiedBy: string;
}

export interface RegulatoryContextConfig {
  currentFramework: RegulatoryFramework;
  amlrEffectiveDate: string;           // '2027-07-10'
  rulesets: Map<string, LegalArticle[]>; // framework + version -> artikelen
  pendingLegalReviews: string[];       // lijst van PENDING_LEGAL_REVIEW topics
}

// ============================================
// DOSSIER TEAM & KANTOORPROCEDURE
// ============================================

/**
 * Simpele teamstructuur voor een dossier.
 * handlerId = wie het dossier maakt/bewerkt (verplicht).
 * reviewerId = optionele tweede beoordelaar (alleen bij HIGH/complex of kantoorprocedure).
 */
export interface DossierTeam {
  handlerId: number;
  reviewerId?: number;
}

// ============================================
// RISICOFACTOREN
// ============================================

export interface RiskFactor {
  factorId: string;
  category: RiskCategory;
  code: string;
  label: string;
  description: string;
  impact: RiskImpact;
  value: unknown;
  source: 'USER' | 'SCREENING' | 'SYNC' | 'MANUAL';
  assessedAt: string;
  assessedBy: number;
  legalBasis?: string;              // bv. 'AMLR Art. 42 lid 2'
  version: string;
}

// ============================================
// WETTELIJK VERPLICHTE MAATREGELEN (onafhankelijk van risicoprofiel)
// ============================================

export type MandatoryMeasureType = 
  | 'PEP_MEASURES'           
  | 'SANCTIONS_COMPLIANCE'   
  | 'CDD_IMPOSSIBLE'         
  | 'ENHANCED_CDD'           
  | 'THIRD_COUNTRY_MEASURES' 
  | 'CORRESPONDENT_BANKING'  
  | 'CRYPTO_ASSET_MEASURES';

export interface MandatoryMeasure {
  measureId: string;
  type: MandatoryMeasureType;
  legalBasis: string;                    // bv. 'AMLR Art. 42 lid 2'
  label: string;
  description: string;
  blocksCompletion: boolean;             // dossier kan niet worden afgerond
  prohibitsRelationship: boolean;        // relatie mag niet worden aangegaan/beëindigd
  requiresSeniorApproval: boolean;
  appliesToProfiles: ('LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED')[];
  requiredActions: string[];
  completed: boolean;
  completedAt?: string;
  completedBy?: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'WAIVED' | 'NOT_APPLICABLE';
}

// ============================================
// SCREENING BEVINDINGEN
// ============================================

export type ScreeningFindingType = 
  | 'PEP_MATCH' 
  | 'POTENTIAL_SANCTIONS_MATCH' 
  | 'CONFIRMED_SANCTIONS_MATCH' 
  | 'FALSE_POSITIVE_SANCTIONS' 
  | 'ADVERSE_MEDIA' 
  | 'WATCHLIST_MATCH' 
  | 'NEGATIVE_NEWS';

export type RegulatorySource = 'AMLR' | 'WET' | 'GUIDANCE' | 'INTERNAL_POLICY';

export interface ScreeningFinding {
  findingId: string;
  type: ScreeningFindingType;
  screenedAt: string;
  screenedBy: 'SYSTEM' | 'MANUAL' | 'THIRD_PARTY';
  status: 'NO_MATCH' | 'POTENTIAL_MATCH' | 'CONFIRMED_MATCH' | 'FALSE_POSITIVE' | 'REVIEW_REQUIRED';
  details: string;
  source: string;
  referenceId?: string;
  reviewedAt?: string;
  reviewedBy?: number;
  resolution?: 'CONFIRMED' | 'FALSE_POSITIVE' | 'ESCALATED';
  linkedMandatoryMeasures?: string[];
  regulatorySource: RegulatorySource;  // AMLR | WET | GUIDANCE | INTERNAL_POLICY
  legalBasis?: string;                  // bv. 'AMLR Art. 42' | 'INTERNAL_POLICY'
}

// ============================================
// CDD ONMOGELIJK / FAALGEBEURTENIS (Art. 21)
// ============================================

export type CDDFailureType = 
  | 'IDENTITY_UNVERIFIABLE'
  | 'UBO_NOT_INVESTIGATED'
  | 'UBO_INFORMATION_MISSING'
  | 'UBO_CONFLICTING_INFORMATION'
  | 'UBO_CANNOT_BE_ESTABLISHED'       // Art. 21 / Art. 57: na uitputting middelen
  | 'SENIOR_OFFICIAL_DESIGNATED'      // Art. 57
  | 'IDENTITY_UNVERIFIABLE'
  | 'PURPOSE_UNCLEAR'
  | 'DOCUMENTS_MISSING'
  | 'CLIENT_UNCOOPERATIVE';

export interface CDDFailure {
  failureId: string;
  type: CDDFailureType;
  details: string;
  detectedAt: string;
  detectedBy: number;
  status: 'OPEN' | 'RESOLVED' | 'ESCALATED';
  investigationSteps: InvestigationStep[];  // bewijs dat stappen zijn doorlopen
  consequence: 'BLOCK_RELATIONSHIP' | 'TERMINATE_RELATIONSHIP' | 'CONSIDER_STR' | 'REQUEST_ADDITIONAL_INFO';
  resolvedAt?: string;
  resolvedBy?: number;
  resolution?: string;
}

export interface InvestigationStep {
  stepId: string;
  description: string;
  performedAt: string;
  performedBy: number;
  result: 'SUCCESS' | 'FAILED' | 'PARTIAL';
}

// ============================================
// VERDACHT / STR
// ============================================

export interface Suspicion {
  suspicionId: string;
  type: 'ML_SUSPICION' | 'TF_SUSPICION' | 'UNUSUAL_TRANSACTION' | 'STRUCTURING' | 'OTHER';
  description: string;
  detectedAt: string;
  detectedBy: number;
  status: 'REPORTED' | 'UNDER_REVIEW' | 'DISMISSED';
  strReportedAt?: string;
  strReference?: string;
  legalBasis: 'AMLR Art. 69' | 'Wwft Art. 16';
}

// ============================================
// SANCTIES SCREENING
// ============================================

export type SanctionsMatchStatus = 
  | 'NO_MATCH' 
  | 'POTENTIAL_MATCH' 
  | 'CONFIRMED_MATCH' 
  | 'FALSE_POSITIVE' 
  | 'REVIEW_REQUIRED';

export interface SanctionsScreeningResult {
  screeningId: string;
  screenedAt: string;
  screenedBy: 'SYSTEM' | 'MANUAL' | 'THIRD_PARTY';
  status: 'NO_MATCH' | 'POTENTIAL_MATCH' | 'CONFIRMED_MATCH' | 'FALSE_POSITIVE' | 'REVIEW_REQUIRED';
  matches: SanctionsMatch[];
  listSources: string[];
  reviewedAt?: string;
  reviewedBy?: number;
  resolution?: 'CONFIRMED_MATCH' | 'FALSE_POSITIVE' | 'ESCALATED';
}

export interface SanctionsMatch {
  entityName: string;
  listSource: string;
  listReference: string;
  matchStrength: 'EXACT' | 'STRONG' | 'WEAK' | 'FUZZY';
  details: string;
}

// ============================================
// RISICOFACTOREN
// ============================================

export type RiskCategory = 
  | 'CUSTOMER' 
  | 'OWNERSHIP' 
  | 'PRODUCT' 
  | 'TRANSACTION' 
  | 'GEOGRAPHY' 
  | 'DELIVERY' 
  | 'ORGANIZATION'
  | 'OTHER';

export type RiskImpact = 'LOWER' | 'NEUTRAL' | 'HIGHER';

export interface RiskFactor {
  factorId: string;
  category: RiskCategory;
  code: string;
  label: string;
  description: string;
  impact: 'LOWER' | 'NEUTRAL' | 'HIGHER';
  value: unknown;
  source: 'USER' | 'SCREENING' | 'SYNC' | 'MANUAL';
  assessedAt: string;
  assessedBy: number;
  legalBasis?: string;
  version: string;
}

// ============================================
// RISICOPROFIEL
// ============================================

export type RiskProfile = 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED';

export interface RiskOverride {
  from: RiskProfile;
  to: RiskProfile;
  reason: string;
  user: number;
  at: string;
  approvedBy?: number;
  approvedAt?: string;
  validUntil?: string;
}

export interface RiskProfileAssessment {
  profile: 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED';
  score?: number;
  factors: string[];                 // factorIds
  hardTriggers: string[];            // triggerIds (PEP, sanctions, etc.)
  overrides: RiskOverride[];
  assessedAt: string;
  assessedBy: number;
  regime: 'WWFT' | 'AMLR';
  methodVersion: string;
  reasoning: string;
  factorWeights?: Record<string, number>;
}

// ============================================
// CLIËNTIDENTITEIT
// ============================================

export type ClientType = 'NATURAL_PERSON' | 'LEGAL_ENTITY' | 'LEGAL_CONSTRUCTION';

export interface ClientIdentity {
  type: ClientType;
  name: string;
  addresses: Address[];
  identifiers: Identifier[];
  country: string;
  registrations: Registration[];
  legalForm?: string;
}

export interface Address {
  street: string;
  houseNumber: string;
  addition?: string;
  postcode: string;
  city: string;
  country: string;
}

export interface Identifier {
  type: 'KVK' | 'RSIN' | 'LEI' | 'VAT' | 'OTHER';
  value: string;
  issuingAuthority?: string;
}

export interface Registration {
  type: string;
  number: string;
  authority: string;
}

// ============================================
// VERTEGENWOORDIGING
// ============================================

export interface Representation {
  representative: PersonIdentity;
  authority: 'FULL' | 'LIMITED' | 'SPECIFIC';
  onBehalfOf: 'CLIENT' | 'UBO' | 'OTHER';
  intermediaries: Representation[];
}

export interface PersonIdentity {
  firstName: string;
  lastNamePrefix?: string;
  lastName: string;
  dateOfBirth?: string;
  nationality?: string;
  identifiers: Identifier[];
}

// ============================================
// UBO STRUCTUUR (Hoofdstuk IV: Art. 51-60 + Richtlijn 2024/1640)
// ============================================

export type UboDeterminationStatus = 
  | 'NOT_INVESTIGATED'
  | 'INFORMATION_MISSING'
  | 'CONFLICTING_INFORMATION'
  | 'IDENTIFIED'                      // Art. 51-53: UBO('s) vastgesteld
  | 'CANNOT_BE_ESTABLISHED'          // Art. 57: na uitputting middelen
  | 'SENIOR_OFFICIAL_DESIGNATED';    // Art. 57

export interface UboStructure {
  clientId: number;
  nodes: UboNode[];
  edges: UboEdge[];
  rootNodeId: string;
  assessment: {
    uboIdentified: boolean;
    gaps: UboGap[];
    complexStructure: boolean;
    determinationStatus: UboDeterminationStatus;
    legalBasis: string[];
    lastAssessedAt: string;
    assessedBy: number;
  };
}

/**
 * Soort belang op een relatie, in de rangorde die de KvK hanteert. Per persoon
 * telt het eerst geldende belang; de rechtsvorm bepaalt welke soorten en welke
 * rangorde gelden (zie `uboLegalFormGroup`).
 */
export type UboInterestType =
  | 'SHAREHOLDING'   // aandeelhouder (bv/nv)
  | 'VOTING'         // stemrecht
  | 'ECONOMIC'       // economisch belang, bijv. certificaten (bv/nv)
  | 'ENTITLEMENT'    // gerechtigde/begunstigde tot het vermogen (stichting, vof, vereniging)
  | 'FACTUAL';       // feitelijke zeggenschap, anders dan aandeelhouder/bestuurder

/**
 * Expliciete rol van een natuurlijk persoon los van een belang. De KvK-sluitpost
 * ("pseudo-UBO") is de bestuurder, vennoot, maat of lid dat UBO is omdat geen
 * enkel belang geldt. Alleen `DIRECTOR` en `PARTNER` tellen als sluitpost.
 */
export type UboPersonRole = 'DIRECTOR' | 'PARTNER' | 'OTHER';

export interface UboNode {
  id: string;
  type: 'PERSON' | 'ENTITY' | 'CONSTRUCTION';
  name: string;
  identifiers: Identifier[];
  address?: Address;
  nationality?: string;
  fin?: string;                              // Financial Identification Number
  dateOfBirth?: string;
  isUbo: boolean;
  ownershipPct?: number;
  controlPct?: number;
  controlType?: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  role?: UboPersonRole;                      // bestuurder/vennoot voor de pseudo-UBO-sluitpost
  dataQuality: 'VERIFIED' | 'SELF_DECLARED' | 'UNVERIFIED';
  legalBasis?: string;
}

export interface UboEdge {
  from: string;
  to: string;
  ownershipPct: number;
  controlPct: number;
  controlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  interest?: UboInterestType;                // soort belang in de KvK-rangorde
  evidence?: { note?: string };
  legalBasis?: string;
}

export interface UboGap {
  type: 'MISSING_UBO' | 'INCOMPLETE_CHAIN' | 'CONFLICTING_DATA' | 'UNVERIFIED';
  description: string;
  affectedNodeIds: string[];
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
}

// ============================================
// DOEL & AARD ZAKELIJKE RELATIE
// ============================================

export interface BusinessRelationship {
  purpose: string;
  nature: string;
  expectedActivities: string[];
  expectedVolume: number;
  expectedFrequency: string;
  countries: string[];
  expectedCashFlows: CashFlow[];
  sourceOfFunds?: string;
  sourceOfWealth?: string;
  expectedDuration?: string;
  counterparties: Counterparty[];
}

export interface CashFlow {
  direction: 'INBOUND' | 'OUTBOUND';
  expectedAmount: number;
  currency: string;
  frequency: string;
  purpose: string;
}

export interface Counterparty {
  name: string;
  identifiers: Identifier[];
  country: string;
  relationship: string;
}

// ============================================
// CDD MAATREGELEN
// ============================================

export interface CddMeasure {
  measureId: string;
  label: string;
  description: string;
  legalBasis: string;
  appliesToProfiles: ('LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED')[];
  requiredForTriggers: string[];
  isMandatory: boolean;
  dependsOn?: string[];
  completed: boolean;
  completedAt?: string;
  completedBy?: number;
  expiryDate?: string;
}

// ============================================
// DOSSIER (Hoofdentiteit)
// ============================================

export type DossierStatus = 
  | 'DRAFT' 
  | 'IN_PROGRESS' 
  | 'PENDING_REVIEW' 
  | 'APPROVED' 
  | 'REJECTED' 
  | 'CONDITIONAL' 
  | 'WITHDRAWN' 
  | 'EXPIRED';

export type Decision = 'PROCEED' | 'REJECT' | 'CONDITIONAL' | 'WITHDRAWN';

interface Condition {
  conditionId: string;
  description: string;
  deadline: string;
  responsible: number;
  status: 'OPEN' | 'MET' | 'EXPIRED';
}

interface DecisionRecord {
  decisionId: string;
  dossierId: number;
  decision: 'PROCEED' | 'REJECT' | 'CONDITIONAL' | 'WITHDRAWN';
  decidedAt: string;
  decidedBy: number;
  rationale: string;
  conditions?: Condition[];
  approvedBy?: number;
  approvedAt?: string;
  regime: 'WWFT' | 'AMLR';
}

export interface CddDossier {
  id: number;
  clientId: number;
  trigger: 'NEW_RELATIONSHIP' | 'OCCASIONAL_TRANSACTION' | 'SUSPICION_ML_TF' | 'DATA_DOUBT' | 'REGULATORY_REQUIREMENT';
  regime: 'WWFT' | 'AMLR';
  regimeEffectiveDate: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'CONDITIONAL' | 'WITHDRAWN' | 'EXPIRED';
  riskProfile: {
    profile: 'LOW' | 'STANDARD' | 'HIGH' | 'UNDETERMINED';
    score?: number;
    factors: string[];
    hardTriggers: string[];
    overrides: Array<{ from: 'LOW'|'STANDARD'|'HIGH'|'UNDETERMINED'; to: 'LOW'|'STANDARD'|'HIGH'|'UNDETERMINED'; reason: string; user: number; at: string; approvedBy?: number; approvedAt?: string; validUntil?: string }>;
    assessedAt: string;
    assessedBy: number;
    regime: 'WWFT' | 'AMLR';
    methodVersion: string;
    reasoning: string;
    factorWeights?: Record<string, number>;
  };
  clientIdentity: {
    type: 'NATURAL_PERSON' | 'LEGAL_ENTITY' | 'LEGAL_CONSTRUCTION';
    name: string;
    addresses: Array<{ street: string; houseNumber: string; addition?: string; postcode: string; city: string; country: string }>;
    identifiers: Array<{ type: 'KVK'|'RSIN'|'LEI'|'VAT'|'OTHER'; value: string; issuingAuthority?: string }>;
    country: string;
    registrations: Array<{ type: string; number: string; authority: string }>;
    legalForm?: string;
  };
  representation?: {
    representative: { firstName: string; lastNamePrefix?: string; lastName: string; dateOfBirth?: string; nationality?: string; identifiers: Array<{ type: string; value: string; issuingAuthority?: string }> };
    authority: 'FULL' | 'LIMITED' | 'SPECIFIC';
    onBehalfOf: 'CLIENT' | 'UBO' | 'OTHER';
    intermediaries: unknown[];
  };
  uboStructure?: {
    clientId: number;
    nodes: Array<{ id: string; type: 'PERSON'|'ENTITY'|'CONSTRUCTION'; name: string; identifiers: unknown[]; address?: unknown; nationality?: string; fin?: string; dateOfBirth?: string; isUbo: boolean; ownershipPct?: number; controlPct?: number; controlType?: string; dataQuality: 'VERIFIED'|'SELF_DECLARED'|'UNVERIFIED'; legalBasis?: string }>;
    edges: Array<{ from: string; to: string; ownershipPct: number; controlPct: number; controlType: string; evidence?: unknown; legalBasis?: string }>;
    rootNodeId: string;
    assessment: { uboIdentified: boolean; gaps: unknown[]; complexStructure: boolean; determinationStatus: UboDeterminationStatus; legalBasis: string[]; lastAssessedAt: string; assessedBy: number };
  };
  businessRelationship: {
    purpose: string;
    nature: string;
    expectedActivities: string[];
    expectedVolume: number;
    expectedFrequency: string;
    countries: string[];
    expectedCashFlows: Array<{ direction: 'INBOUND'|'OUTBOUND'; expectedAmount: number; currency: string; frequency: string; purpose: string }>;
    sourceOfFunds?: string;
    sourceOfWealth?: string;
    expectedDuration?: string;
    counterparties: Array<{ name: string; identifiers: unknown[]; country: string; relationship: string }>;
  };
  riskFactors: Array<{ factorId: string; category: string; code: string; label: string; description: string; impact: 'LOWER'|'NEUTRAL'|'HIGHER'; value: unknown; source: 'USER'|'SCREENING'|'SYNC'|'MANUAL'; assessedAt: string; assessedBy: number; legalBasis?: string; version: string }>;
  hardTriggers: string[];
  sanctionsScreening?: { screeningId: string; screenedAt: string; screenedBy: 'SYSTEM'|'MANUAL'|'THIRD_PARTY'; status: 'NO_MATCH'|'POTENTIAL_MATCH'|'CONFIRMED_MATCH'|'FALSE_POSITIVE'|'REVIEW_REQUIRED'; matches: unknown[]; listSources: string[]; reviewedAt?: string; reviewedBy?: number; resolution?: string };
  cddMeasures: Array<{ measureId: string; label: string; description: string; legalBasis: string; appliesToProfiles: string[]; requiredForTriggers: string[]; isMandatory: boolean; dependsOn?: string[]; completed: boolean; completedAt?: string; completedBy?: number; evidence?: unknown; expiryDate?: string }>;
  mandatoryMeasures: Array<{ measureId: string; type: string; legalBasis: string; label: string; description: string; blocksCompletion: boolean; prohibitsRelationship: boolean; requiresSeniorApproval: boolean; appliesToProfiles: string[]; requiredActions: string[]; completed: boolean; completedAt?: string; completedBy?: number; evidence?: unknown; status: 'PENDING'|'IN_PROGRESS'|'COMPLETED'|'WAIVED'|'NOT_APPLICABLE' }>;
  screeningFindings?: Array<{ findingId: string; type: string; screenedAt: string; screenedBy: 'SYSTEM'|'MANUAL'|'THIRD_PARTY'; status: 'NO_MATCH'|'POTENTIAL_MATCH'|'CONFIRMED_MATCH'|'FALSE_POSITIVE'|'REVIEW_REQUIRED'; details: string; source: string; referenceId?: string; reviewedAt?: string; reviewedBy?: number; resolution?: string; linkedMandatoryMeasures?: string[]; regulatorySource: 'AMLR'|'WET'|'GUIDANCE'|'INTERNAL_POLICY'; legalBasis?: string }>;
  cddFailures?: Array<{ failureId: string; type: string; details: string; detectedAt: string; detectedBy: number; status: 'OPEN'|'RESOLVED'|'ESCALATED'; investigationSteps: Array<{ stepId: string; description: string; performedAt: string; performedBy: number; result: 'SUCCESS'|'FAILED'|'PARTIAL'; evidence?: unknown }>; consequence: 'BLOCK_RELATIONSHIP'|'TERMINATE_RELATIONSHIP'|'CONSIDER_STR'|'REQUEST_ADDITIONAL_INFO'; resolvedAt?: string; resolvedBy?: number; resolution?: string }>;
  suspicions?: Array<{ suspicionId: string; type: string; description: string; detectedAt: string; detectedBy: number; status: 'REPORTED'|'UNDER_REVIEW'|'DISMISSED'; strReportedAt?: string; strReference?: string; legalBasis: 'AMLR Art. 69' | 'Wwft Art. 16' }>;
  decision?: DecisionRecord;
  conclusion: string;
  decisionText: string;
  nextReviewDate: string;
  reviewPolicy: {
    legalBasis: string;
    internalPolicy: string;
    periodicReview: { maxIntervalMonths: number; riskProfileIntervals: { HIGH: number; STANDARD: number; LOW: number } };
    eventDrivenTriggers: string[];
    nextReviewDate: string;
    lastReviewDate?: string;
    lastReviewedBy?: number;
    maximumTerm: boolean;
  };
  createdAt: string;
  updatedAt: string;
  createdBy: number;
  team?: DossierTeam;
  auditTrail: Array<{ timestamp: string; user: number; action: string; entity: string; entityId: string; field?: string; oldValue?: unknown; newValue?: unknown; source: 'USER'|'SYSTEM'|'SYNC'|'SCREENING'|'REGULATORY'; regime: 'WWFT'|'AMLR'; workflowVersion: string; calculationVersion?: string; ipAddress?: string; userAgent?: string }>;
}

export type WwftDossier = CddDossier;
export type WwftDossierDetail = CddDossier;
