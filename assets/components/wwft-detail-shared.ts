import type { LitElement } from 'lit';
import type { UboGraphEngine } from '../wwft-ubo-engine.js';
import type {
  WwftDossierDetail,
  WwftStoredUboStructure,
  WwftThirdPartyCdd,
  WwftUboNode,
  WwftUboEdge,
  WwftUboIdentifier,
  WwftUboAssessment,
  WwftUboRegisterCheck,
WwftIdentityVerification,
  WwftMonitoringSignal,
  WwftIdentityRole,
  WwftIdentityDocumentType,
  WwftIdentityGender,
  WwftRiskClass,
  WwftStep,
  WwftWorkflowSnapshot,
  WwftMandatoryMeasure,
} from '../wwft.ts';
import type {
  WwftOsrSubject,
  WwftOsrHit,
  WwftOsrResearch,
  WwftOsrCategoryKey,
  WwftOsrSearchOutcome,
} from '../wwft-osr.ts';

/** Formulierstate voor het toevoegen van UBO-nodes en -relaties. */
export interface UboForm {
  name: string;
  type: 'PERSON' | 'ENTITY' | 'CONSTRUCTION';
  nodeOwnership: string;
  nodeControl: string;
  nodeControlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  nodeRole: 'DIRECTOR' | 'PARTNER' | 'OTHER';
  from: string;
  to: string;
  edgeOwnership: string;
  edgeControl: string;
  edgeInterest: 'SHAREHOLDING' | 'VOTING' | 'ECONOMIC' | 'ENTITLEMENT' | 'FACTUAL';
  edgeEvidence: string;
  edgeControlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
}

export const EMPTY_UBO_FORM: UboForm = {
  name: '',
  type: 'PERSON',
  nodeOwnership: '',
  nodeControl: '',
  nodeControlType: 'SHARES',
  nodeRole: 'DIRECTOR',
  from: '',
  to: '',
  edgeOwnership: '',
  edgeControl: '',
  edgeInterest: 'SHAREHOLDING',
  edgeEvidence: '',
  edgeControlType: 'SHARES',
};

export const CONTROL_TYPES: Array<
  'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT'
> = ['SHARES', 'VOTING', 'CONTRACT', 'OTHER', 'INDIRECT'];

export const UBO_INTEREST_TYPES: Array<
  'SHAREHOLDING' | 'VOTING' | 'ECONOMIC' | 'ENTITLEMENT' | 'FACTUAL'
> = ['SHAREHOLDING', 'VOTING', 'ECONOMIC', 'ENTITLEMENT', 'FACTUAL'];

export const UBO_PERSON_ROLES: Array<'DIRECTOR' | 'PARTNER' | 'OTHER'> = [
  'DIRECTOR',
  'PARTNER',
  'OTHER',
];

export function formatAuditValue(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'string') {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  return JSON.stringify(value, null, 2) ?? String(value);
}

export function toNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * De gedeelde leden van `KcWwftDetail` die door de losse (sub)panelen worden
 * gebruikt. De panelen werken op deze host in plaats van de klasse zelf, zodat
 * de component opgesplitst kan worden zonder de interne werking te wijzigen.
 */
export interface WwftDetailHost extends LitElement {
  dossierId: number;
  draft: WwftDossierDetail | null;
  ubo: WwftStoredUboStructure | null;
  uboForm: UboForm;
  uboRegister: WwftUboRegisterCheck | null;
  identities: WwftIdentityVerification[];
  identityLoadError: boolean;
  identitySaving: boolean;
  monitoringSignals: WwftMonitoringSignal[];
  monitoringLoadError: boolean;
  reviewerId: number | null;
  osr: { research: WwftOsrResearch | null; hits: WwftOsrHit[] };
  osrError: string | null;
  /** Open/dicht-stand van OSR-subjecten en bevindingblokken; overleeft re-renders. */
  osrOpen: Record<string, boolean>;

