import { LitElement, html } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateTimeNL } from '../utils.ts';
import {
  fetchWwftDossier,
  updateWwftDossier,
  notifyWwftChanged,
  suggestRiskClass,
  fetchWwftUsers,
  fetchWwftUboStructure,
  fetchWwftUboRegisterCheck,
  saveWwftMonitoringSignal,
  saveWwftRegulatoryContext,
  saveWwftRiskFactors,
  fetchWwftScreeningFindings,
  fetchWwftCddFailures,
  fetchWwftMandatoryMeasures,
  fetchWwftIdentityVerifications,
  fetchWwftMonitoringSignals,
  approveWwftSeniorMeasure,
  fetchWwftAuditTrail,
  fetchWwftSuspicions,
  saveWwftSuspicions,
  fetchWwftOsrResearch,
  regulatoryContextFor,
  wwftAuditActorName,
  WWFT_STEPS,
  WWFT_STORAGE_CODE,
  WWFT_STATUS_LABELS,
  WWFT_RISK_LABELS,
} from '../wwft.ts';
import { legalFormLabel } from '../config.ts';
import type {
  WwftOsrSubject,
  WwftOsrHit,
  WwftOsrResearch,
  WwftOsrCategoryKey,
  WwftOsrSearchOutcome,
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
  WwftThirdPartyCdd,
  WwftAuditTrailEntry,
  WwftUboNode,
  WwftUboEdge,
  WwftUboIdentifier,
  WwftUboAssessment,
  WwftUboRegisterCheck,
  WwftMandatoryMeasure,
  WwftWorkflowSnapshot,
  WwftIdentityVerification,
  WwftMonitoringSignal,
  WwftIdentityRole,
  WwftIdentityDocumentType,
  WwftIdentityGender,
} from '../wwft.ts';
import { EMPTY_UBO_FORM, formatAuditValue } from './wwft-detail-shared.ts';
import type { UboForm, WwftDetailHost } from './wwft-detail-shared.ts';
import {
  addUboIdentifier,
  clearLegacySoleProprietorUbo,
  hasLegacySoleProprietorUbo,
  isUboVisible,
  removeUboIdentifier,
  renderUbo,
  setUboForm,
  uboAddEdge,
  uboAddNode,
  uboAssessment,
  uboClientRootName,
  uboClientRootNode,
  uboEngine,
  uboRemoveNode,
  uboSave,
  removeUboEdge,
  saveUboRegister,
  setUboRoot,
  updateUboEdge,
  updateUboIdentifier,
  updateUboNode,
} from './wwft-detail-ubo.ts';
import {
  osrSubjects,
  osrResearchStatusChanged,
  saveOsrResearch,
  logOsrSearch,
  logOsrSubjectSearch,
  saveOsrHit,
  reviewOsrHit,
  osrHitFor,
  setOsrHitDraft,
  canReviewOsr,
  renderOsr,
} from './wwft-detail-osr.ts';
import {
  setIdentityField,
  addIdentity,
  removeIdentity,
  saveIdentities,
  renderIdentities,
  renderIdentityRow,
} from './wwft-detail-identities.ts';
import {
  renderSteps,
  renderStepSpecificContent,
  renderRiskAssessment,
  renderWorkflow,
  renderRetention,
} from './wwft-detail-steps.ts';
import { renderSeniorApprovals } from './wwft-detail-senior.ts';

export class KcWwftDetail extends LitElement {
  static properties = {
    dossierId: { type: Number },
    draft: { type: Object },
    factors: { type: Array },
    riskClassDraft: { type: String },
    riskIndicatorsReviewed: { type: Boolean },
    loading: { type: Boolean },
    saving: { type: Boolean },
    loadError: { type: String },
    ubo: { type: Object },
    uboRegister: { state: true },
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
    osrOpen: { state: true },
    osrLoading: { type: Boolean },
    osrError: { type: String },
  };

