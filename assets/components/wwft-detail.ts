import { LitElement, html, nothing } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateNL, formatDateTimeNL } from '../utils.ts';
import {
  fetchWwftDossier,
  updateWwftDossier,
  notifyWwftChanged,
  suggestRiskClass,
  fetchWwftUsers,
  fetchWwftUboStructure,
  saveWwftUboStructure,
  saveWwftRegulatoryContext,
  saveWwftRiskFactors,
  fetchWwftScreeningFindings,
  fetchWwftCddFailures,
  fetchWwftMandatoryMeasures,
  fetchWwftIdentityVerifications,
  saveWwftIdentityVerifications,
  approveWwftSeniorMeasure,
  fetchWwftAuditTrail,
  fetchWwftSuspicions,
  fetchWwftOsrResearch,
  saveWwftOsrResearch,
  saveWwftOsrHit,
  reviewWwftOsrHit,
  regulatoryContextFor,
  WWFT_STEPS,
  WWFT_STORAGE_FOLDER,
  WWFT_STORAGE_CODE,
  wwftFileNameHint,
  WWFT_RISK_GROUPS,
  WWFT_RISK_FACTORS,
  WWFT_STATUS_LABELS,
  WWFT_RISK_LABELS,
  WWFT_UBO_STATUS_LABELS,
  WWFT_UBO_TYPE_LABELS,
  WWFT_UBO_CONTROL_LABELS,
  WWFT_IDENTITY_ROLE_LABELS,
  WWFT_IDENTITY_DOCUMENT_TYPE_LABELS,
  WWFT_IDENTITY_GENDER_LABELS,
} from '../wwft.ts';
import {
  OSR_CATEGORIES,
  OSR_STATUS_LABELS,
  OSR_OUTCOME_LABELS,
  OSR_SUBJECT_LABELS,
  OSR_IDENTITY_MATCH_LABELS,
  OSR_SOURCE_TYPE_LABELS,
  OSR_SOURCE_RELIABILITY_LABELS,
  OSR_RELEVANCE_LABELS,
  buildOsrQuery,
  buildOsrCombinedQuery,
  osrSearchUrl,
  type WwftOsrSubject,
  type WwftOsrHit,
  type WwftOsrResearch,
  type WwftOsrCategoryKey,
} from '../wwft-osr.ts';
import { UboGraphEngine } from '../wwft-ubo-engine.js';
import {
  generatePdf,
  generateDocx,
  generateFilename,
  type WwftExportData,
} from '../wwft-export.ts';
import { RiskFactorRegistry } from '../wwft-registries.ts';
import type {
  WwftDossierDetail,
  WwftRiskClass,
  WwftRiskFactorRecord,
  WwftStep,
  WwftStepStatus,
  WwftStoredUboStructure,
  WwftAuditTrailEntry,
  WwftUboNode,
  WwftUboIdentifier,
  WwftUboAssessment,
  WwftMandatoryMeasure,
  WwftWorkflowSnapshot,
  WwftIdentityVerification,
  WwftIdentityRole,
  WwftIdentityDocumentType,
  WwftIdentityGender,
} from '../wwft.ts';
import { store } from '../store.ts';

/** Formulierstate voor het toevoegen van UBO-nodes en -relaties. */
interface UboForm {
  name: string;
  type: 'PERSON' | 'ENTITY' | 'CONSTRUCTION';
  nodeOwnership: string;
  nodeControl: string;
  nodeControlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
  from: string;
  to: string;
  edgeOwnership: string;
  edgeControl: string;
  edgeEvidence: string;
  edgeControlType: 'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT';
}

const EMPTY_UBO_FORM: UboForm = {
  name: '',
  type: 'PERSON',
  nodeOwnership: '',
  nodeControl: '',
  nodeControlType: 'SHARES',
  from: '',
  to: '',
  edgeOwnership: '',
  edgeControl: '',
  edgeEvidence: '',
  edgeControlType: 'SHARES',
};

const CONTROL_TYPES: Array<'SHARES' | 'VOTING' | 'CONTRACT' | 'OTHER' | 'INDIRECT'> = [
  'SHARES',
  'VOTING',
  'CONTRACT',
  'OTHER',
  'INDIRECT',
];