  readonly _uboVisible: boolean;
  _uboEngine(): UboGraphEngine;
  _uboClientRootName(): string;
  _uboClientRootNode(): WwftUboNode | null;
  _uboAssessment(): WwftUboAssessment;
  _setUboForm(patch: Partial<UboForm>): void;
  _uboAddNode(e: Event): void;
  _uboAddEdge(e: Event): void;
  _uboRemoveNode(e: Event): void;
  _updateUboNode(nodeId: string, patch: Partial<WwftUboNode>): void;
  _setUboRoot(nodeId: string): void;
  _updateUboEdge(index: number, patch: Partial<WwftUboEdge>): void;
  _removeUboEdge(index: number): void;
  _updateUboIdentifier(
    nodeId: string,
    index: number,
    patch: Partial<WwftUboIdentifier>,
  ): void;
  _addUboIdentifier(nodeId: string): void;
  _removeUboIdentifier(nodeId: string, index: number): void;
  _uboSave(e: Event): Promise<void>;
  _setUboRegister(patch: Partial<WwftUboRegisterCheck>): void;
  _saveUboRegister(e: Event): Promise<void>;
  _hasLegacySoleProprietorUbo(): boolean;
  _clearLegacySoleProprietorUbo(): Promise<void>;

  _osrSubjects(): WwftOsrSubject[];
  _osrResearchStatusChanged(status: WwftOsrResearch['status']): void;
  _saveOsrResearch(status: WwftOsrResearch['status'], nextSearchAt: string | null): Promise<void>;
  _logOsrSearch(subject: WwftOsrSubject, category: WwftOsrCategoryKey, outcome: WwftOsrSearchOutcome | ''): Promise<void>;
  _logOsrSubjectSearch(subject: WwftOsrSubject, outcome: WwftOsrSearchOutcome | ''): Promise<void>;
  _saveOsrHit(hit: WwftOsrHit, subject: WwftOsrSubject): Promise<void>;
  _reviewOsrHit(hit: WwftOsrHit, outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT'): Promise<void>;
  _osrHitFor(subject: WwftOsrSubject, category: WwftOsrCategoryKey): WwftOsrHit;
  _toggleOsrOpen(key: string, open: boolean): void;
  _setOsrHitDraft(
    subject: WwftOsrSubject,
    category: WwftOsrCategoryKey,
    patch: Partial<WwftOsrHit>,
  ): void;
  _canReviewOsr(): boolean;

  _load(): Promise<void>;
  _setIdentityField(
    index: number,
    field: keyof WwftIdentityVerification,
    value: string,
  ): void;
  _addIdentity(): void;
  _removeIdentity(index: number): void;
  _saveIdentities(): Promise<void>;
  _saveMonitoringSignal(signal: WwftMonitoringSignal): Promise<void>;
  _registerSuspicion(trigger: 'failed_cdd' | 'relationship_ended', linkedFailureId?: string): Promise<void>;
  _renderIdentityRow(
    person: WwftIdentityVerification,
    index: number,
    roles: WwftIdentityRole[],
    documentTypes: WwftIdentityDocumentType[],
    genders: WwftIdentityGender[],
  ): unknown;

  factors: string[];
  riskClassDraft: WwftRiskClass;
  riskIndicatorsReviewed: boolean;
  mandatoryMeasures: WwftMandatoryMeasure[];
  seniorApprovalNotes: Record<string, string>;
  users: Array<{ id: number; name: string }>;

  readonly _regime: 'WWFT' | 'AMLR';
  readonly _suggested: WwftRiskClass;
  readonly _override: boolean;
  _applicableStepNumbers(): number[];
  _setDraftField<K extends keyof WwftDossierDetail>(field: K, value: WwftDossierDetail[K]): void;
  /** Werk één of meer velden van derden-CDD bij; maakt het object zo nodig aan. */
  _patchThirdParty(patch: Partial<WwftThirdPartyCdd>): void;
  _setStep(stepNumber: number, patch: Partial<WwftStep>): void;
  _toggleFactor(code: string): void;
  _setRiskClass(e: Event): void;
  _toggleRiskIndicatorsReviewed(): void;
  _selectedFactorsDisplay(): string;

  _renderStepSpecificContent(stepNumber: number): unknown;
  _renderRiskAssessment(): unknown;
  _renderRetention(wf: WwftWorkflowSnapshot, dossierStatus: string): unknown;
  _renderUbo(): unknown;

  _setSeniorApprovalNote(measureId: string, note: string): void;
  _approveSeniorMeasure(measureId: string): Promise<void>;
}