  declare dossierId: number;
  declare draft: WwftDossierDetail | null;
  declare factors: string[];
  declare riskClassDraft: WwftRiskClass;
  declare riskIndicatorsReviewed: boolean;
  declare loading: boolean;
  declare saving: boolean;
  declare loadError: string | null;
  declare ubo: WwftStoredUboStructure | null;
  /** UBO-registercontrole (art. 4 lid 2, 10c Wwft); null als er nog geen is vastgelegd. */
  declare uboRegister: WwftUboRegisterCheck | null;
  declare private uboForm: UboForm;
  declare private users: Array<{ id: number; name: string }>;
  declare private userLoadError: boolean;
  declare private mandatoryMeasures: WwftMandatoryMeasure[];
  /**
   * Identificatie en verificatie van natuurlijke personen (art. 10-13 WWFT).
   * Eigen onderdeel naast de onderzoeksstappen; de gegevens staan niet in de
   * data van een stap.
   */
  declare private identities: WwftIdentityVerification[];
  declare private identityLoadError: boolean;
  declare private identitySaving: boolean;
  declare private seniorApprovalNotes: Record<string, string>;
  /** Monitoringsignalen (art. 3 lid 10/11); worden toegevoegd, niet vervangen. */
  declare private monitoringSignals: WwftMonitoringSignal[];
  declare private monitoringLoadError: boolean;
  declare private auditTrail: WwftAuditTrailEntry[];
  declare private auditTrailLoading: boolean;
  declare private auditTrailHasMore: boolean;
  declare private auditTrailError: string | null;
  declare handlerId: number | null;
  declare reviewerId: number | null;
  /** Open Source Research: status + hits voor dit dossier. */
  declare osr: { research: WwftOsrResearch | null; hits: WwftOsrHit[] };
  /** Open/dicht-stand van OSR-subjecten en bevindingblokken; overleeft re-renders. */
  declare osrOpen: Record<string, boolean>;
  declare osrLoading: boolean;
  declare osrError: string | null;
  /** Welke export momenteel loopt, of null als er geen export bezig is. */
  declare exporting: 'pdf' | 'docx' | null;