function formatAuditValue(value: unknown): string {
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

function toNumber(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

export class KcWwftDetail extends LitElement {
  static properties = {
    dossierId: { type: Number },
    draft: { type: Object },
    factors: { type: Array },
    riskClassDraft: { type: String },
    loading: { type: Boolean },
    saving: { type: Boolean },
    loadError: { type: String },
    ubo: { type: Object },
    uboForm: { state: true },
    users: { state: true },
    userLoadError: { state: true },
    mandatoryMeasures: { state: true },
    identities: { state: true },
    identityLoadError: { state: true },
    identitySaving: { state: true },
    seniorApprovalNotes: { state: true },
    auditTrail: { state: true },
    auditTrailLoading: { state: true },
    auditTrailHasMore: { state: true },
    auditTrailError: { state: true },
    handlerId: { type: Number },
    reviewerId: { type: Number },
    osr: { type: Object },
    osrLoading: { type: Boolean },
    osrError: { type: String },
  };

  declare dossierId: number;
  declare draft: WwftDossierDetail | null;
  declare factors: string[];
  declare riskClassDraft: WwftRiskClass;
  declare loading: boolean;
  declare saving: boolean;
  declare loadError: string | null;
  declare ubo: WwftStoredUboStructure | null;
  declare private uboForm: UboForm;
  declare private users: Array<{ id: number; name: string }>;
  declare private userLoadError: boolean;
  declare private mandatoryMeasures: WwftMandatoryMeasure[];
  /**
   * Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
   * Eigen onderdeel naast de onderzoeksstappen; de gegevens staan niet in de
   * data van een stap.
   */
  declare private identities: WwftIdentityVerification[];
  declare private identityLoadError: boolean;
  declare private identitySaving: boolean;
  declare private seniorApprovalNotes: Record<string, string>;
  declare private auditTrail: WwftAuditTrailEntry[];
  declare private auditTrailLoading: boolean;
  declare private auditTrailHasMore: boolean;
  declare private auditTrailError: string | null;
  declare handlerId: number | null;
  declare reviewerId: number | null;
  /** Open Source Research: status + hits voor dit dossier. */
  declare osr: { research: WwftOsrResearch | null; hits: WwftOsrHit[] };
  declare osrLoading: boolean;
  declare osrError: string | null;
  /** Welke export momenteel loopt, of null als er geen export bezig is. */
  declare exporting: 'pdf' | 'docx' | null;

  constructor() {
    super();
    this.dossierId = 0;
    this.draft = null;
    this.factors = [];
    this.riskClassDraft = 'standaard';
    this.loading = true;
    this.saving = false;
    this.loadError = null;
    this.ubo = null;
    this.uboForm = { ...EMPTY_UBO_FORM };
    this.users = [];
    this.userLoadError = false;
    this.mandatoryMeasures = [];
    this.identities = [];
    this.identityLoadError = false;
    this.identitySaving = false;
    this.seniorApprovalNotes = {};
    this.auditTrail = [];
    this.auditTrailLoading = false;
    this.auditTrailHasMore = true;
    this.auditTrailError = null;
    this.handlerId = null;
    this.reviewerId = null;
    this.osr = { research: null, hits: [] };
    this.osrLoading = false;
    this.osrError = null;
    this.exporting = null;
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void this._load();
    // Keyboard shortcuts voor export
    this._boundKeydown = this._handleKeydown.bind(this);
    document.addEventListener('keydown', this._boundKeydown);
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._boundKeydown) {
      document.removeEventListener('keydown', this._boundKeydown);
    }
  }

  private _boundKeydown: ((e: KeyboardEvent) => void) | null = null;

  private _handleKeydown(e: KeyboardEvent): void {
    if (e.ctrlKey && e.shiftKey) {
      if (e.key === 'E') {
        e.preventDefault();
        this._exportPdf();
      } else if (e.key === 'D') {
        e.preventDefault();
        this._exportDocx();
      }
    }
  }

  private _allSteps(detail: WwftDossierDetail): WwftStep[] {
    return WWFT_STEPS.map((def) => {
      const existing = detail.steps.find((s) => s.step_number === def.number);
      return (
        existing ?? {
          step_number: def.number,
          status: 'open' as WwftStepStatus,
          reference_folder: WWFT_STORAGE_CODE,
          reference_detail: null,
          notes: null,
          data: null,
        }
      );
    });
  }

  /**
   * De onderzoeksstappen die voor dit dossier van toepassing zijn. De server
   * levert dit canoniek mee in het workflow-snapshot; zonder die gegevens
   * (oudere snapshot of fictie) geldt de volledige reeks.
   */
  private _applicableStepNumbers(): number[] {
    const wf = this.draft?.workflow;
    if (wf?.applicable_steps && wf.applicable_steps.length > 0) {
      return wf.applicable_steps;
    }
    return WWFT_STEPS.map((s) => s.number);
  }

  private async _load(): Promise<void> {
    this.loading = true;
    this.loadError = null;
    try {
      const detail = await fetchWwftDossier(this.dossierId);
      if (!detail) {
        this.loadError = 'Dossier niet gevonden.';
        return;
      }
      detail.steps = this._allSteps(detail);
      this.draft = detail;
      this.factors = Array.isArray(detail.risk_factors) ? [...detail.risk_factors] : [];
      this.riskClassDraft = detail.risk_class;
      this.handlerId = detail.handler_id ?? null;
      this.reviewerId = detail.reviewer_id ?? null;

      this.ubo = await fetchWwftUboStructure(this.dossierId);
      this.uboForm = { ...EMPTY_UBO_FORM };
      this.mandatoryMeasures = await fetchWwftMandatoryMeasures(this.dossierId);

      try {
        this.identities = await fetchWwftIdentityVerifications(this.dossierId);
        this.identityLoadError = false;
      } catch (e) {
        // Niet stilzwijgend: zonder deze lijst lijkt het dossier compleet
        // terwijl er in werkelijkheid geen identificatie is vastgelegd.
        this.identities = [];
        this.identityLoadError = true;
        console.error('WWFT: ophalen identificatie en verificatie mislukt', e);
      }

      try {
        this.users = await fetchWwftUsers();
        this.userLoadError = false;
      } catch (e) {
        // Niet stilzwijgend: zonder deze lijst kan de behandelaar niet gekozen worden.
        this.users = [];
        this.userLoadError = true;
        console.error('WWFT: ophalen medewerkers mislukt', e);
      }

      try {
        this.osr = await fetchWwftOsrResearch(this.dossierId);
        this.osrError = null;
      } catch (e) {
        // Open Source Research is een instrument; zonder de gegevens is het
        // panel leeg maar blokkeert het de rest van het dossier niet.
        this.osr = { research: null, hits: [] };
        this.osrError = e instanceof Error ? e.message : 'Open source research laden mislukt.';
        console.error('WWFT: open source research laden mislukt', e);
      }
    } catch (e) {
      this.loadError = e instanceof Error ? e.message : 'Dossier laden mislukt.';
    } finally {
      this.loading = false;
    }
  }

  get _suggested(): WwftRiskClass {
    return suggestRiskClass(this.factors);
  }

  get _override(): boolean {
    return this.riskClassDraft !== this._suggested;
  }

  /**
   * Zet de geselecteerde codes om naar canonical records uit de registry.
   * `legalBasis` en `impact` komen ongewijzigd uit de registry; er wordt niets
   * verzonnen. `assessedBy` laat de server invullen met de ingelogde gebruiker.
   * Een code die niet in de registry staat blijft wel behouden, maar dan zonder
   * verzonnen metadata.
   */
  private _factorRecords(): WwftRiskFactorRecord[] {
    return this.factors.map((code) => {
      const def = RiskFactorRegistry.getByCode(code);
      if (!def) {
        return { factorId: code, category: '', code, label: code, impact: 'NEUTRAL' };
      }
      return {
        factorId: def.factorId,
        category: def.category,
        code: def.code,
        label: def.label,
        description: def.description,
        impact: def.impact,
        source: def.source,
        legalBasis: def.legalBasis,
        version: def.version,
      };
    });
  }

  /** Regime zoals de server het vastlegt; zonder expliciete waarde geldt WWFT. */
  private get _regime(): 'WWFT' | 'AMLR' {
    return this.draft?.regime === 'AMLR' ? 'AMLR' : 'WWFT';
  }

  /** Eenmanszaak kent geen UBO-structuur (geen rechtspersoon boven de cliënt). */
  private get _uboVisible(): boolean {
    if (!this.ubo) return false;
    return (this.draft?.legal_form ?? '').trim().toLowerCase() !== 'eenmanszaak';
  }

  /**
   * Particulier (natuurlijk persoon zonder onderneming) heeft geen KvK-nummer
   * of rechtsvorm. Een eenmanszaak is een ondernemende natuurlijke persoon en
   * heeft die wél, dus die valt hier niet onder.
   */
  private get _isParticulier(): boolean {
    return (this.draft?.workflow?.client_category ?? 'rechtspersoon') === 'particulier';
  }

  /** Retourneer een duidelijke weergave van de geselecteerde factoren met hun labels. */
  private _selectedFactorsDisplay(): string {
    const selected = this.factors.filter((code) =>
      RiskFactorRegistry.getByCode(code) !== undefined,
    );
    if (selected.length === 0) return '';
    const labels = selected.map((code) => RiskFactorRegistry.getByCode(code)!.label);
    return `Geselecteerde indicatoren: ${labels.join(', ')}`;
  }

  private _onBack(e: Event): void {
    e.preventDefault();
    this.dispatchEvent(
      new CustomEvent('wwft-back', { bubbles: true, composed: true }),
    );
  }

  private _setDraftField<K extends keyof WwftDossierDetail>(
    field: K,
    value: WwftDossierDetail[K],
  ): void {
    if (!this.draft) return;
    this.draft = { ...this.draft, [field]: value };
    this.requestUpdate();
  }

  private _setStep(stepNumber: number, patch: Partial<WwftStep>): void {
    if (!this.draft) return;
    this.draft = {
      ...this.draft,
      steps: this.draft.steps.map((s) =>
        s.step_number === stepNumber ? { ...s, ...patch } : s,
      ),
    };
    this.requestUpdate();
  }

  /**
   * Wijzig één veld van één identificatieregistratie. De lijst wordt alleen
   * lokaal bijgewerkt; opslaan gebeurt via _saveIdentities(), zodat de hele
   * lijst in één vervangende opslag naar de server gaat.
   */
  private _setIdentityField(
    index: number,
    field: keyof WwftIdentityVerification,
    value: string,
  ): void {
    const person = this.identities[index];
    if (!person) return;
    const next = [...this.identities];
    next[index] = { ...person, [field]: value };
    this.identities = next;
  }

  /** Voeg een lege registratie toe. personKey blijft leeg: de server kiest hem. */
  private _addIdentity(): void {
    this.identities = [
      ...this.identities,
      {
        role: 'CLIENT',
        fullName: '',
        documentType: 'PASSPORT',
        documentNumber: '',
        documentValidUntil: '',
        identifiedAt: new Date().toISOString().slice(0, 10),
      },
    ];
  }

  private _removeIdentity(index: number): void {
    this.identities = this.identities.filter((_, i) => i !== index);
  }

  private async _saveIdentities(): Promise<void> {
    if (this.identitySaving) return;
    this.identitySaving = true;
    try {
      await saveWwftIdentityVerifications(this.dossierId, this.identities);
      showNotice('Identificatie en verificatie opgeslagen.', 'success');
      notifyWwftChanged();
      await this._load();
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Identificatie en verificatie opslaan mislukt.',
        'error',
      );
    } finally {
      this.identitySaving = false;
    }
  }

  private _toggleFactor(code: string): void {
    const set = new Set(this.factors);
    if (set.has(code)) set.delete(code);
    else set.add(code);
    this.factors = Array.from(set).sort();
  }

  private _setRiskClass(e: Event): void {
    const value = (e.target as HTMLSelectElement).value as WwftRiskClass;
    this.riskClassDraft = value;
    this.requestUpdate();
  }

  private _setHandler(e: Event): void {
    const raw = (e.target as HTMLSelectElement).value;
    this.handlerId = raw === '' ? null : Number(raw);
  }

  private _setReviewer(e: Event): void {
    const raw = (e.target as HTMLSelectElement).value;
    this.reviewerId = raw === '' ? null : Number(raw);
  }

  private _setSeniorApprovalNote(measureId: string, note: string): void {
    this.seniorApprovalNotes = { ...this.seniorApprovalNotes, [measureId]: note };
  }

  private async _approveSeniorMeasure(measureId: string): Promise<void> {
    const note = this.seniorApprovalNotes[measureId]?.trim() ?? '';
    if (!note) {
      showNotice('Vul een toelichting in voor de senior-goedkeuring.', 'error');
      return;
    }
    try {
      await approveWwftSeniorMeasure(this.dossierId, measureId, note);
      this.seniorApprovalNotes = { ...this.seniorApprovalNotes, [measureId]: '' };
      showNotice('Senior-goedkeuring vastgelegd.', 'success');
      await this._load();
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Senior-goedkeuring opslaan mislukt.',
        'error',
      );
    }
  }

  private async _save(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.draft || this.saving) return;
    this.saving = true;
    try {
      const steps: WwftStep[] = this.draft.steps.map((step) => {
        const extra =
          step.data && step.data.extra ? String(step.data.extra).trim() : '';
        const data = step.data ? { ...step.data } : {};
        if (extra) data.extra = extra;
        else delete data.extra;
        return {
          step_number: step.step_number,
          status: step.status,
          reference_folder: step.reference_folder || WWFT_STORAGE_CODE,
          reference_detail: step.reference_detail?.trim() || null,
          notes: step.notes?.trim() || null,
          data: Object.keys(data).length > 0 ? data : null,
        };
      });
      const override = this._override;
      await updateWwftDossier(this.dossierId, {
        dossier_status: this.draft.dossier_status,
        kvk_number: this.draft.kvk_number?.trim() || null,
        legal_form: this.draft.legal_form?.trim() || null,
        purpose: this.draft.purpose?.trim() || null,
        last_review_date: this.draft.last_review_date || null,
        relationship_ended_at: this.draft.relationship_ended_at || null,
        relationship_refused_at: this.draft.relationship_refused_at || null,
        conclusion: this.draft.conclusion?.trim() || null,
        decision: this.draft.decision?.trim() || null,
        risk_class: this.riskClassDraft,
        risk_override: override,
        risk_reason: override ? (this.draft.risk_reason?.trim() || null) : null,
        risk_factors: this.factors,
        handler_id: this.handlerId,
        reviewer_id: this.reviewerId,
        steps,
      });

      // De toepasselijke RegulatoryContext wordt op hetzelfde moment vastgelegd
      // als het dossier zelf, zodat bewijs en conclusie nooit uiteenlopen.
      const assessmentDate = this.draft.created_at
        ? this.draft.created_at.slice(0, 10)
        : new Date().toISOString().slice(0, 10);
      const derived = regulatoryContextFor(assessmentDate);
      await saveWwftRegulatoryContext(this.dossierId, {
        assessmentDate,
        applicableRulesetVersion: derived.rulesetVersion,
        applicableArticles: derived.applicableArticles,
      });

      // De codes zelf staan in het legacy JSON-veld; de auditbare records
      // (factorId, impact, legalBasis, source) komen uit de canonical registry.
      // Zo is wwft_risk_factors daadwerkelijk gevuld in plaats van dood.
      await saveWwftRiskFactors(this.dossierId, this._factorRecords());

      notifyWwftChanged();
      showNotice('Dossier opgeslagen.', 'success');
      await this._load();
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Opslaan mislukt.',
        'error',
      );
    } finally {
      this.saving = false;
    }
  }

  /* ───────────── Export (PDF / DOCX) ───────────── */

  /**
   * Haalt de exportgegevens op. De beoordelingsonderdelen (screening, CDD,
   * maatregelen) staan niet in het dossier-detailantwoord; die worden apart
   * opgehaald zodat de export volledig is in plaats van half.
   */
  private async _exportData(): Promise<WwftExportData | null> {
    if (!this.draft) return null;
    const dossier = this.draft;
    const [screeningFindings, cddFailures, mandatoryMeasures, suspicions, identities] =
      await Promise.all([
        fetchWwftScreeningFindings(this.dossierId),
        fetchWwftCddFailures(this.dossierId),
        fetchWwftMandatoryMeasures(this.dossierId),
        fetchWwftSuspicions(this.dossierId),
        fetchWwftIdentityVerifications(this.dossierId),
      ]);
    const auditTrail = [];
    for (let offset = 0; ; offset += 100) {
      const page = await fetchWwftAuditTrail(this.dossierId, 100, offset);
      auditTrail.push(...page);
      if (page.length < 100) break;
    }
    return {
      dossier,
      steps: this._allSteps(dossier),
      uboStructure: this.ubo
        ? {
            nodes: this.ubo.nodes,
            edges: this.ubo.edges,
            determinationStatus: this.ubo.assessment?.determinationStatus,
          }
        : null,
      screeningFindings,
      cddFailures,
      mandatoryMeasures,
      suspicions: suspicions.map((item) => ({
        suspicionId: item.suspicionId,
        type: item.type,
        status: item.status,
        strReportedAt: item.strReportedAt,
        strReference: item.strReference,
        legalBasis: item.legalBasis,
      })),
      auditTrail,
      identityVerifications: identities,
    };
  }

  private _download(filename: string, blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Niet direct intrekken: sommige browsers breken de download dan af.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private async _exportPdf(): Promise<void> {
    this.exporting = 'pdf';
    try {
      const data = await this._exportData();
      if (!data) return;
      const bytes = await generatePdf(data);
      // Uint8Array moet als eigen buffer worden doorgegeven; anders kan
      // TypeScript een SharedArrayBuffer-achtige view construeren.
      this._download(
        generateFilename(data.dossier, 'pdf'),
        new Blob([bytes.slice().buffer as ArrayBuffer], {
          type: 'application/pdf',
        }),
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'PDF-export mislukt.',
        'error',
      );
    } finally {
      this.exporting = null;
    }
  }

  private async _exportDocx(): Promise<void> {
    this.exporting = 'docx';
    try {
      const data = await this._exportData();
      if (!data) return;
      const blob = await generateDocx(data);
      this._download(generateFilename(data.dossier, 'docx'), blob);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'DOCX-export mislukt.',
        'error',
      );
    } finally {
      this.exporting = null;
    }
  }

  private _onAuditTrailToggle(e: Event): void {
    const details = e.currentTarget as HTMLDetailsElement;
    if (details.open && this.auditTrail.length === 0 && this.auditTrailHasMore && !this.auditTrailLoading) {
      void this._loadAuditTrail();
    }
  }

  private async _loadAuditTrail(): Promise<void> {
    if (this.auditTrailLoading || !this.auditTrailHasMore) return;
    this.auditTrailLoading = true;
    this.auditTrailError = null;
    try {
      const entries = await fetchWwftAuditTrail(this.dossierId, 50, this.auditTrail.length);
      this.auditTrail = [...this.auditTrail, ...entries];
      this.auditTrailHasMore = entries.length === 50;
    } catch (error) {
      this.auditTrailError = error instanceof Error ? error.message : 'Gebeurtenislog laden mislukt.';
    } finally {
      this.auditTrailLoading = false;
    }
  }

  /* ───────────── UBO-structuur ───────────── */

  private _uboEngine(): UboGraphEngine {
    return UboGraphEngine.import({
      clientId: this.draft?.client_id ?? 0,
      nodes: this.ubo?.nodes ?? [],
      edges: this.ubo?.edges ?? [],
      rootNodeId: this.ubo?.rootNodeId ?? this.ubo?.nodes[0]?.id ?? '',
      assessment: this.ubo?.assessment,
    });
  }

  /**
   * Herberekent de UBO-beoordeling uit de keten. Eigendom (>=25%) en controle
   * worden afzonderlijk beoordeeld; Art. 57 bepaalt de determinatiestatus.
   */
  private _uboAssessment(): WwftUboAssessment {
    const engine = this._uboEngine();
    const results = engine.calculateUBOs();
    const determinationStatus = engine.determineUboStatus();
    const legalBasis = ['AMLR Art. 51-53'];
    if (
      determinationStatus === 'SENIOR_OFFICIAL_DESIGNATED' ||
      determinationStatus === 'CANNOT_BE_ESTABLISHED'
    ) {
      legalBasis.push('AMLR Art. 57');
    }
    return {
      uboIdentified: results.some((r) => r.isUbo),
      gaps: engine.identifyGaps(),
      complexStructure: (this.ubo?.nodes.length ?? 0) > 3,
      determinationStatus,
      legalBasis,
    };
  }

  private _setUboForm(patch: Partial<UboForm>): void {
    this.uboForm = { ...this.uboForm, ...patch };
  }

  private _uboAddNode(e: Event): void {
    e.preventDefault();
    const name = this.uboForm.name.trim();
    if (!name) {
      showNotice('Geef een naam voor de node.', 'error');
      return;
    }
    const nodes = [...(this.ubo?.nodes ?? [])];
    if (nodes.some((n) => n.id === name)) {
      showNotice('Deze node bestaat al.', 'error');
      return;
    }
    const ownershipPct = toNumber(this.uboForm.nodeOwnership);
    const controlPct = toNumber(this.uboForm.nodeControl);
    nodes.push({
      id: name,
      type: this.uboForm.type,
      name,
      isUbo: false,
      ownershipPct,
      controlPct,
      controlType: controlPct !== undefined ? this.uboForm.nodeControlType : undefined,
      dataQuality: 'UNVERIFIED',
    });
    this.ubo = { ...(this.ubo as WwftStoredUboStructure), nodes, edges: [...(this.ubo?.edges ?? [])] };
    this.uboForm = { ...this.uboForm, ...EMPTY_UBO_FORM };
  }

  private _uboAddEdge(e: Event): void {
    e.preventDefault();
    const from = this.uboForm.from;
    const to = this.uboForm.to;
    if (!from || !to) {
      showNotice('Kies zowel de bron als de doelnode.', 'error');
      return;
    }
    const edges = [...(this.ubo?.edges ?? [])];
    edges.push({
      from,
      to,
      ownershipPct: toNumber(this.uboForm.edgeOwnership) ?? 0,
      controlPct: toNumber(this.uboForm.edgeControl) ?? 0,
      controlType: this.uboForm.edgeControlType,
      evidence: this.uboForm.edgeEvidence.trim()
        ? { note: this.uboForm.edgeEvidence.trim() }
        : undefined,
    });
    this.ubo = { ...(this.ubo as WwftStoredUboStructure), nodes: [...(this.ubo?.nodes ?? [])], edges };
    this.uboForm = { ...this.uboForm, from: '', to: '', edgeOwnership: '', edgeControl: '', edgeEvidence: '' };
  }

  private _uboRemoveNode(e: Event): void {
    const id = (e.currentTarget as HTMLElement).dataset.id ?? '';
    if (!id || id === this.ubo?.rootNodeId) {
      showNotice('De cliënt zelf kan niet worden verwijderd.', 'error');
      return;
    }
    this.ubo = {
      ...(this.ubo as WwftStoredUboStructure),
      nodes: (this.ubo?.nodes ?? []).filter((n) => n.id !== id),
      edges: (this.ubo?.edges ?? []).filter((edge) => edge.from !== id && edge.to !== id),
    };
  }

  private _updateUboNode(nodeId: string, patch: Partial<WwftUboNode>): void {
    if (!this.ubo) return;
    this.ubo = {
      ...this.ubo,
      nodes: this.ubo.nodes.map((node) =>
        node.id === nodeId ? { ...node, ...patch } : node,
      ),
    };
  }

  private _updateUboIdentifier(
    nodeId: string,
    index: number,
    patch: Partial<WwftUboIdentifier>,
  ): void {
    const node = this.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const identifiers = [...(node.identifiers ?? [])];
    identifiers[index] = { ...identifiers[index], ...patch };
    this._updateUboNode(nodeId, { identifiers });
  }

  private _addUboIdentifier(nodeId: string): void {
    const node = this.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    this._updateUboNode(nodeId, {
      identifiers: [...(node.identifiers ?? []), { type: '', value: '' }],
    });
  }

  private _removeUboIdentifier(nodeId: string, index: number): void {
    const node = this.ubo?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    this._updateUboNode(nodeId, {
      identifiers: (node.identifiers ?? []).filter((_, itemIndex) => itemIndex !== index),
    });
  }

  private async _uboSave(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.ubo) return;
    const engine = this._uboEngine();
    const results = engine.calculateUBOs();
    const isUbo = new Map(results.map((r) => [r.nodeId, r.isUbo]));
    const assessment = this._uboAssessment();
    const structure: WwftStoredUboStructure = {
      nodes: (this.ubo.nodes ?? []).map((n) => ({
        ...n,
        isUbo: isUbo.get(n.id) ?? false,
      })),
      edges: this.ubo.edges ?? [],
      rootNodeId: this.ubo.rootNodeId,
      determinationStatus: assessment.determinationStatus,
      assessment,
    };
    try {
      await saveWwftUboStructure(
        this.dossierId,
        structure,
        this.draft?.client_id ?? 0,
      );
      this.ubo = structure;
      showNotice('UBO-structuur opgeslagen.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'UBO-structuur opslaan mislukt.',
        'error',
      );
    }
  }

  private _hasLegacySoleProprietorUbo(): boolean {
    if (this._uboVisible || !this.ubo) return false;
    const nodes = this.ubo.nodes ?? [];
    const edges = this.ubo.edges ?? [];
    return nodes.length > 1 || edges.length > 0 || nodes.some((node) => node.isUbo);
  }

  private async _clearLegacySoleProprietorUbo(): Promise<void> {
    if (!this.draft || !this._hasLegacySoleProprietorUbo()) return;
    const emptyStructure: WwftStoredUboStructure = {
      nodes: [],
      edges: [],
      rootNodeId: '',
      determinationStatus: 'NOT_INVESTIGATED',
      assessment: {
        uboIdentified: false,
        gaps: [],
        complexStructure: false,
        determinationStatus: 'NOT_INVESTIGATED',
        legalBasis: [],
      },
    };
    try {
      await saveWwftUboStructure(
        this.dossierId,
        emptyStructure,
        this.draft.client_id,
      );
      this.ubo = emptyStructure;
      notifyWwftChanged();
      showNotice('De oude UBO-graaf is geleegd; de wijziging staat in de audittrail.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Oude UBO-gegevens wissen mislukt.',
        'error',
      );
    }
  }

  /* ───────────── Render ───────────── */

  private _renderSteps(d: WwftDossierDetail, currentStep: number) {
    const applicable = this._applicableStepNumbers();
    const excluded = WWFT_STEPS.filter((def) => !applicable.includes(def.number));
    const category = d.workflow?.client_category ?? 'rechtspersoon';
    return html`
      <section class="wwft-step-list">
        <h4>Onderzoekstappen</h4>
        <p class="field-hint">
          Bewaar al het bewijs in de vaste map ${WWFT_STORAGE_FOLDER}. Gebruik per
          stap de aangegeven bestandsnaam met het stapnummer als prefix. WWFT- en
          AMLR-stappen verwijzen naar dezelfde brongegevens in het dossier; de
          stapnotities hieronder verschillen per regime.
        </p>
        ${excluded.length > 0
          ? html`
              <div class="wwft-applicability-note" data-applicability-note>
                <p>
                  <strong>Niet van toepassing voor deze cliënt:</strong>
                  ${excluded.map((def) => def.title).join(', ')}.
                </p>
                <p class="field-hint">
                  ${category === 'eenmanszaak'
                    ? 'Een eenmanszaak heeft geen eigendoms- en zeggenschapsstructuur en geen tekenbevoegden naast de ondernemer; UBO-bepaling geldt alleen voor niet-natuurlijke personen. De KvK-controle en de overige stappen blijven van toepassing.'
                    : 'Voor een natuurlijke persoon geldt het cliëntenonderzoek via de identificatie en verificatie en de stappen hieronder; de structuurstappen (KvK, organogram, tekenbevoegden en UBO) gelden alleen voor entiteiten.'}
                </p>
              </div>
            `
          : ''}
        ${WWFT_STEPS.map((def) => {
          const step = d.steps.find((s) => s.step_number === def.number);
          if (!applicable.includes(def.number) || !step) return html``;
          const isCurrent = def.number === currentStep;
          return html`
            <details class="wwft-step" data-step-number=${def.number} ?open=${isCurrent}>
              <summary>
                <span class="wwft-step-nr">${def.number}</span>
                <span class="wwft-step-title">${def.title}</span>
                <span class="w-badge w-step-${step.status}"
                  >${step.status === 'open'
                    ? 'Open'
                    : step.status === 'in_progress'
                      ? 'In onderzoek'
                      : 'Gereed'}</span
                >
              </summary>
              <div class="wwft-step-body">
                <p class="field-hint">${def.description}</p>
                ${def.amlr && this._regime === 'AMLR'
                  ? html`<p class="w-amlr">${def.amlr}</p>`
                  : ''}
                ${this._renderStepSpecificContent(def.number)}
                <div class="wwft-grid">
                  <div class="form-group">
                    <label>Status</label>
                    <select
                      .value=${step.status}
                      @change=${(e: Event) =>
                        this._setStep(def.number, {
                          status: (e.target as HTMLSelectElement)
                            .value as WwftStepStatus,
                        })}
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In onderzoek</option>
                      <option value="gereed">Gereed</option>
                    </select>
                  </div>
                  <div class="form-group">
                    <label>Opslag in permanent dossier</label>
                    <p class="field-hint" data-wwft-storage-hint>
                      Bewaar het bewijs in <strong>${WWFT_STORAGE_FOLDER}</strong> als
                      <code>${wwftFileNameHint(def.number, def.title)}</code>; gebruik
                      <code>99</code> voor overige stukken.
                    </p>
                  </div>
                  <div class="form-group">
                    <label>Bestandsnaam / bronverwijzing</label>
                    <input
                      type="text"
                      maxlength="255"
                      placeholder=${`P0 - WWFT\\${String(def.number).padStart(2, '0')} - ${def.title} - <naam> - 2026-10-08`}
                      .value=${step.reference_detail ?? ''}
                      @input=${(e: Event) =>
                        this._setStep(def.number, {
                          reference_detail: (e.target as HTMLInputElement).value,
                        })}
                    />
                  </div>
                </div>
                <div class="form-group">
                  <label>${def.extraLabel ?? 'Extra gegevens'}</label>
                  <textarea
                    rows="2"
                    placeholder=${def.extraPlaceholder ?? ''}
                    .value=${(step.data?.extra as string) ?? ''}
                    @input=${(e: Event) =>
                      this._setStep(def.number, {
                        data: {
                          ...(step.data ?? {}),
                          extra: (e.target as HTMLTextAreaElement).value,
                        },
                      })}
                  ></textarea>
                </div>
                <div class="form-group">
                  <label>Opmerkingen</label>
                  <textarea
                    rows="2"
                    .value=${step.notes ?? ''}
                    @input=${(e: Event) =>
                      this._setStep(def.number, {
                        notes: (e.target as HTMLTextAreaElement).value,
                      })}
                  ></textarea>
                </div>
                ${step.completed_at
                  ? html`<p class="field-hint">
                      Afgerond op ${formatDateTimeNL(step.completed_at)}.
                    </p>`
                  : ''}
              </div>
            </details>
          `;
        })}
      </section>
    `;
  }

  private _renderStepSpecificContent(stepNumber: number) {
    const wf = this.draft?.workflow;
    switch (stepNumber) {
      case 4:
        return this._renderUbo();
      case 5:
        return html`
          <div class="wwft-step-module">
            <div class="form-group">
              <label for="wwft-purpose">Doel en aard van de zakelijke relatie</label>
              <textarea
                id="wwft-purpose"
                rows="3"
                maxlength="2000"
                .value=${this.draft?.purpose ?? ''}
                @input=${(e: Event) =>
                  this._setDraftField('purpose', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
          </div>
        `;
      case 6:
        return this._renderRiskAssessment();
      case 7:
        return html`
          <div class="wwft-step-module wwft-conclusion">
            <div class="form-group">
              <label for="wwft-conclusion">Conclusie</label>
              <textarea
                id="wwft-conclusion"
                rows="4"
                placeholder="Samenvatting van bevindingen en de conclusie van het cliëntenonderzoek."
                .value=${this.draft?.conclusion ?? ''}
                @input=${(e: Event) =>
                  this._setDraftField('conclusion', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
            <div class="form-group">
              <label for="wwft-decision">Beslissing</label>
              <textarea
                id="wwft-decision"
                rows="2"
                placeholder="Bijv. relatie aangegaan met standaard cliëntenonderzoek."
                .value=${this.draft?.decision ?? ''}
                @input=${(e: Event) =>
                  this._setDraftField('decision', (e.target as HTMLTextAreaElement).value)}
              ></textarea>
            </div>
            <p class="field-hint">
              Dit dossier vormt het bewijsmateriaal voor de toezichthouder.
              Elke wijziging wordt daarnaast in het auditlog vastgelegd.
            </p>
          </div>
        `;
      case 8:
        return html`
          <div class="wwft-step-module wwft-review">
            <div class="form-group">
              <label for="wwft-last-review">Laatste reviewdatum</label>
              <input
                id="wwft-last-review"
                type="date"
                .value=${this.draft?.last_review_date ?? ''}
                @input=${(e: Event) =>
                  this._setDraftField('last_review_date', (e.target as HTMLInputElement).value)}
              />
              <p class="field-hint">
                Wanneer zijn de cliëntgegevens voor het laatst geactualiseerd?
                Deze datum is het anker voor de volgende review.
              </p>
            </div>
            <div class="form-group">
              <label for="wwft-next-review">Volgende review</label>
              <input
                id="wwft-next-review"
                type="date"
                readonly
                .value=${wf?.derived_review_date ?? ''}
              />
              <p class="field-hint">
                Wordt door het systeem bepaald: ${wf?.review_interval_months ?? 0} maanden
                na ${wf?.review_anchor_date ? formatDateNL(wf.review_anchor_date) : '—'} volgens het kantoorbeleid
                (hoog risico 1 jaar, standaard 2 jaar, laag 5 jaar).
                ${wf && !wf.review_in_policy
                  ? html`De opgeslagen datum (${wf?.next_review_date ? formatDateNL(wf.next_review_date) : 'geen'}) wijkt hiervan af
                      en wordt bij het opslaan gecorrigeerd.`
                  : ''}
              </p>
            </div>
          </div>
        `;
      default:
        return nothing;
    }
  }

  private _renderRiskAssessment() {
    return html`
      <div class="wwft-step-module wwft-risk-assessment">
        <p class="field-hint">
          Vink de indicatoren aan die op deze relatie van toepassing zijn.
          Het systeem doet een voorstel; je kunt de klasse daarna aanpassen.
        </p>

        ${this._override
          ? html`<p class="field-hint">Je wijkt af van het voorstel. <span class="field-hint">Uw reden: ${this.draft?.risk_reason ?? ''}</span></p>`
          : ''}

        ${WWFT_RISK_GROUPS.map(
          (group) => html`
            <div class="wwft-risk-group">
              <h5>${group.label}</h5>
              <div class="wwft-check-list">
                ${WWFT_RISK_FACTORS.filter((f) => f.group === group.key).map(
                  (f) => html`
                    <label class="wwft-check">
                      <input
                        type="checkbox"
                        .checked=${this.factors.includes(f.code)}
                        @change=${() => this._toggleFactor(f.code)}
                      />
                      <span class="checkmark" aria-hidden="true"></span>
                      <span>${f.label}</span>
                    </label>
                  `,
                )}
              </div>
            </div>
          `,
        )}

        <div class="wwft-risk-result">
          ${this._selectedFactorsDisplay()
            ? html`<p class="field-hint">${this._selectedFactorsDisplay()}. <em>Deze factoren bepalen het risicoprofiel.</em></p>`
            : ''}
          <div class="form-group">
            <label for="wwft-risk-class">Risicoklasse</label>
            <select
              id="wwft-risk-class"
              .value=${this.riskClassDraft}
              @change=${this._setRiskClass}
            >
              ${Object.entries(WWFT_RISK_LABELS).map(
                ([value, meta]) => html`<option value=${value}>${meta.label}</option>`,
              )}
            </select>
            <p class="field-hint">
              Voorstel van het systeem:
              <span class="w-badge ${WWFT_RISK_LABELS[this._suggested].cls}"
                >${WWFT_RISK_LABELS[this._suggested].label}</span
              >
              ${this._override ? ' — je wijkt af van dit voorstel.' : ''}
            </p>
          </div>
          ${this._override
            ? html`
                <div class="form-group">
                  <label for="wwft-risk-reason">Reden afwijking</label>
                  <input
                    id="wwft-risk-reason"
                    type="text"
                    maxlength="1000"
                    .value=${this.draft?.risk_reason ?? ''}
                    @input=${(e: Event) =>
                      this._setDraftField('risk_reason', (e.target as HTMLInputElement).value)}
                  />
                </div>
              `
            : ''}
        </div>
      </div>
    `;
  }

  private _renderWorkflow(d: WwftDossierDetail) {
    const wf = d.workflow;
    if (!wf) return nothing;
    const applicable = wf.applicable_steps?.length ? wf.applicable_steps : WWFT_STEPS.map((s) => s.number);
    const completedSteps = Math.max(0, applicable.length - wf.missing_steps.length);
    const openSteps = wf.missing_steps
      .map((stepNumber) => WWFT_STEPS.find((step) => step.number === stepNumber)?.title ?? `Stap ${stepNumber}`)
      .join(', ');
    const additionalBlockers = wf.approval_blocked_reasons.filter(
      (reason) =>
        !/^Alle (toepasselijke |\d+ )?stappen dienen gereed te zijn/i.test(reason) &&
        !(wf.blocking_measures.length > 0 && /^Niet alle verplichte maatregelen zijn afgerond/i.test(reason)),
    );
    // Teller = het aantal regels dat de gebruiker onder 'Openstaande punten'
    // ziet. De openstaande stappen staan daar als één regel, dus die tellen
    // als 1; elk overig blokkadepunt als één regel. De vorige telling sommeerde
    // het aantal openstaande stappen bij de overige blokkades, waardoor bij
    // "0 van 8 stappen afgerond" een teller van 13 boven 8 stappen verscheen.
    const blockerCount =
      Number(wf.missing_steps.length > 0) +
      additionalBlockers.length +
      wf.blocking_measures.length +
      wf.open_cdd_failures.length +
      Number(wf.review_due);
    /**
     * Drie toestanden in plaats van twee. Een vers, leeg dossier is géén
     * blokkade: het is het normale begin van het onderzoek. Alleen blokkades
     * die zich niet vanzelf oplossen (verstreken reviewdatum, vereiste tweede
     * beoordeling, ontbrekende senior-goedkeuring, open CDD-failures) krijgen
     * de alarmerende 'Systeemblokkade'; de rest is werk dat nog gedaan moet
     * worden en heet 'In opbouw'.
     */
    const hardBlocked =
      wf.review_due ||
      wf.open_cdd_failures.length > 0 ||
      wf.approval_blocked_reasons.some((reason) =>
        /tweede beoordelaar is verplicht|reviewer mag niet dezelfde persoon zijn|senior-goedkeuring ontbreekt/i.test(
          reason,
        ),
      );
    const badge = wf.approval_ready
      ? { cls: 'is-ready', label: 'Geen systeemblokkade' }
      : hardBlocked
        ? { cls: 'is-blocked', label: 'Systeemblokkade' }
        : { cls: 'is-draft', label: 'In opbouw' };
    return html`
      <section class="wwft-workflow-summary ${badge.cls}">
        <div class="wwft-workflow-heading">
          <h4>Goedkeuringscheck</h4>
          <span class="wwft-workflow-status">${badge.label}</span>
        </div>
        <div class="wwft-workflow-progress">
          <strong>${completedSteps} van ${applicable.length} stappen afgerond</strong>
          <div class="w-progress" aria-hidden="true">
            <span style="width:${Math.round((completedSteps / applicable.length) * 100)}%"></span>
          </div>
        </div>
        ${!wf.approval_ready
          ? html`
              <details class="wwft-workflow-details">
                <summary>Openstaande punten (${blockerCount})</summary>
                <div class="wwft-workflow-blockers">
                  <ul>
                    ${wf.missing_steps.length > 0
                      ? html`<li><strong>Nog af te ronden:</strong> ${openSteps}</li>`
                      : ''}
                    ${additionalBlockers.map(
                      (reason) => html`<li>${reason}</li>`,
                    )}
                    ${wf.blocking_measures.map(
                      (measure) => html`<li>${measure.label ?? measure.measure_id ?? measure.type} — ${measure.status ?? 'Open'}</li>`,
                    )}
                    ${wf.open_cdd_failures.map(
                      (failure) => html`<li>Openstaand CDD-onderzoekspunt: ${failure.type ?? failure.failure_id ?? ''}</li>`,
                    )}
                    ${wf.review_due
                      ? html`<li>De reviewdatum is verstreken; herbeoordeling is nodig.</li>`
                      : ''}
                  </ul>
                </div>
              </details>
            `
          : html`<p class="wwft-workflow-ready">Er zijn geen blokkades geregistreerd in het systeem.</p>`}
        ${this._renderRetention(wf, d.dossier_status)}
      </section>
    `;
  }

  /**
   * Bewaartermijn (F7). Puur informatief: het systeem verwijdert niets.
   *
   * De bewaartermijn is een plicht ná het einde van de relatie. Zolang die
   * relatie loopt is er geen termijn, geen deadline en geen handeling: het
   * dossier toont dan niets, in plaats van een "openstaand punt" dat suggereert
   * dat er nog iets te doen valt. Pas bij een geweigerd dossier zonder
   * weigeringsdatum is het wél een openstaand punt, omdat dan een datum
   * ontbreekt die de termijn bepaalt.
   */
  private _renderRetention(wf: WwftWorkflowSnapshot, dossierStatus: string) {
    const retention = wf.retention;
    if (!retention) return nothing;
    const years = retention.policy_years;
    if (!retention.eligible) {
      if (dossierStatus !== 'geweigerd') return nothing;
      return html`<p class="wwft-retention is-due">
        Het dossier is geweigerd, maar de datum van de weigering ontbreekt.
        Zonder die datum kan de bewaartermijn van ${years} jaar niet worden
        berekend.
      </p>`;
    }
    const basis = retention.basis === 'relationship_refused_at' ? 'geweigerd' : 'beëindigd';
    if (retention.overdue) {
      return html`<p class="wwft-retention is-overdue">
        <strong>Bewaartermijn verstreken op
          ${formatDateNL(retention.retention_until ?? '')}</strong
        >
        (${years} jaar na ${basis} op ${formatDateNL(retention.base_date ?? '')}).
        Er is niets verwijderd of geanonimiseerd; leg een bewaarbesluit vast voordat
        gegevens worden verwijderd.
      </p>`;
    }
    const days = retention.days_remaining ?? 0;
    const urgency = days <= 30 ? 'is-due' : 'is-active';
    return html`<p class="wwft-retention ${urgency}">
      Bewaartermijn loopt af op ${formatDateNL(retention.retention_until ?? '')}
      (${years} jaar na ${basis} op ${formatDateNL(retention.base_date ?? '')}, over ${days}
      ${days === 1 ? 'dag' : 'dagen'}).
    </p>`;
  }

  /**
   * Onderwerpen voor Open Source Research: de cliënt, alle UBO-nodes van
   * het type persoon, en de gevolmachtigden uit de identificatie-registratie.
   */
  private _osrSubjects(): WwftOsrSubject[] {
    const d = this.draft;
    if (!d) return [];
    const subjects: WwftOsrSubject[] = [];
    subjects.push({
      type: 'CLIENT',
      id: 'client',
      label: d.client_name,
      kvkNumber: d.kvk_number ?? null,
    });
    const uboNodes = this.ubo?.nodes ?? [];
    for (const node of uboNodes) {
      if (node.type !== 'PERSON' && node.type !== 'ENTITY') continue;
      subjects.push({
        type: 'UBO',
        id: `ubo:${node.id}`,
        label: node.name,
        city: node.address?.city ?? null,
        birthYear: node.dateOfBirth ? String(node.dateOfBirth).slice(0, 4) : null,
        kvkNumber: node.identifiers?.find((i) => i.type === 'kvk')?.value ?? null,
      });
    }
    for (const person of this.identities) {
      if (person.role !== 'REPRESENTATIVE') continue;
      subjects.push({
        type: 'AUTHORIZED_PERSON',
        id: `auth:${person.personKey ?? person.fullName}`,
        label: person.fullName,
        city: person.city ?? null,
      });
    }
    return subjects;
  }

  private _osrResearchStatusChanged(status: WwftOsrResearch['status']): void {
    void this._saveOsrResearch(status, this.osr.research?.nextSearchAt ?? null);
  }

  private async _saveOsrResearch(status: WwftOsrResearch['status'], nextSearchAt: string | null): Promise<void> {
    try {
      const id = await saveWwftOsrResearch(this.dossierId, status, nextSearchAt);
      this.osr = {
        ...this.osr,
        research: {
          ...(this.osr.research ?? { id: undefined, dossierId: this.dossierId, status, nextSearchAt, lastRunAt: null, lastRunBy: null, reviewedBy: null, reviewedAt: null, hits: [] }),
          id,
          status,
          nextSearchAt,
          lastRunAt: status === 'IN_PROGRESS' ? new Date().toISOString() : this.osr.research?.lastRunAt ?? null,
        },
      };
      showNotice('Open source researchstatus opgeslagen.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Opslaan mislukt.', 'error');
    }
  }

  private async _logOsrSearch(subject: WwftOsrSubject, category: WwftOsrCategoryKey): Promise<void> {
    const query = buildOsrQuery(subject, category);
    try {
      await saveWwftOsrResearch(this.dossierId, this.osr.research?.status ?? 'IN_PROGRESS', this.osr.research?.nextSearchAt ?? null, {
        subjectType: subject.type,
        subjectId: subject.id,
        subjectLabel: subject.label,
        category,
        query,
      });
      this.osr = {
        ...this.osr,
        research: {
          ...(this.osr.research ?? { id: undefined, dossierId: this.dossierId, status: 'IN_PROGRESS', nextSearchAt: null, lastRunAt: null, lastRunBy: null, reviewedBy: null, reviewedAt: null, hits: [] }),
          status: 'IN_PROGRESS',
          lastRunAt: new Date().toISOString(),
        },
      };
      showNotice('Zoekopdracht geregistreerd in het overzicht.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Zoekopdracht niet geregistreerd.', 'error');
    }
  }

  private async _saveOsrHit(hit: WwftOsrHit, subject: WwftOsrSubject): Promise<void> {
    try {
      const id = await saveWwftOsrHit(this.dossierId, hit);
      const saved: WwftOsrHit = { ...hit, id };
      const key = (h: WwftOsrHit) =>
        h.subjectId === subject.id && h.subjectType === subject.type && h.category === hit.category;
      this.osr = {
        ...this.osr,
        hits: this.osr.hits.some(key)
          ? this.osr.hits.map((h) => (key(h) ? saved : h))
          : [saved, ...this.osr.hits],
      };
      showNotice('Bevinding opgeslagen.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Bevinding niet opgeslagen.', 'error');
    }
  }

  private async _reviewOsrHit(hit: WwftOsrHit, outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT'): Promise<void> {
    if (hit.id == null) return;
    try {
      await reviewWwftOsrHit(this.dossierId, hit.id, outcome);
      this.osr = {
        ...this.osr,
        hits: this.osr.hits.map((h) =>
          h.id === hit.id
            ? { ...h, outcome, confirmedAt: new Date().toISOString(), confirmedBy: store.currentUser?.id ?? null }
            : h,
        ),
      };
      showNotice(`Bevinding bevestigd als ${OSR_OUTCOME_LABELS[outcome].label}.`, 'success');
      notifyWwftChanged();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Bevestigen mislukt.', 'error');
    }
  }

  private _osrHitFor(subject: WwftOsrSubject, category: WwftOsrCategoryKey): WwftOsrHit {
    return (
      this.osr.hits.find(
        (h) => h.subjectId === subject.id && h.subjectType === subject.type && h.category === category,
      ) ?? {
        dossierId: this.dossierId,
        subjectType: subject.type,
        subjectId: subject.id,
        subjectLabel: subject.label,
        category,
        query: buildOsrQuery(subject, category),
        sourceName: '',
        url: null,
        title: null,
        foundAt: null,
        foundByName: '',
        identityMatch: '',
        sourceType: '',
        sourceReliability: '',
        wwftRelevance: '',
        relevanceNote: null,
        riskFactorCategory: '',
        outcome: 'PENDING',
        confirmedBy: null,
        confirmedAt: null,
      }
    );
  }

  private _setOsrHitDraft(subject: WwftOsrSubject, category: WwftOsrCategoryKey, patch: Partial<WwftOsrHit>): void {
    const index = this.osr.hits.findIndex(
      (h) => h.subjectId === subject.id && h.subjectType === subject.type && h.category === category,
    );
    const current = this._osrHitFor(subject, category);
    const updated = { ...current, ...patch };
    const hits = [...this.osr.hits];
    if (index >= 0) {
      hits[index] = updated;
    } else if (Object.values(patch).some((v) => v !== '' && v !== null)) {
      hits.unshift(updated);
    }
    this.osr = { ...this.osr, hits };
  }

  private _canReviewOsr(): boolean {
    if (!store.currentUser) return false;
    if (store.currentUser.role === 'beheerder') return true;
    return this.reviewerId === store.currentUser.id;
  }

  private _renderOsr() {
    const subjects = this._osrSubjects();
    return html`
      <section class="wwft-osr-section">
        <h4>Open Source Research</h4>
        <p class="field-hint">
          Handmatig onderzoeksinstrument met voorgedefinieerde zoekopdrachten. Een hit
          is nog geen risicofactor: pas een bevestigde, relevante integriteit-bevinding
          wordt onderbouwd als negatieve berichtgeving (RF_ADVERSE) vastgelegd. Valideer
          altijd eerst of het om hetzelfde subject gaat (identiteitsmatch).
        </p>
        ${this.osrError
          ? html`<p class="field-error" role="alert">${this.osrError}</p>`
          : ''}
        ${
          this.osr.research
            ? html`
                <div class="wwft-grid wwft-osr-status">
                  <div class="form-group">
                    <label for="wwft-osr-status">Status onderzoek</label>
                    <select
                      id="wwft-osr-status"
                      .value=${this.osr.research.status}
                      @change=${(e: Event) =>
                        this._osrResearchStatusChanged((e.target as HTMLSelectElement).value as WwftOsrResearch['status'])}
                    >
                      ${Object.entries(OSR_STATUS_LABELS).map(([value, meta]) => html`
                        <option value=${value}>${meta.label}</option>
                      `)}
                    </select>
                  </div>
                  <div class="form-group">
                    <label for="wwft-osr-next">Heronderzoek uiterlijk</label>
                    <input
                      id="wwft-osr-next"
                      type="date"
                      .value=${this.osr.research.nextSearchAt ?? ''}
                      @change=${(e: Event) =>
                        this._saveOsrResearch(this.osr.research?.status ?? 'IN_PROGRESS', (e.target as HTMLInputElement).value || null)}
                    />
                  </div>
                </div>
              `
            : html`
                <div class="wwft-actions">
                  <button
                    class="btn-sm"
                    type="button"
                    @click=${() => this._saveOsrResearch('IN_PROGRESS', null)}
                  >
                    Start onderzoek
                  </button>
                </div>
              `
        }
        ${subjects.length === 0
          ? html`<p class="field-hint">Geen onderwerpen beschikbaar voor dit dossier.</p>`
          : ''}
        ${subjects.map((subject) => {
          const subjectKey = `${subject.type}:${subject.id}`;
          return html`
            <details class="wwft-osr-subject" data-osr-subject=${subjectKey}>
              <summary>
                <strong>${OSR_SUBJECT_LABELS[subject.type]}: ${subject.label}</strong>
              </summary>
              <div class="wwft-osr-subject-actions">
                <a
                  class="btn-sm"
                  href=${osrSearchUrl('google', buildOsrCombinedQuery(subject))}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Brede zoekopdracht met alle categorie-trefwoorden in één keer"
                >
                  Alle categorieën in Google
                </a>
                <a
                  class="btn-sm"
                  href=${osrSearchUrl('opensanctions', subject.label)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenSanctions
                </a>
              </div>
              <div class="wwft-osr-query-list">
                ${OSR_CATEGORIES.map((category) => {
                  const hit = this._osrHitFor(subject, category.key);
                  const q = buildOsrQuery(subject, category.key);
                  const outcomeMeta = OSR_OUTCOME_LABELS[hit.outcome];
                  return html`
                    <div class="wwft-osr-query-row">
                      <div class="wwft-osr-query-meta">
                        <strong>${category.label}</strong>
                        <span class="w-badge ${outcomeMeta.cls}">${outcomeMeta.label}</span>
                      </div>
                      <code class="wwft-osr-query">${q}</code>
                      <div class="wwft-osr-query-actions">
                        <a
                          class="btn-sm"
                          href=${osrSearchUrl('google', q)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Zoek in Google
                        </a>
                        <button class="btn-sm" type="button" @click=${() => this._logOsrSearch(subject, category.key)}>
                          Zoekopdracht geregistreerd
                        </button>
                      </div>
                      <fieldset class="wwft-osr-hit-form">
                        <legend>Bevinding (optioneel)</legend>
                        <div class="wwft-grid">
                          <label class="form-group">Bron (naam)
                            <input type="text" maxlength="255" .value=${hit.sourceName} @input=${(e: Event) => this._setOsrHitDraft(subject, category.key, { sourceName: (e.target as HTMLInputElement).value } as Partial<WwftOsrHit>)} />
                          </label>
                          <label class="form-group">URL
                            <input type="url" maxlength="1024" .value=${hit.url ?? ''} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { url: (e.target as HTMLInputElement).value || null } as Partial<WwftOsrHit>)} />
                          </label>
                          <label class="form-group">Identiteitsmatch
                            <select .value=${hit.identityMatch} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { identityMatch: (e.target as HTMLSelectElement).value as WwftOsrHit['identityMatch'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_IDENTITY_MATCH_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Brontype
                            <select .value=${hit.sourceType} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { sourceType: (e.target as HTMLSelectElement).value as WwftOsrHit['sourceType'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_SOURCE_TYPE_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Bronbetrouwbaarheid
                            <select .value=${hit.sourceReliability} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { sourceReliability: (e.target as HTMLSelectElement).value as WwftOsrHit['sourceReliability'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_SOURCE_RELIABILITY_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Relevantie
                            <select .value=${hit.wwftRelevance} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { wwftRelevance: (e.target as HTMLSelectElement).value as WwftOsrHit['wwftRelevance'] } as Partial<WwftOsrHit>)}>
                              <option value="">—</option>
                              ${Object.entries(OSR_RELEVANCE_LABELS)
                                .filter(([k]) => k !== '')
                                .map(([value, label]) => html`<option value=${value}>${label}</option>`)}
                            </select>
                          </label>
                          <label class="form-group">Risicocategorie
                            <select .value=${hit.riskFactorCategory} @change=${(e: Event) => this._setOsrHitDraft(subject, category.key, { riskFactorCategory: (e.target as HTMLSelectElement).value as WwftOsrHit['riskFactorCategory'] } as Partial<WwftOsrHit>)}>
                              <option value="">Geen risicofactor</option>
                              <option value="integriteit">Integriteit</option>
                            </select>
                          </label>
                          <label class="form-group wwft-osr-full">Toelichting
                            <textarea maxlength="4000" rows="2" .value=${hit.relevanceNote ?? ''} @input=${(e: Event) => this._setOsrHitDraft(subject, category.key, { relevanceNote: (e.target as HTMLTextAreaElement).value } as Partial<WwftOsrHit>)}></textarea>
                          </label>
                        </div>
                        <div class="wwft-actions">
                          <button class="btn-sm" type="button" @click=${() => this._saveOsrHit(this._osrHitFor(subject, category.key), subject)}>
                            Bevinding opslaan
                          </button>
                        </div>
                        ${this._canReviewOsr() && hit.id != null
                          ? html`
                              <div class="wwft-actions">
                                <button class="btn-sm" type="button" @click=${() => this._reviewOsrHit(hit, 'HIT')}>Bevestig als bevinding</button>
                                <button class="btn-sm" type="button" @click=${() => this._reviewOsrHit(hit, 'CLEAR')}>CLEAR (false positive)</button>
                                <button class="btn-sm" type="button" @click=${() => this._reviewOsrHit(hit, 'INCONCLUSIVE')}>Onbeslist</button>
                              </div>
                            `
                          : hit.confirmedAt
                            ? html`<p class="field-hint">Bevestigd op ${formatDateTimeNL(hit.confirmedAt)}.</p>`
                            : hit.id != null
                              ? html`<p class="field-hint">Alleen de reviewer of beheerder kan deze bevinding bevestigen.</p>`
                              : ''}
                        ${hit.relevanceNote
                          ? html`<p class="field-hint wwft-osr-note">
                              ${hit.title ? html`<strong>${hit.title}</strong> — ` : ''}${hit.relevanceNote}
                            </p>`
                          : ''}
                      </fieldset>
                    </div>
                  `;
                })}
              </div>
            </details>
          `;
        })}
      </section>
    `;
  }

  /**
   * Identificatie en verificatie van natuurlijke personen (Wwft art. 10-13).
   * Eigen onderdeel naast de onderzoeksstappen: de gegevens horen bij de
   * identiteit van de persoon, niet bij het onderzoek naar de cliënt.
   */
  private _renderIdentities() {
    const wf = this.draft?.workflow;
    const expiredCount = this.identities.filter((person) => person.documentExpired).length;
    const roles = Object.keys(WWFT_IDENTITY_ROLE_LABELS) as WwftIdentityRole[];
    const documentTypes = Object.keys(
      WWFT_IDENTITY_DOCUMENT_TYPE_LABELS,
    ) as WwftIdentityDocumentType[];
    const genders = Object.keys(WWFT_IDENTITY_GENDER_LABELS) as WwftIdentityGender[];
    return html`
      <section class="wwft-identity-section">
        <h4>Identificatie en verificatie</h4>
        <p class="field-hint">
          Leg per natuurlijk persoon vast wie het is en op welk identiteitsbewijs
          dat is vastgesteld (Wwft art. 10-13). Vakken met een * zijn verplicht;
          rol en bewijssoort staan via de keuzelijst altijd ingesteld. Minstens
          één registratie is vereist om dit dossier goed te keuren. Een verlopen
          bewijs blokkeert goedkeuring. Een BSN wordt hier bewust niet
          vastgelegd: dat is geen WWFT-identificatie-eis en als nationaal
          identificatienummer hoort het (gevoelige persoonsgegevens) alleen
          buiten dit dossier.
        </p>
        ${this.identityLoadError
          ? html`<p class="field-error" role="alert">
              Identificatiegegevens konden niet worden geladen. Zonder deze lijst
              is niet vast te stellen of de cliënt is geïdentificeerd. Herlaad de
              pagina voordat u een conclusie treft.
            </p>`
          : ''}
        ${this.identities.length === 0
          ? html`<p class="field-hint">
              Nog geen persoon geïdentificeerd.
            </p>`
          : html`
              <ul class="wwft-identity-list">
                ${this.identities.map((person, index) => this._renderIdentityRow(person, index, roles, documentTypes, genders))}
              </ul>
            `}
        ${expiredCount > 0
          ? html`<p class="field-error" role="alert">
              ${expiredCount === 1
                ? 'Er is een identiteitsbewijs verlopen.'
                : `Er zijn ${expiredCount} identiteitsbewijzen verlopen.`}
              Leg de heridentificatie vast voordat u het dossier goedkeurt.
            </p>`
          : ''}
        <div class="wwft-identity-actions">
          <button type="button" class="btn-sm" @click=${() => this._addIdentity()}>
            Persoon toevoegen
          </button>
          <button
            type="button"
            class="btn"
            ?disabled=${this.identitySaving || this.identityLoadError}
            @click=${() => void this._saveIdentities()}
          >
            ${this.identitySaving ? 'Bezig…' : 'Identificatie opslaan'}
          </button>
        </div>
        ${wf?.identity_verifications?.length
          ? html`<p class="field-hint">
              ${wf.identity_verifications.length === 1
                ? '1 persoon'
                : `${wf.identity_verifications.length} personen`}
              vastgelegd in het dossier. Een dossier kan niet worden goedgekeurd
              zonder vastgelegde identificatie.
            </p>`
          : html`<p class="field-hint">
              Het dossier bevat nog geen vastgelegde identificatie en kan daarom
              niet worden goedgekeurd.
            </p>`}
      </section>
    `;
  }

  private _renderIdentityRow(
    person: WwftIdentityVerification,
    index: number,
    roles: WwftIdentityRole[],
    documentTypes: WwftIdentityDocumentType[],
    genders: WwftIdentityGender[],
  ) {
    const set = (field: keyof WwftIdentityVerification) => (e: Event) =>
      this._setIdentityField(index, field, (e.target as HTMLInputElement).value);
    const label = person.fullName?.trim() || `Persoon ${index + 1}`;
    const isPersisted = Boolean(person.personKey);
    const badgeText = person.documentExpired
      ? 'Bewijs verlopen'
      : isPersisted
        ? 'Vastgelegd'
        : 'Nog niet opgeslagen';
    return html`
      <li class="wwft-identity-item${person.documentExpired ? ' is-expired' : ''}">
        <details ?open=${person.documentExpired}>
          <summary>
            <span class="wwft-identity-name">${label}</span>
            <span class="w-badge w-step-${person.documentExpired ? 'blocked' : isPersisted ? 'gereed' : 'open'}"
              >${badgeText}</span
            >
          </summary>
          <div class="wwft-step-body">
            ${person.documentExpired
              ? html`<p class="field-error" role="alert">
                  Het identiteitsbewijs is verlopen op
                  ${formatDateNL(person.documentValidUntil)}. Leg een
                  heridentificatie vast.
                </p>`
              : ''}
            <div class="wwft-grid">
              <div class="form-group">
                <label for="wwft-identity-role-${index}">Rol</label>
                <select
                  id="wwft-identity-role-${index}"
                  .value=${person.role}
                  @change=${set('role')}
                >
                  ${roles.map(
                    (role) =>
                      html`<option value=${role}>${WWFT_IDENTITY_ROLE_LABELS[role]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-name-${index}">Voornamen en achternaam *</label>
                <input
                  id="wwft-identity-name-${index}"
                  type="text"
                  maxlength="200"
                  autocomplete="off"
                  required
                  .value=${person.fullName}
                  @input=${set('fullName')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-birthdate-${index}">Geboortedatum</label>
                <input
                  id="wwft-identity-birthdate-${index}"
                  type="date"
                  .value=${person.birthDate ?? ''}
                  @input=${set('birthDate')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-birthplace-${index}">Geboorteplaats</label>
                <input
                  id="wwft-identity-birthplace-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.birthPlace ?? ''}
                  @input=${set('birthPlace')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-gender-${index}">Geslacht</label>
                <select
                  id="wwft-identity-gender-${index}"
                  .value=${person.gender ?? ''}
                  @change=${set('gender')}
                >
                  <option value="">Niet vastgelegd</option>
                  ${genders.map(
                    (gender) =>
                      html`<option value=${gender}>${WWFT_IDENTITY_GENDER_LABELS[gender]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-nationality-${index}">Nationaliteit</label>
                <input
                  id="wwft-identity-nationality-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.nationality ?? ''}
                  @input=${set('nationality')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-address-${index}">Adres</label>
                <input
                  id="wwft-identity-address-${index}"
                  type="text"
                  maxlength="255"
                  autocomplete="off"
                  .value=${person.addressLine ?? ''}
                  @input=${set('addressLine')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-postal-${index}">Postcode</label>
                <input
                  id="wwft-identity-postal-${index}"
                  type="text"
                  maxlength="20"
                  autocomplete="off"
                  .value=${person.postalCode ?? ''}
                  @input=${set('postalCode')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-city-${index}">Woonplaats</label>
                <input
                  id="wwft-identity-city-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.city ?? ''}
                  @input=${set('city')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-phone-fixed-${index}">Telefoonnummer vast</label>
                <input
                  id="wwft-identity-phone-fixed-${index}"
                  type="text"
                  maxlength="40"
                  autocomplete="off"
                  .value=${person.phoneFixed ?? ''}
                  @input=${set('phoneFixed')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-phone-mobile-${index}">Telefoonnummer mobiel</label>
                <input
                  id="wwft-identity-phone-mobile-${index}"
                  type="text"
                  maxlength="40"
                  autocomplete="off"
                  .value=${person.phoneMobile ?? ''}
                  @input=${set('phoneMobile')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-email-${index}">E-mailadres</label>
                <input
                  id="wwft-identity-email-${index}"
                  type="email"
                  maxlength="254"
                  autocomplete="off"
                  .value=${person.email ?? ''}
                  @input=${set('email')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-method-${index}">Wijze van verificatie</label>
                <input
                  id="wwft-identity-method-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.verificationMethod ?? ''}
                  @input=${set('verificationMethod')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-doctype-${index}">Aard identiteitsbewijs</label>
                <select
                  id="wwft-identity-doctype-${index}"
                  .value=${person.documentType}
                  @change=${set('documentType')}
                >
                  ${documentTypes.map(
                    (type) =>
                      html`<option value=${type}>${WWFT_IDENTITY_DOCUMENT_TYPE_LABELS[type]}</option>`,
                  )}
                </select>
              </div>
              <div class="form-group">
                <label for="wwft-identity-docnumber-${index}">Nummer identiteitsbewijs *</label>
                <input
                  id="wwft-identity-docnumber-${index}"
                  type="text"
                  maxlength="100"
                  autocomplete="off"
                  required
                  .value=${person.documentNumber}
                  @input=${set('documentNumber')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docissued-${index}">Afgiftedatum</label>
                <input
                  id="wwft-identity-docissued-${index}"
                  type="date"
                  .value=${person.documentIssueDate ?? ''}
                  @input=${set('documentIssueDate')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docplace-${index}">Plaats van afgifte</label>
                <input
                  id="wwft-identity-docplace-${index}"
                  type="text"
                  maxlength="120"
                  autocomplete="off"
                  .value=${person.documentIssuePlace ?? ''}
                  @input=${set('documentIssuePlace')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-docvalid-${index}">
                  Geldigheid identiteitsbewijs *
                </label>
                <input
                  id="wwft-identity-docvalid-${index}"
                  type="date"
                  required
                  .value=${person.documentValidUntil ?? ''}
                  @input=${set('documentValidUntil')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-identified-${index}">Datum identificatie *</label>
                <input
                  id="wwft-identity-identified-${index}"
                  type="date"
                  required
                  .value=${person.identifiedAt ?? ''}
                  @input=${set('identifiedAt')}
                />
              </div>
              <div class="form-group">
                <label for="wwft-identity-evidence-${index}">Bewijsverwijzing</label>
                <input
                  id="wwft-identity-evidence-${index}"
                  type="text"
                  maxlength="255"
                  autocomplete="off"
                  placeholder="Map of document in het dossier"
                  .value=${person.evidenceReference ?? ''}
                  @input=${set('evidenceReference')}
                />
              </div>
            </div>
            <div class="wwft-identity-actions">
              <button
                type="button"
                class="btn-sm btn-danger"
                @click=${() => this._removeIdentity(index)}
              >
                Persoon verwijderen
              </button>
              ${person.identifiedBy
                ? html`<p class="field-hint">
                    Geïdentificeerd door gebruiker #${person.identifiedBy} op
                    ${formatDateNL(person.identifiedAt)}.
                  </p>`
                : ''}
            </div>
          </div>
        </details>
      </li>
    `;
  }

  private _renderSeniorApprovals() {
    const measures = this.mandatoryMeasures.filter((measure) => measure.requiresSeniorApproval);
    if (measures.length === 0) return nothing;
    const canApprove = store.currentUser?.role === 'senior_goedkeurder';
    return html`
      <section class="wwft-senior-approvals">
        <h4>Senior-goedkeuring</h4>
        ${measures.map((measure) => {
          const approval = measure.seniorApproval;
          const approverName = approval
            ? this.users.find((user) => user.id === approval.approvedBy)?.name ?? `Gebruiker #${approval.approvedBy}`
            : '';
          return html`
            <div class="wwft-senior-approval-item">
              <strong>${measure.label}</strong>
              ${approval
                ? html`<p>Goedgekeurd door ${approverName} op ${formatDateTimeNL(approval.approvedAt)}.</p>
                    <p class="field-hint">Toelichting: ${approval.note}</p>`
                : html`<p class="field-hint">Senior-goedkeuring vereist voor deze maatregel.</p>`}
              ${!approval && canApprove
                ? html`
                    <div class="form-group">
                      <label for="senior-approval-${measure.measureId}">Toelichting</label>
                      <textarea
                        id="senior-approval-${measure.measureId}"
                        rows="2"
                        maxlength="2000"
                        .value=${this.seniorApprovalNotes[measure.measureId] ?? ''}
                        @input=${(e: Event) =>
                          this._setSeniorApprovalNote(
                            measure.measureId,
                            (e.target as HTMLTextAreaElement).value,
                          )}
                      ></textarea>
                    </div>
                    <button
                      class="btn-sm"
                      type="button"
                      ?disabled=${!(this.seniorApprovalNotes[measure.measureId] ?? '').trim()}
                      @click=${() => void this._approveSeniorMeasure(measure.measureId)}
                    >
                      Goedkeuren als senior
                    </button>
                  `
                : ''}
            </div>
          `;
        })}
      </section>
    `;
  }

  private _renderUbo() {
    if (!this.ubo) return nothing;
    if (!this._uboVisible) {
      if (!this._hasLegacySoleProprietorUbo()) return nothing;
      return html`
        <section class="wwft-step-module wwft-ubo-legacy" role="status">
          <h5>Oude UBO-gegevens gevonden</h5>
          <p class="field-hint">
            De rechtsvorm is eenmanszaak. Een eenmanszaak heeft geen UBO-structuur;
            deze bestaande graaf wordt niet automatisch verwijderd. Leg de graaf
            expliciet leeg vast om de oude waarden in de audittrail te behouden.
          </p>
          <button
            class="btn-sm"
            type="button"
            @click=${() => void this._clearLegacySoleProprietorUbo()}
          >
            UBO-graaf leeg vastleggen
          </button>
        </section>
      `;
    }
    const nodes = this.ubo.nodes ?? [];
    const edges = this.ubo.edges ?? [];
    const assessment = this._uboAssessment();
    const results = this._uboEngine().calculateUBOs();
    const statusLabel =
      WWFT_UBO_STATUS_LABELS[assessment.determinationStatus] ??
      assessment.determinationStatus;
    const nameOf = (id: string) => nodes.find((n) => n.id === id)?.name ?? id;

    return html`
      <div class="wwft-step-module wwft-ubo-structure">
        <h5>UBO-structuur (Art. 51-60)</h5>
        <p class="field-hint">
          Eigendom (minimaal 25%) en feitelijke zeggenschap worden afzonderlijk
          vastgelegd. De beoordeling wordt bij iedere opslag opnieuw uit de keten
          afgeleid.
        </p>

        <p>
          <strong>Determinatie:</strong> ${statusLabel} —
          ${assessment.uboIdentified ? 'Geïdentificeerde UBO' : 'Geen UBO geïdentificeerd'}
        </p>
        <p class="field-hint">Juridische basis: ${assessment.legalBasis.join(', ')}</p>

        <h5>Relaties</h5>
        <ul class="wwft-ubo-list">
          ${edges.map(
            (edge) => html`
              <li>
                ${nameOf(edge.from)} → ${nameOf(edge.to)} ·
                eigendom ${edge.ownershipPct}% ·
                ${WWFT_UBO_CONTROL_LABELS[edge.controlType] ?? edge.controlType}
                ${edge.controlPct > 0 ? `· controle ${edge.controlPct}%` : ''}
                ${edge.evidence?.note ? html`<p class="wwft-ubo-evidence">Onderbouwing: ${edge.evidence.note}</p>` : ''}
              </li>
            `,
          )}
        </ul>

        <h5>Nodes</h5>
        <ul class="wwft-ubo-list">
          ${nodes.map(
            (n) => html`
              <li>
                <div class="wwft-ubo-node-row">
                  <span>
                    <strong>${n.name}</strong>
                    (${WWFT_UBO_TYPE_LABELS[n.type] ?? n.type})
                    ${n.ownershipPct !== undefined ? html` · eigendom ${n.ownershipPct}%` : ''}
                    ${n.controlPct !== undefined ? html` · controle ${n.controlPct}%` : ''}
                  </span>
                  <button
                    type="button"
                    class="btn-sm"
                    data-id=${n.id}
                    @click=${this._uboRemoveNode}
                  >
                    Verwijderen
                  </button>
                </div>
                <details class="wwft-ubo-verification" data-node-id=${n.id}>
                  <summary>Identiteits- en verificatiegegevens</summary>
                  <p class="field-hint">
                    Leg hier de beschikbare gegevens vast. Verwijzingen naar brondocumenten en overige onderzoeksbevindingen blijven onderdeel van het dossier.
                  </p>
                  <div class="wwft-grid">
                    <label class="form-group">
                      Datakwaliteit
                      <select
                        data-ubo-field="data-quality"
                        .value=${n.dataQuality ?? 'UNVERIFIED'}
                        @change=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            dataQuality: (e.target as HTMLSelectElement).value as WwftUboNode['dataQuality'],
                          })}
                      >
                        <option value="UNVERIFIED">Niet geverifieerd</option>
                        <option value="SELF_DECLARED">Zelfverklaard</option>
                        <option value="VERIFIED">Geverifieerd</option>
                      </select>
                    </label>
                    <label class="form-group">
                      Nationaliteit
                      <input
                        type="text"
                        data-ubo-field="nationality"
                        .value=${n.nationality ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            nationality: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                    <label class="form-group">
                      FIN
                      <input
                        type="text"
                        data-ubo-field="fin"
                        .value=${n.fin ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            fin: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Geboortedatum
                      <input
                        type="date"
                        data-ubo-field="date-of-birth"
                        .value=${n.dateOfBirth ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            dateOfBirth: (e.target as HTMLInputElement).value || null,
                          })}
                      />
                    </label>
                  </div>
                  <h6>Adres</h6>
                  <div class="wwft-grid">
                    <label class="form-group">
                      Straat
                      <input
                        type="text"
                        data-ubo-field="address-street"
                        .value=${n.address?.street ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            address: {
                              ...n.address,
                              street: (e.target as HTMLInputElement).value,
                            },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Huisnummer en toevoeging
                      <input
                        type="text"
                        data-ubo-field="address-house-number"
                        .value=${[n.address?.houseNumber, n.address?.addition].filter(Boolean).join(' ')}
                        @input=${(e: Event) => {
                          const [houseNumber = '', ...addition] = (e.target as HTMLInputElement).value.split(' ');
                          this._updateUboNode(n.id, {
                            address: { ...n.address, houseNumber, addition: addition.join(' ') },
                          });
                        }}
                      />
                    </label>
                    <label class="form-group">
                      Postcode
                      <input
                        type="text"
                        data-ubo-field="address-postcode"
                        .value=${n.address?.postcode ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            address: {
                              ...n.address,
                              postcode: (e.target as HTMLInputElement).value,
                            },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Plaats
                      <input
                        type="text"
                        data-ubo-field="address-city"
                        .value=${n.address?.city ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            address: { ...n.address, city: (e.target as HTMLInputElement).value },
                          })}
                      />
                    </label>
                    <label class="form-group">
                      Land
                      <input
                        type="text"
                        data-ubo-field="address-country"
                        .value=${n.address?.country ?? ''}
                        @input=${(e: Event) =>
                          this._updateUboNode(n.id, {
                            address: { ...n.address, country: (e.target as HTMLInputElement).value },
                          })}
                      />
                    </label>
                  </div>
                  <h6>Identificerende gegevens</h6>
                  ${(n.identifiers ?? []).map(
                    (identifier, index) => html`
                      <div class="wwft-grid wwft-ubo-identifier-row">
                        <label class="form-group">
                          Type
                          <input
                            type="text"
                            data-ubo-field=${`identifier-type-${index}`}
                            .value=${identifier.type}
                            @input=${(e: Event) =>
                              this._updateUboIdentifier(n.id, index, {
                                type: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <label class="form-group">
                          Nummer
                          <input
                            type="text"
                            data-ubo-field=${`identifier-value-${index}`}
                            .value=${identifier.value}
                            @input=${(e: Event) =>
                              this._updateUboIdentifier(n.id, index, {
                                value: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <label class="form-group">
                          Uitgevende instantie
                          <input
                            type="text"
                            data-ubo-field=${`identifier-authority-${index}`}
                            .value=${identifier.issuingAuthority ?? ''}
                            @input=${(e: Event) =>
                              this._updateUboIdentifier(n.id, index, {
                                issuingAuthority: (e.target as HTMLInputElement).value,
                              })}
                          />
                        </label>
                        <button
                          type="button"
                          class="btn-sm w-btn-danger"
                          @click=${() => this._removeUboIdentifier(n.id, index)}
                        >
                          Verwijderen
                        </button>
                      </div>
                    `,
                  )}
                  <button
                    type="button"
                    class="btn-sm"
                    @click=${() => this._addUboIdentifier(n.id)}
                  >
                    Identificerend gegeven toevoegen
                  </button>
                </details>
              </li>
            `,
          )}
        </ul>

        ${results.length > 0
          ? html`
              <h5>Beoordeling per persoon</h5>
              <ul class="wwft-ubo-list">
                ${results.map(
                  (r) => html`
                    <li>
                      <strong>${nameOf(r.nodeId)}</strong> — UBO
                      <ul>
                        ${r.reasons.map((reason) => html`<li>${reason}</li>`)}
                      </ul>
                    </li>
                  `,
                )}
              </ul>
            `
          : ''}

        <h5>Node toevoegen</h5>
        <form class="wwft-grid" @submit=${this._uboAddNode}>
          <div class="form-group">
            <label>Naam</label>
            <input
              type="text"
              .value=${this.uboForm.name}
              @input=${(e: Event) => this._setUboForm({ name: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label>Type</label>
            <select
              .value=${this.uboForm.type}
              @change=${(e: Event) =>
                this._setUboForm({
                  type: (e.target as HTMLSelectElement).value as UboForm['type'],
                })}
            >
              ${Object.entries(WWFT_UBO_TYPE_LABELS).map(
                ([value, label]) => html`<option value=${value}>${label}</option>`,
              )}
            </select>
          </div>
          <div class="form-group">
            <label>Eigendom %</label>
            <input
              type="number"
              step="0.1"
              .value=${this.uboForm.nodeOwnership}
              @input=${(e: Event) => this._setUboForm({ nodeOwnership: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label>Controle %</label>
            <input
              type="number"
              step="0.1"
              .value=${this.uboForm.nodeControl}
              @input=${(e: Event) => this._setUboForm({ nodeControl: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label>Controle via</label>
            <select
              .value=${this.uboForm.nodeControlType}
              @change=${(e: Event) =>
                this._setUboForm({
                  nodeControlType: (e.target as HTMLSelectElement)
                    .value as UboForm['nodeControlType'],
                })}
            >
              ${CONTROL_TYPES.map(
                (t) => html`<option value=${t}>${WWFT_UBO_CONTROL_LABELS[t]}</option>`,
              )}
            </select>
          </div>
          <label class="form-group wwft-ubo-edge-evidence">
            Onderbouwing of bewijsnotitie
            <textarea
              rows="2"
              .value=${this.uboForm.edgeEvidence}
              @input=${(e: Event) => this._setUboForm({ edgeEvidence: (e.target as HTMLTextAreaElement).value })}
            ></textarea>
            <span class="field-hint">Deze notitie vervangt geen verwijzing naar het brondocument in stap 4.</span>
          </label>
          <div class="wwft-actions">
            <button class="btn-sm" type="submit">Node toevoegen</button>
          </div>
        </form>

        <h5>Relatie toevoegen</h5>
        <form class="wwft-grid" @submit=${this._uboAddEdge}>
          <div class="form-group">
            <label>Van</label>
            <select
              .value=${this.uboForm.from}
              @change=${(e: Event) => this._setUboForm({ from: (e.target as HTMLSelectElement).value })}
            >
              <option value="">Kies een node</option>
              ${nodes.map((n) => html`<option value=${n.id}>${n.name}</option>`)}
            </select>
          </div>
          <div class="form-group">
            <label>Naar</label>
            <select
              .value=${this.uboForm.to}
              @change=${(e: Event) => this._setUboForm({ to: (e.target as HTMLSelectElement).value })}
            >
              <option value="">Kies een node</option>
              ${nodes.map((n) => html`<option value=${n.id}>${n.name}</option>`)}
            </select>
          </div>
          <div class="form-group">
            <label>Eigendom %</label>
            <input
              type="number"
              step="0.1"
              .value=${this.uboForm.edgeOwnership}
              @input=${(e: Event) => this._setUboForm({ edgeOwnership: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label>Controle %</label>
            <input
              type="number"
              step="0.1"
              .value=${this.uboForm.edgeControl}
              @input=${(e: Event) => this._setUboForm({ edgeControl: (e.target as HTMLInputElement).value })}
            />
          </div>
          <div class="form-group">
            <label>Controle via</label>
            <select
              .value=${this.uboForm.edgeControlType}
              @change=${(e: Event) =>
                this._setUboForm({
                  edgeControlType: (e.target as HTMLSelectElement)
                    .value as UboForm['edgeControlType'],
                })}
            >
              ${CONTROL_TYPES.map(
                (t) => html`<option value=${t}>${WWFT_UBO_CONTROL_LABELS[t]}</option>`,
              )}
            </select>
          </div>
          <div class="wwft-actions">
            <button class="btn-sm" type="submit">Relatie toevoegen</button>
          </div>
        </form>

        <div class="wwft-actions">
          <button class="btn-sm" type="button" @click=${this._uboSave}>
            UBO-structuur opslaan
          </button>
        </div>
      </div>
    `;
  }

  render() {
    try {
      if (this.loading) {
        return html`<p class="empty-state">Bezig met laden...</p>`;
      }
      if (this.loadError) {
        return html`<p style="color:var(--error);padding:16px">${this.loadError}</p>`;
      }
      if (!this.draft) return html``;

      const d = this.draft;
      const status = WWFT_STATUS_LABELS[d.dossier_status];
      const riskLabel = WWFT_RISK_LABELS[this.riskClassDraft];
      const currentStep = d.steps.find((s) => s.status !== 'gereed')?.step_number ?? 8;
      const allowed = d.workflow?.allowed_statuses ?? [];
      // De huidige status blijft altijd kiesbaar; alle andere statussen alleen
      // wanneer de server ze als toegestane overgang noemt.
      const selectable: string[] = [...allowed, d.dossier_status];

      return html`
        <div class="wwft-detail">
          <div class="wwft-detail-head">
            <div class="wwft-detail-identity">
              <button class="btn-sm" @click=${this._onBack}>← Overzicht</button>
              <div class="wwft-detail-title">
                <h3>${d.client_name}</h3>
                <div class="wwft-detail-meta">
                  <span class="w-badge ${status.cls}">${status.label}</span>
                  <span class="w-badge ${riskLabel.cls}">${riskLabel.label} risico</span>
                  <span class="w-badge">Toepasselijk regime: ${this._regime}</span>
                </div>
              </div>
            </div>
            <span class="wwft-detail-actions">
              <button
                class="btn-sm"
                type="button"
                ?disabled=${this.exporting !== null}
                @click=${this._exportPdf}
                aria-label="Exporteer dossier naar PDF (Ctrl+Shift+E)"
                data-export="pdf"
              >
                ${this.exporting === 'pdf' ? 'Bezig…' : 'PDF'}
              </button>
              <button
                class="btn-sm"
                type="button"
                ?disabled=${this.exporting !== null}
                @click=${this._exportDocx}
                aria-label="Exporteer dossier naar Word (Ctrl+Shift+D)"
                data-export="docx"
              >
                ${this.exporting === 'docx' ? 'Bezig…' : 'DOCX'}
              </button>
            </span>
          </div>

          <form @submit=${this._save}>
            <section class="wwft-section">
              <h4>Algemene gegevens</h4>
              <div class="wwft-grid">
                <div class="form-group">
                  <label for="wwft-status">Status dossier</label>
                  <select
                    id="wwft-status"
                    .value=${d.dossier_status}
                    @change=${(e: Event) =>
                      this._setDraftField(
                        'dossier_status',
                        (e.target as HTMLSelectElement).value as WwftDossierDetail['dossier_status'],
                      )}
                  >
                    ${Object.entries(WWFT_STATUS_LABELS).map(
                      ([value, meta]) => html`
                        <option value=${value} ?disabled=${!selectable.includes(value)}>
                          ${meta.label}
                        </option>
                      `,
                    )}
                  </select>
                </div>
                <div class="form-group">
                  <label for="wwft-kvk">KvK-nummer</label>
                  <input
                    id="wwft-kvk"
                    type="text"
                    inputmode="numeric"
                    maxlength="10"
                    placeholder="12345678"
                    .value=${d.kvk_number ?? ''}
                    ?disabled=${this._isParticulier}
                    @input=${(e: Event) =>
                      this._setDraftField('kvk_number', (e.target as HTMLInputElement).value)}
                  />
                  ${this._isParticulier
                    ? html`<p class="field-hint">
                        Alleen voor organisaties; een particulier heeft geen KvK-nummer.
                      </p>`
                    : ''}
                </div>
                <div class="form-group">
                  <label for="wwft-legal-form">Rechtsvorm</label>
                  <input
                    id="wwft-legal-form"
                    type="text"
                    maxlength="120"
                    .value=${d.legal_form ?? ''}
                    ?disabled=${this._isParticulier}
                    @input=${(e: Event) =>
                      this._setDraftField('legal_form', (e.target as HTMLInputElement).value)}
                  />
                  ${this._isParticulier
                    ? html`<p class="field-hint">
                        Alleen voor organisaties; een particulier heeft geen rechtsvorm.
                      </p>`
                    : ''}
                </div>
                <div class="form-group">
                  <label for="wwft-handler">Behandelaar</label>
                  <select
                    id="wwft-handler"
                    .value=${String(this.handlerId ?? '')}
                    @change=${this._setHandler}
                    ?disabled=${this.userLoadError}
                  >
                    <option value="">Kies een medewerker</option>
                    ${this.users.map(
                      (u) => html`<option value=${u.id}>${u.name}</option>`,
                    )}
                  </select>
                  ${this.userLoadError
                    ? html`<p class="field-error" role="alert">
                        Medewerkers konden niet worden geladen. Herlaad de pagina; controleer
                        zo nodig of gebruikerbeheer beschikbaar is.
                      </p>`
                    : ''}
                </div>
                <div class="form-group">
                  <label for="wwft-reviewer">Tweede beoordelaar (optioneel)</label>
                  <select id="wwft-reviewer" .value=${String(this.reviewerId ?? '')} @change=${this._setReviewer} ?disabled=${this.userLoadError}>
                    <option value="">Geen</option>
                    ${this.users
                      .filter((u) => u.id !== this.handlerId)
                      .map((u) => html`<option value=${u.id}>${u.name}</option>`)}
                  </select>
                  <p class="field-hint">
                    Vereist bij hoog risico wanneer de kantoorinstelling
                    "tweede beoordeling" actief is. Mag niet dezelfde persoon zijn als
                    de behandelaar.
                  </p>
                </div>
              </div>
            </section>

${this._renderWorkflow(d)}

            ${this._renderSeniorApprovals()}

            ${this._renderSteps(d, currentStep)}

            ${this._renderIdentities()}

            ${this._renderOsr()}

            <section class="wwft-retention-section">
              <details>
                <summary>Retentieankers</summary>
                <p class="field-hint">
                  Leg alleen de gebeurtenisdatum vast; een dossierstatus vult deze niet automatisch in. Transactie- en weigeringstransactiedatums worden extern bijgehouden. Daarom berekent dit scherm geen verwijderdatum.
                </p>
                <div class="wwft-grid">
                  <label class="form-group">
                    Datum einde zakelijke relatie
                    <input
                      id="wwft-relationship-ended-at"
                      type="date"
                      .value=${d.relationship_ended_at ?? ''}
                      @input=${(e: Event) =>
                        this._setDraftField('relationship_ended_at', (e.target as HTMLInputElement).value || null)}
                    />
                  </label>
                  <label class="form-group">
                    Datum weigering zakelijke relatie
                    <input
                      id="wwft-relationship-refused-at"
                      type="date"
                      .value=${d.relationship_refused_at ?? ''}
                      @input=${(e: Event) =>
                        this._setDraftField('relationship_refused_at', (e.target as HTMLInputElement).value || null)}
                    />
                  </label>
                </div>
              </details>
            </section>

            <section class="wwft-audit-section">
              <details @toggle=${this._onAuditTrailToggle}>
                <summary>Gebeurtenislog (gedeeltelijk)</summary>
                <p class="field-hint">
                  Alleen gebeurtenissen die het systeem heeft geregistreerd worden getoond. Eerdere waarden ontbreken soms; dit overzicht is geen volledige reconstructie van het dossier.
                </p>
                ${this.auditTrailLoading
                  ? html`<p class="field-hint">Gebeurtenissen laden…</p>`
                  : ''}
                ${this.auditTrailError
                  ? html`
                      <p class="field-error" role="alert">${this.auditTrailError}</p>
                      <button type="button" class="btn-sm" @click=${this._loadAuditTrail}>Opnieuw proberen</button>
                    `
                  : ''}
                ${!this.auditTrailLoading && !this.auditTrailError && this.auditTrail.length === 0
                  ? html`<p class="field-hint">Geen gebeurtenissen geregistreerd.</p>`
                  : ''}
                ${this.auditTrail.length > 0
                  ? html`
                      <ol class="wwft-audit-list">
                        ${this.auditTrail.map((entry) => html`
                          <li class="wwft-audit-entry">
                            <div class="wwft-audit-entry-head">
                              <strong>${entry.action}</strong>
                              <time datetime=${entry.timestamp}>${formatDateTimeNL(entry.timestamp)}</time>
                            </div>
                            <p class="field-hint">
                              Gebruiker ${entry.user_id} · ${entry.entity}${entry.field ? ` · ${entry.field}` : ''} · ${entry.regime}
                            </p>
                            ${entry.old_value_json !== null || entry.new_value_json !== null
                              ? html`
                                  <details class="wwft-audit-values">
                                    <summary>Veldgegevens</summary>
                                    ${entry.old_value_json !== null
                                      ? html`<pre><strong>Oud</strong>
${formatAuditValue(entry.old_value_json)}</pre>`
                                      : ''}
                                    ${entry.new_value_json !== null
                                      ? html`<pre><strong>Nieuw</strong>
${formatAuditValue(entry.new_value_json)}</pre>`
                                      : ''}
                                  </details>
                                `
                              : ''}
                          </li>
                        `)}
                      </ol>
                      ${this.auditTrailHasMore
                        ? html`<button type="button" class="btn-sm" ?disabled=${this.auditTrailLoading} @click=${this._loadAuditTrail}>Oudere gebeurtenissen laden</button>`
                        : ''}
                    `
                  : ''}
              </details>
            </section>

            <div class="wwft-actions wwft-save-bar">
              <button class="btn-sm" type="button" @click=${this._onBack}>
                ← Terug
              </button>
              <button type="submit" ?disabled=${this.saving}>
                ${this.saving ? 'Bezig met opslaan...' : 'Opslaan'}
              </button>
            </div>
          </form>
        </div>
      `;
    } catch (e) {
      console.error('[KcWwftDetail] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">
        Fout bij laden dossier.
      </p>`;
    }
  }
}

if (!customElements.get('kc-wwft-detail')) {
  customElements.define('kc-wwft-detail', KcWwftDetail);
}
