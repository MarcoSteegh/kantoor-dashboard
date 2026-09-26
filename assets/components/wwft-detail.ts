import { LitElement, html } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateTimeNL } from '../utils.ts';
import {
  fetchWwftDossier,
  updateWwftDossier,
  notifyWwftChanged,
  suggestRiskClass,
  WWFT_STEPS,
  WWFT_FOLDERS,
  WWFT_RISK_GROUPS,
  WWFT_RISK_FACTORS,
  WWFT_STATUS_LABELS,
  WWFT_RISK_LABELS,
} from '../wwft.ts';
import type {
  WwftDossierDetail,
  WwftRiskClass,
  WwftStep,
  WwftStepStatus,
} from '../wwft.ts';

export class KcWwftDetail extends LitElement {
  static properties = {
    dossierId: { type: Number },
    draft: { type: Object },
    factors: { type: Array },
    riskClassDraft: { type: String },
    loading: { type: Boolean },
    saving: { type: Boolean },
    loadError: { type: String },
  };

  declare dossierId: number;
  declare draft: WwftDossierDetail | null;
  declare factors: string[];
  declare riskClassDraft: WwftRiskClass;
  declare loading: boolean;
  declare saving: boolean;
  declare loadError: string | null;

  constructor() {
    super();
    this.dossierId = 0;
    this.draft = null;
    this.factors = [];
    this.riskClassDraft = 'standaard';
    this.loading = true;
    this.saving = false;
    this.loadError = null;
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void this._load();
  }