  constructor() {
    super();
    this.dossierId = 0;
    this.draft = null;
    this.factors = [];
    this.riskClassDraft = 'normaal';
    this.riskIndicatorsReviewed = false;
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
    this.osrOpen = {};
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
      this.riskClassDraft = detail.risk_class ?? 'normaal';
      this.riskIndicatorsReviewed = detail.risk_indicators_reviewed ?? false;
      this.handlerId = detail.handler_id ?? null;
      this.reviewerId = detail.reviewer_id ?? null;

      this.ubo = await fetchWwftUboStructure(this.dossierId);
      try {
        this.uboRegister = await fetchWwftUboRegisterCheck(this.dossierId);
      } catch (e) {
        // Niet-blokkerend: zonder controle lijkt het dossier onvolledig
        // terwijl de UBO-structuur er wel is. De gate meldt het ontbreken.
        this.uboRegister = null;
        console.error('WWFT: ophalen UBO-registercontrole mislukt', e);
      }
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
        this.monitoringSignals = await fetchWwftMonitoringSignals(this.dossierId);
        this.monitoringLoadError = false;
      } catch (e) {
        // Niet-blokkerend: de signalen zijn een aanvulling op het dossier,
        // geen voorwaarde. Zonder lijst lijkt er alleen geen activiteit.
        this.monitoringSignals = [];
        this.monitoringLoadError = true;
        console.error('WWFT: ophalen monitoringsignalen mislukt', e);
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

  private get _uboVisible(): boolean {
    return isUboVisible(this as unknown as WwftDetailHost);
  }

  /**
   * Particulier (natuurlijk persoon zonder onderneming) heeft geen KvK-nummer
   * of rechtsvorm. Een eenmanszaak is een ondernemende natuurlijke persoon en
   * heeft die wél, dus die valt hier niet onder.
   */
  private get _isParticulier(): boolean {
    return (this.draft?.workflow?.client_category ?? 'rechtspersoon') === 'particulier';
  }

  /**
   * Entiteitsgegevens (art. 33 lid 2 Wwft) zijn alleen van toepassing op een
   * rechtspersoon. Een eenmanszaak is een ondernemende natuurlijke persoon en
   * heeft geen statutaire naam, handelsnaam of land van statutaire zetel; een
   * particulier evenmin. De rechtsvorm bepaalt dat, omdat de server die
   * classificatie uitsluitend uit de rechtsvorm afleidt.
   */
  private get _hasEntityData(): boolean {
    const form = (this.draft?.legal_form ?? '').trim().toLowerCase();
    return form !== '' && form !== 'eenmanszaak';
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

  /**
   * Werk derden-CDD deels bij. Ontbreekt het object, dan ontstaat het met
   * lege velden; de server weigert opslaan tot type, instelling, datum en
   * motivering gevuld zijn.
   */
  private _patchThirdParty(patch: Partial<WwftThirdPartyCdd>): void {
    if (!this.draft) return;
    const current: WwftThirdPartyCdd = this.draft.cdd_third_party ?? {
      type: 'reliance',
      institution: '',
      date: '',
      motivation: '',
      responsibleId: null,
    };
    this._setDraftField('cdd_third_party', { ...current, ...patch });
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

  private _setIdentityField(
    index: number,
    field: keyof WwftIdentityVerification,
    value: string,
  ): void {
    return setIdentityField(this as unknown as WwftDetailHost, index, field, value);
  }

  private _addIdentity(): void {
    return addIdentity(this as unknown as WwftDetailHost);
  }

  private _removeIdentity(index: number): void {
    return removeIdentity(this as unknown as WwftDetailHost, index);
  }

  private async _saveIdentities(): Promise<void> {
    return saveIdentities(this as unknown as WwftDetailHost);
  }

  /**
   * Eén monitoringsignaal vastleggen en de lijst verversen. Signalen worden
   * toegevoegd, niet vervangen.
   */
  private async _saveMonitoringSignal(signal: WwftMonitoringSignal): Promise<void> {
    try {
      await saveWwftMonitoringSignal(this.dossierId, signal);
      this.monitoringSignals = await fetchWwftMonitoringSignals(this.dossierId);
      this.monitoringLoadError = false;
      notifyWwftChanged();
      showNotice('Monitoringsignaal vastgelegd.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Monitoringsignaal opslaan mislukt.',
        'error',
      );
    }
  }

  /**
   * Eén verdenking registreren vanaf een CDD-fout of bij relatie-einde, zonder
   * het meldpunt te openen: de route maakt direct een record met de juiste
   * aanleiding en koppeling. Bestaande verdenkingen blijven behouden.
   */
  private async _registerSuspicion(
    trigger: 'failed_cdd' | 'relationship_ended',
    linkedFailureId?: string,
  ): Promise<void> {
    try {
      const existing = await fetchWwftSuspicions(this.dossierId);
      const suspicionId = `S_${Date.now().toString(36).toUpperCase()}_${Math.floor(Math.random() * 1296)
        .toString(36)
        .toUpperCase()
        .padStart(2, '0')}`;
      await saveWwftSuspicions(this.dossierId, [
        ...existing,
        {
          suspicionId,
          type: 'ML_SUSPICION',
          trigger,
          linkedFailureId: linkedFailureId ?? null,
          description: '',
          status: 'REPORTED',
        },
      ]);
      notifyWwftChanged();
      showNotice('Verdenking geregistreerd.', 'success');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'Verdenking registreren mislukt.',
        'error',
      );
    }
  }

  private _toggleFactor(code: string): void {
    const set = new Set(this.factors);
    if (set.has(code)) set.delete(code);
    else set.add(code);
    this.factors = Array.from(set).sort();
    // Zodra een indicator van toepassing is, valt de "geen indicatoren"-
    // bevestiging weg; de uitspraak is dan niet meer waar.
    if (this.factors.length > 0) this.riskIndicatorsReviewed = false;
  }

  private _toggleRiskIndicatorsReviewed(): void {
    this.riskIndicatorsReviewed = !this.riskIndicatorsReviewed;
    this.requestUpdate();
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
        ...(this._hasEntityData
          ? {
              statutory_name: this.draft.statutory_name?.trim() || null,
              trade_name: this.draft.trade_name?.trim() || null,
              entity_address_line: this.draft.entity_address_line?.trim() || null,
              entity_postal_code: this.draft.entity_postal_code?.trim() || null,
              entity_city: this.draft.entity_city?.trim() || null,
              entity_country: this.draft.entity_country?.trim() || null,
              seat_country: this.draft.seat_country?.trim() || null,
              entity_data_source: this.draft.entity_data_source || null,
            }
          : {}),
        purpose: this.draft.purpose?.trim() || null,
        last_review_date: this.draft.last_review_date || null,
        last_review_reason: this.draft.last_review_reason?.trim() || null,
        relationship_ended_at: this.draft.relationship_ended_at || null,
        relationship_refused_at: this.draft.relationship_refused_at || null,
        client_informed_at: this.draft.client_informed_at || null,
        client_info_method: this.draft.client_info_method || null,
        conclusion: this.draft.conclusion?.trim() || null,
        decision: this.draft.decision?.trim() || null,
        acceptance_decision: this.draft.acceptance_decision || null,
        cdd_form: this.draft.cdd_form || null,
        cdd_form_reason: this.draft.cdd_form_reason?.trim() || null,
        cdd_third_party: this.draft.cdd_third_party
          ? {
              type: this.draft.cdd_third_party.type,
              institution: this.draft.cdd_third_party.institution.trim(),
              date: this.draft.cdd_third_party.date,
              motivation: this.draft.cdd_third_party.motivation.trim(),
              responsibleId: this.draft.cdd_third_party.responsibleId,
            }
          : null,
        risk_class: this.riskClassDraft,
        risk_override: override,
        risk_reason: override ? (this.draft.risk_reason?.trim() || null) : null,
        risk_factors: this.factors,
        risk_indicators_reviewed: this.riskIndicatorsReviewed,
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
    const [screeningFindings, cddFailures, mandatoryMeasures, suspicions, identities, osr] =
      await Promise.all([
        fetchWwftScreeningFindings(this.dossierId),
        fetchWwftCddFailures(this.dossierId),
        fetchWwftMandatoryMeasures(this.dossierId),
        fetchWwftSuspicions(this.dossierId),
        fetchWwftIdentityVerifications(this.dossierId),
        fetchWwftOsrResearch(this.dossierId),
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
      uboRegister: this.uboRegister ?? null,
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
        trigger: item.trigger ?? null,
      })),
      auditTrail,
      identityVerifications: identities,
      osrResearch: osr.research,
      osrHits: osr.hits,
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

  private _uboEngine(): UboGraphEngine {
    return uboEngine(this as unknown as WwftDetailHost);
  }

  private _uboClientRootName(): string {
    return uboClientRootName(this as unknown as WwftDetailHost);
  }

  private _uboClientRootNode(): WwftUboNode | null {
    return uboClientRootNode(this as unknown as WwftDetailHost);
  }

  private _uboAssessment(): WwftUboAssessment {
    return uboAssessment(this as unknown as WwftDetailHost);
  }

  private _setUboForm(patch: Partial<UboForm>): void {
    return setUboForm(this as unknown as WwftDetailHost, patch);
  }

  private _uboAddNode(e: Event): void {
    return uboAddNode(this as unknown as WwftDetailHost, e);
  }

  private _uboAddEdge(e: Event): void {
    return uboAddEdge(this as unknown as WwftDetailHost, e);
  }

  private _uboRemoveNode(e: Event): void {
    return uboRemoveNode(this as unknown as WwftDetailHost, e);
  }

  private _updateUboNode(nodeId: string, patch: Partial<WwftUboNode>): void {
    return updateUboNode(this as unknown as WwftDetailHost, nodeId, patch);
  }

  private _setUboRoot(e: Event): void {
    const nodeId = (e.currentTarget as HTMLElement).dataset.id ?? '';
    return setUboRoot(this as unknown as WwftDetailHost, nodeId);
  }

  private _updateUboEdge(index: number, patch: Partial<WwftUboEdge>): void {
    return updateUboEdge(this as unknown as WwftDetailHost, index, patch);
  }

  private _removeUboEdge(index: number): void {
    return removeUboEdge(this as unknown as WwftDetailHost, index);
  }

  private _updateUboIdentifier(
    nodeId: string,
    index: number,
    patch: Partial<WwftUboIdentifier>,
  ): void {
    return updateUboIdentifier(this as unknown as WwftDetailHost, nodeId, index, patch);
  }

  private _addUboIdentifier(nodeId: string): void {
    return addUboIdentifier(this as unknown as WwftDetailHost, nodeId);
  }

  private _removeUboIdentifier(nodeId: string, index: number): void {
    return removeUboIdentifier(this as unknown as WwftDetailHost, nodeId, index);
  }

  private async _uboSave(e: Event): Promise<void> {
    return uboSave(this as unknown as WwftDetailHost, e);
  }

  private _setUboRegister(patch: Partial<WwftUboRegisterCheck>): void {
    this.uboRegister = { ...(this.uboRegister ?? {}), ...patch };
  }

  private async _saveUboRegister(e: Event): Promise<void> {
    return saveUboRegister(this as unknown as WwftDetailHost, e);
  }

  private _hasLegacySoleProprietorUbo(): boolean {
    return hasLegacySoleProprietorUbo(this as unknown as WwftDetailHost);
  }

  private async _clearLegacySoleProprietorUbo(): Promise<void> {
    return clearLegacySoleProprietorUbo(this as unknown as WwftDetailHost);
  }

  private _renderSteps(d: WwftDossierDetail) {
    return renderSteps(this as unknown as WwftDetailHost, d);
  }

  private _renderStepSpecificContent(stepNumber: number) {
    return renderStepSpecificContent(this as unknown as WwftDetailHost, stepNumber);
  }

  private _renderRiskAssessment() {
    return renderRiskAssessment(this as unknown as WwftDetailHost);
  }

  private _renderWorkflow(d: WwftDossierDetail) {
    return renderWorkflow(this as unknown as WwftDetailHost, d);
  }

  private _renderRetention(wf: WwftWorkflowSnapshot, dossierStatus: string) {
    return renderRetention(this as unknown as WwftDetailHost, wf, dossierStatus);
  }

  private _osrSubjects(): WwftOsrSubject[] {
    return osrSubjects(this as unknown as WwftDetailHost);
  }

  private _osrResearchStatusChanged(status: WwftOsrResearch['status']): void {
    return osrResearchStatusChanged(this as unknown as WwftDetailHost, status);
  }

  private async _saveOsrResearch(
    status: WwftOsrResearch['status'],
    nextSearchAt: string | null,
  ): Promise<void> {
    return saveOsrResearch(this as unknown as WwftDetailHost, status, nextSearchAt);
  }

  private async _logOsrSearch(
    subject: WwftOsrSubject,
    category: WwftOsrCategoryKey,
    outcome: WwftOsrSearchOutcome | '',
  ): Promise<void> {
    return logOsrSearch(this as unknown as WwftDetailHost, subject, category, outcome);
  }

  private async _logOsrSubjectSearch(
    subject: WwftOsrSubject,
    outcome: WwftOsrSearchOutcome | '',
  ): Promise<void> {
    return logOsrSubjectSearch(this as unknown as WwftDetailHost, subject, outcome);
  }

  private async _saveOsrHit(hit: WwftOsrHit, subject: WwftOsrSubject): Promise<void> {
    return saveOsrHit(this as unknown as WwftDetailHost, hit, subject);
  }

  private async _reviewOsrHit(
    hit: WwftOsrHit,
    outcome: 'CLEAR' | 'INCONCLUSIVE' | 'HIT',
  ): Promise<void> {
    return reviewOsrHit(this as unknown as WwftDetailHost, hit, outcome);
  }

  private _osrHitFor(subject: WwftOsrSubject, category: WwftOsrCategoryKey): WwftOsrHit {
    return osrHitFor(this as unknown as WwftDetailHost, subject, category);
  }

  private _toggleOsrOpen(key: string, open: boolean): void {
    this.osrOpen = { ...this.osrOpen, [key]: open };
  }

  private _setOsrHitDraft(
    subject: WwftOsrSubject,
    category: WwftOsrCategoryKey,
    patch: Partial<WwftOsrHit>,
  ): void {
    return setOsrHitDraft(this as unknown as WwftDetailHost, subject, category, patch);
  }

  private _canReviewOsr(): boolean {
    return canReviewOsr(this as unknown as WwftDetailHost);
  }

  private _renderOsr() {
    return renderOsr(this as unknown as WwftDetailHost);
  }

  private _renderIdentities() {
    return renderIdentities(this as unknown as WwftDetailHost);
  }

  private _renderIdentityRow(
    person: WwftIdentityVerification,
    index: number,
    roles: WwftIdentityRole[],
    documentTypes: WwftIdentityDocumentType[],
    genders: WwftIdentityGender[],
  ) {
    return renderIdentityRow(
      this as unknown as WwftDetailHost,
      person,
      index,
      roles,
      documentTypes,
      genders,
    );
  }  private _renderSeniorApprovals() { return renderSeniorApprovals(this as unknown as WwftDetailHost); }

  private _renderUbo() {
    return renderUbo(this as unknown as WwftDetailHost);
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
                    .value=${d.legal_form ? legalFormLabel(d.legal_form) : ''}
                    ?disabled=${this._isParticulier}
                    @input=${(e: Event) =>
                      this._setDraftField('legal_form', (e.target as HTMLInputElement).value.toLowerCase())}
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
              ${this._hasEntityData ? html`
                    <div class="wwft-entity-fields">
                      <div class="form-group">
                        <label for="wwft-statutory-name">Statutaire naam</label>
                        <input
                          id="wwft-statutory-name"
                          type="text"
                          maxlength="200"
                          .value=${d.statutory_name ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('statutory_name', (e.target as HTMLInputElement).value)}
                        />
                        <p class="field-hint">Exact zoals in de statuten. Een kleine afwijking maakt de identificatie nietig.</p>
                      </div>
                      <div class="form-group">
                        <label for="wwft-trade-name">Handelsnaam</label>
                        <input
                          id="wwft-trade-name"
                          type="text"
                          maxlength="200"
                          .value=${d.trade_name ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('trade_name', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                      <div class="form-group">
                        <label for="wwft-entity-address">Vestigingsadres</label>
                        <input
                          id="wwft-entity-address"
                          type="text"
                          maxlength="255"
                          placeholder="Straat 12"
                          .value=${d.entity_address_line ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('entity_address_line', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                      <div class="form-group">
                        <label for="wwft-entity-postal">Postcode</label>
                        <input
                          id="wwft-entity-postal"
                          type="text"
                          maxlength="20"
                          placeholder="1234 AB"
                          .value=${d.entity_postal_code ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('entity_postal_code', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                      <div class="form-group">
                        <label for="wwft-entity-city">Plaats van vestiging</label>
                        <input
                          id="wwft-entity-city"
                          type="text"
                          maxlength="120"
                          .value=${d.entity_city ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('entity_city', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                      <div class="form-group">
                        <label for="wwft-entity-country">Land van vestiging</label>
                        <input
                          id="wwft-entity-country"
                          type="text"
                          maxlength="120"
                          .value=${d.entity_country ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('entity_country', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                      <div class="form-group">
                        <label for="wwft-seat-country">Land van statutaire zetel</label>
                        <input
                          id="wwft-seat-country"
                          type="text"
                          maxlength="120"
                          .value=${d.seat_country ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField('seat_country', (e.target as HTMLInputElement).value)}
                        />
                      </div>
                    </div>
                  `
                : ''}
              ${this._hasEntityData ? html`
                    <div class="form-group full">
                      <label for="wwft-entity-source">Bron van de entiteitsgegevens</label>
                      <select
                        id="wwft-entity-source"
                        .value=${d.entity_data_source ?? ''}
                        @change=${(e: Event) =>
                          this._setDraftField(
                            'entity_data_source',
                            (e.target as HTMLSelectElement).value,
                          )}
                      >
                        <option value="">—</option>
                        <option value="kantoor">App / kantoorstelsel</option>
                        <option value="Simplicate">Simplicate (geverifieerde prefill)</option>
                        <option value="ubo-register">UBO-registeruittreksel</option>
                        <option value="bron">Bron (brondocument)</option>
                        <option value="ander">Andere bron</option>
                      </select>
                      <p class="field-hint">
                        Waar komen de gegevens vandaan? App / kantoorstelsel:
                        uit eigen systemen (dashboard, cliëntadministratie).
                        Simplicate: via geverifieerde prefill overgenomen. Bron
                        (brondocument): uit een geraadpleegd document zoals een
                        KvK-uittreksel of de statuten. De app slaat de gegevens
                        op, niet de documenten.
                      </p>
                    </div>
                  `
                : ''}
              <div class="form-group">
                <label for="wwft-client-informed-at">Cliënt geïnformeerd op</label>
                <input
                  id="wwft-client-informed-at"
                  type="date"
                  .value=${d.client_informed_at ?? ''}
                  @input=${(e: Event) =>
                    this._setDraftField('client_informed_at', (e.target as HTMLInputElement).value || null)}
                />
              </div>
              <div class="form-group">
                <label for="wwft-client-info-method">Wijze van informeren</label>
                <select
                  id="wwft-client-info-method"
                  .value=${d.client_info_method ?? ''}
                  @change=${(e: Event) =>
                    this._setDraftField(
                      'client_info_method',
                      (e.target as HTMLSelectElement).value as NonNullable<WwftDossierDetail['client_info_method']>,
                    )}
                >
                  <option value="">Niet vastgelegd</option>
                  <option value="brief">Brief</option>
                  <option value="email">E-mail</option>
                  <option value="mondeling">Mondeling</option>
                  <option value="anders">Anders</option>
                </select>
              </div>
              ${!d.client_informed_at || !d.client_info_method
                ? html`<p class="field-hint" role="note">
                    Art. 34a WWFT: vóórdat je de relatie aangaat moet je de
                    cliënt informeren dat je persoonsgegevens van hem verzamelt
                    en bewaart.<br />Nog niet vastgelegd wanneer en hoe de
                    cliënt is geïnformeerd. Dit is een signaal, geen blokkade:
                    goedkeuring blijft mogelijk.
                  </p>`
                : ''}
            </section>

${this._renderWorkflow(d)}

            ${this._renderSeniorApprovals()}

            ${this._renderSteps(d)}

            ${this._renderIdentities()}

            ${this._renderOsr()}

            <section class="wwft-retention-section">
              <details>
                <summary>Begin bewaartermijn</summary>
                <p class="field-hint">
                  WWFT-bewaarplicht: cliëntgegevens blijven na afloop van de relatie bewaard. De termijn begint te lopen
                  op de datum die je hier invult: het einde van de zakelijke relatie, of de weigering ervan. Het systeem
                  neemt deze datum niet automatisch over uit de dossierstatus; (geweigerde) transactiedata staan elders.
                  Daarom toont dit scherm geen verwijderdatum — verwijderen gebeurt via de gecontroleerde wis-functie in
                  het overzicht.
                </p>
                <p class="field-hint">
                  De duur van de bewaartermijn staat in het kantoorbeleid (Compliance-instellingen). De datum die je hier
                  invult is de ankerdatum: de termijn begint op het einde van de relatie, niet op het aanmaken van het
                  dossier.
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
                <summary>Wijzigingslogboek</summary>
                <p class="field-hint">
                  Automatisch verslag van elke opslag: wie wat wanneer wijzigde, met waar mogelijk de oude en nieuwe
                  waarde (uitklapbaar per regel). De nieuwste gebeurtenissen staan bovenaan; oudere laad je bij met de
                  knop onderaan. Van de oudste wijzigingen ontbreekt soms de eerdere waarde — dit overzicht is daarom
                  geen volledige reconstructie van het dossier.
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
                              ${wwftAuditActorName(entry)} · ${entry.entity}${entry.field ? ` · ${entry.field}` : ''} · ${entry.regime}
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
              <button class="btn-sm btn-primary" type="submit" ?disabled=${this.saving}>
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