  private _allSteps(detail: WwftDossierDetail): WwftStep[] {
    return WWFT_STEPS.map((def) => {
      const existing = detail.steps.find((s) => s.step_number === def.number);
      return (
        existing ?? {
          step_number: def.number,
          status: 'open' as WwftStepStatus,
          reference_folder: `T${def.number}`,
          reference_detail: null,
          notes: null,
          data: null,
        }
      );
    });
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

  private async _save(e: Event): Promise<void> {
    e.preventDefault();
    if (!this.draft || this.saving) return;
    this.saving = true;
    try {
      const steps: WwftStep[] = this.draft.steps.map((step) => {
        const extra =
          step.data && step.data.extra ? String(step.data.extra).trim() : '';
        return {
          step_number: step.step_number,
          status: step.status,
          reference_folder: step.reference_folder || null,
          reference_detail: step.reference_detail?.trim() || null,
          notes: step.notes?.trim() || null,
          data: extra ? { extra } : null,
        };
      });
      const override = this._override;
      await updateWwftDossier(this.dossierId, {
        dossier_status: this.draft.dossier_status,
        kvk_number: this.draft.kvk_number?.trim() || null,
        legal_form: this.draft.legal_form?.trim() || null,
        purpose: this.draft.purpose?.trim() || null,
        next_review_date: this.draft.next_review_date || null,
        conclusion: this.draft.conclusion?.trim() || null,
        decision: this.draft.decision?.trim() || null,
        risk_class: this.riskClassDraft,
        risk_override: override,
        risk_reason: override ? (this.draft.risk_reason?.trim() || null) : null,
        risk_factors: this.factors,
        steps,
      });
      notifyWwftChanged();
      showNotice('Dossier opgeslagen.', 'success');
      await this._load();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Opslaan mislukt.', 'error');
    } finally {
      this.saving = false;
    }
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

      return html`
        <div class="wwft-detail">
          <div class="wwft-detail-head">
            <button class="btn-sm" @click=${this._onBack}>← Overzicht</button>
            <h3>${d.client_name}</h3>
            <span class="w-badge ${status.cls}">${status.label}</span>
            <span class="w-badge ${riskLabel.cls}">${riskLabel.label} risico</span>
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
                        <option value=${value}>${meta.label}</option>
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
                    @input=${(e: Event) =>
                      this._setDraftField('kvk_number', (e.target as HTMLInputElement).value)}
                  />
                </div>
                <div class="form-group">
                  <label for="wwft-legal-form">Rechtsvorm</label>
                  <input
                    id="wwft-legal-form"
                    type="text"
                    maxlength="120"
                    .value=${d.legal_form ?? ''}
                    @input=${(e: Event) =>
                      this._setDraftField('legal_form', (e.target as HTMLInputElement).value)}
                  />
                </div>
                <div class="form-group">
                  <label for="wwft-next-review">Volgende review (stap 8)</label>
                  <input
                    id="wwft-next-review"
                    type="date"
                    .value=${d.next_review_date ?? ''}
                    @input=${(e: Event) =>
                      this._setDraftField('next_review_date', (e.target as HTMLInputElement).value)}
                  />
                </div>
              </div>
              <div class="form-group">
                <label for="wwft-purpose">Doel en aard van de zakelijke relatie</label>
                <textarea
                  id="wwft-purpose"
                  rows="3"
                  maxlength="2000"
                  .value=${d.purpose ?? ''}
                  @input=${(e: Event) =>
                    this._setDraftField('purpose', (e.target as HTMLTextAreaElement).value)}
                ></textarea>
              </div>
            </section>

            <section class="wwft-section">
              <h4>Stap 6 · Risicoclassificatie</h4>
              <p class="field-hint">
                Vink de indicatoren aan die op deze relatie van toepassing zijn.
                Het systeem doet een voorstel; u kunt de klasse daarna aanpassen.
              </p>
              ${WWFT_RISK_GROUPS.map(
                (group) => html`
                  <div class="wwft-risk-group">
                    <h5>${group.label}</h5>
                    ${WWFT_RISK_FACTORS.filter((f) => f.group === group.key).map(
                      (f) => {
                        const checked = this.factors.includes(f.code);
                        return html`
                          <label class="wwft-check">
                            <input
                              type="checkbox"
                              .checked=${checked}
                              @change=${() => this._toggleFactor(f.code)}
                            />
                            <span>${f.label}</span>
                          </label>
                        `;
                      },
                    )}
                  </div>
                `,
              )}
              <div class="wwft-risk-result">
                <div class="form-group">
                  <label for="wwft-risk-class">Risicoklasse</label>
                  <select
                    id="wwft-risk-class"
                    .value=${this.riskClassDraft}
                    @change=${this._setRiskClass}
                  >
                    ${Object.entries(WWFT_RISK_LABELS).map(
                      ([value, meta]) => html`
                        <option value=${value}>${meta.label}</option>
                      `,
                    )}
                  </select>
                  <p class="field-hint">
                    Voorstel van het systeem:
                    <span class="w-badge ${WWFT_RISK_LABELS[this._suggested].cls}"
                      >${WWFT_RISK_LABELS[this._suggested].label}</span
                    >
                    ${this._override ? ' — u wijkt af van dit voorstel.' : ''}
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
                          placeholder="Bijv. tegenstrijdige informatie in de screening"
                          .value=${d.risk_reason ?? ''}
                          @input=${(e: Event) =>
                            this._setDraftField(
                              'risk_reason',
                              (e.target as HTMLInputElement).value,
                            )}
                        />
                      </div>
                    `
                  : ''}
              </div>
            </section>

            <section class="wwft-section">
              <h4>Stappen 1 t/m 8</h4>
              ${WWFT_STEPS.map((def) => {
                const step = d.steps.find((s) => s.step_number === def.number);
                if (!step) return html``;
                const folderOptions = WWFT_FOLDERS;
                const recommended = `T${def.number}`;
                const isCurrent = def.number === currentStep;
                return html`
                  <details class="wwft-step" ?open=${isCurrent}>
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
                      ${def.amlr
                        ? html`<p class="w-amlr">AMLR: ${def.amlr}</p>`
                        : ''}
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
                          <label>Verwijzing Permanent dossier</label>
                          <select
                            .value=${step.reference_folder ?? recommended}
                            @change=${(e: Event) =>
                              this._setStep(def.number, {
                                reference_folder: (e.target as HTMLSelectElement)
                                  .value,
                              })}
                          >
                            ${folderOptions.map(
                              (f) => html`
                                <option value=${f.code}>
                                  ${f.code === recommended
                                    ? `${f.label} (aanbevolen)`
                                    : f.label}
                                </option>
                              `,
                            )}
                          </select>
                        </div>
                        <div class="form-group">
                          <label>Bestand of nadere aanduiding</label>
                          <input
                            type="text"
                            maxlength="255"
                            placeholder="Bijv. KvK-uittreksel_2026.pdf"
                            .value=${step.reference_detail ?? ''}
                            @input=${(e: Event) =>
                              this._setStep(def.number, {
                                reference_detail: (e.target as HTMLInputElement)
                                  .value,
                              })}
                          />
                        </div>
                      </div>
                      <div class="form-group">
                        <label>Extra gegevens (bijv. UBO- of tekenbevoegdenoverzicht, screeninguitkomst)</label>
                        <textarea
                          rows="2"
                          .value=${(step.data?.extra as string) ?? ''}
                          @input=${(e: Event) =>
                            this._setStep(def.number, {
                              data: {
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
                      ${
                        step.completed_at
                          ? html`<p class="field-hint">
                              Afgerond op ${formatDateTimeNL(step.completed_at)}.
                            </p>`
                          : ''
                      }
                    </div>
                  </details>
                `;
              })}
            </section>

            <section class="wwft-section">
              <h4>Stap 7 · Vastlegging en conclusie</h4>
              <div class="form-group">
                <label for="wwft-conclusion">Conclusie</label>
                <textarea
                  id="wwft-conclusion"
                  rows="4"
                  placeholder="Samenvatting van bevindingen en de conclusie van het cliëntenonderzoek."
                  .value=${d.conclusion ?? ''}
                  @input=${(e: Event) =>
                    this._setDraftField(
                      'conclusion',
                      (e.target as HTMLTextAreaElement).value,
                    )}
                ></textarea>
              </div>
              <div class="form-group">
                <label for="wwft-decision">Beslissing</label>
                <textarea
                  id="wwft-decision"
                  rows="2"
                  placeholder="Bijv. relatie aangegaan met standaard cliëntenonderzoek."
                  .value=${d.decision ?? ''}
                  @input=${(e: Event) =>
                    this._setDraftField(
                      'decision',
                      (e.target as HTMLTextAreaElement).value,
                    )}
                ></textarea>
              </div>
              <p class="field-hint">
                Dit dossier vormt het bewijsmateriaal voor de toezichthouder.
                Elke wijziging wordt daarnaast in het auditlog vastgelegd.
              </p>
            </section>

            <div class="wwft-actions">
              <button class="btn-sm" type="button" @click=${this._onBack}>
                ← Terug
              </button>
              <button ?disabled=${this.saving}>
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