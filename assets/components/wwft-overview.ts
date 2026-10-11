import { LitElement, html, nothing } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateNL, formatDateTimeNL } from '../utils.ts';
import './wwft-detail.ts';
import {
  fetchWwftDossiers,
  fetchWwftClients,
  fetchWwftOfficeDocuments,
  fetchWwftSimplicateInfo,
  fetchWwftRetentionOverview,
  createWwftDossier,
  notifyWwftChanged,
  WWFT_STATUS_LABELS,
  wwftRiskBadge,
} from '../wwft.ts';
import type { WwftDossier, WwftClient, WwftOfficeDocument, WwftRetentionOverview } from '../wwft.ts';
import { store } from '../store.ts';
import { openWwftComplianceModal } from '../wwft-compliance-admin.ts';

export class KcWwftOverview extends LitElement {
  static properties = {
    dossiers: { type: Array },
    clients: { type: Array },
    newClientId: { type: Number },
    openId: { type: Number },
    loading: { type: Boolean },
    clientFilter: { type: String },
    retentionOpen: { type: Boolean },
    retentionLoading: { type: Boolean },
    retentionOverview: { type: Object },
    officeDocuments: { type: Array },
  };

  declare dossiers: WwftDossier[];
  declare clients: WwftClient[];
  declare newClientId: number | '';
  declare openId: number | null;
  declare loading: boolean;
  declare clientFilter: 'all' | 'organization' | 'person';
  /** Of het bewaartermijn-overzicht (F7) is geopend. Alleen beheerder. */
  declare retentionOpen: boolean;
  declare retentionLoading: boolean;
  declare retentionOverview: WwftRetentionOverview | null;
  declare officeDocuments: WwftOfficeDocument[];

  private _simplicatePromise: Promise<void> | null = null;
  private _simplicateKvk: string | null = null;
  private _simplicateLegalForm: string | null = null;
  private _simplicateVerified = false;

  constructor() {
    super();
    this.dossiers = [];
    this.clients = [];
    this.newClientId = '';
    this.openId = null;
    this.loading = false;
    this.clientFilter = (localStorage.getItem('wwft-client-filter') as 'all' | 'organization' | 'person') ?? 'all';
    this.retentionOpen = false;
    this.retentionLoading = false;
    this.retentionOverview = null;
    this.officeDocuments = [];
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('wwft-dossiers-updated', this._load);
    void this._load();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('wwft-dossiers-updated', this._load);
  }

  private _load = async (): Promise<void> => {
    try {
      this.loading = true;
      const result = await fetchWwftDossiers();
      this.dossiers = result.data;
      this.clients = await fetchWwftClients();
      // Kantoorbeleid laden voor de beheerder-banner. Niet-blokkerend: als dit
      // faalt, blijft het overzicht bruikbaar en toont het paneel de fout.
      if (store.currentUser?.role === 'beheerder') {
        try {
          this.officeDocuments = await fetchWwftOfficeDocuments();
        } catch {
          this.officeDocuments = [];
        }
      }
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Dossiers laden mislukt.', 'error');
    } finally {
      this.loading = false;
    }
  };

  /**
   * Kantoorstatus: ontbreekt de KRA of het risicobeleid, of is de reviewdatum
   * verstreken, dan staat dat hier als signaal. Het blokkeert geen dossiers.
   */
  private _renderOfficeBanner() {
    if (store.currentUser?.role !== 'beheerder') return nothing;
    const current = (type: WwftOfficeDocument['doc_type']): WwftOfficeDocument | null =>
      this.officeDocuments.find((d) => d.doc_type === type && d.is_current) ?? null;
    const kra = current('risk_assessment');
    const policy = current('policy');
    const missing: string[] = [];
    if (!kra) missing.push('kantoorbrede risicoanalyse');
    else if (kra.is_overdue) missing.push(`risicoanalyse (reviewdatum ${kra.review_due_date} verstreken)`);
    if (!policy) missing.push('schriftelijk risicobeleid');
    else if (policy.is_overdue) missing.push(`risicobeleid (reviewdatum ${policy.review_due_date} verstreken)`);
    if (missing.length === 0) return nothing;
    return html`
      <p class="field-error" role="alert">
        Kantoorbeleid ontbreekt of is verlopen: ${missing.join('; ')}.
        <button class="btn-sm" @click=${() => void openWwftComplianceModal()}>
          Kantoorbeleid beheren
        </button>
      </p>
    `;
  }

  /**
   * Bewaartermijn-overzicht (F7) ophalen. Read-only: toont welke termijnen
   * verstreken zijn. De API beperkt dit tot de rol beheerder; de knop is voor
   * andere rollen niet zichtbaar.
   */
  private _onToggleRetention = async (): Promise<void> => {
    this.retentionOpen = !this.retentionOpen;
    if (!this.retentionOpen || this.retentionOverview) return;
    try {
      this.retentionLoading = true;
      this.retentionOverview = await fetchWwftRetentionOverview();
    } catch (e) {
      showNotice(
        e instanceof Error ? e.message : 'Bewaartermijn-overzicht laden mislukt.',
        'error',
      );
    } finally {
      this.retentionLoading = false;
    }
  };

  /**
   * Bewaartermijn-paneel (F7), alleen zichtbaar voor de rol beheerder. Er wordt
   * niets verwijderd: het overzicht is een signaal om een bewaarbesluit te
   * nemen, niet een opruimactie.
   */
  private _renderRetentionOverview() {
    if (store.currentUser?.role !== 'beheerder') return nothing;
    const data = this.retentionOverview;
    const rows = (data?.dossiers ?? []).filter((row) => row.eligible);
    return html`
      <section class="wwft-retention-overview">
        <h4>Bewaartermijn <span class="wwft-retention-hint">(na einde cliëntrelatie)</span></h4>
        <button class="btn-sm" @click=${this._onToggleRetention}>
          ${this.retentionOpen ? 'Verberg overzicht' : 'Toon overzicht'}
        </button>
        <button class="btn-sm" @click=${() => void openWwftComplianceModal()}>
          Instellingen aanpassen
        </button>
        ${this.retentionOpen
          ? html`
              ${this.retentionLoading
                ? html`<p class="wwft-retention-meta">Overzicht laden…</p>`
                : data
                  ? html`
                      <p class="wwft-retention-meta">
                        Bewaartermijn: ${data.policy_years} jaar na het einde van de
                        relatie. ${data.eligible} van ${data.total} dossiers hebben
                        een einddatum; ${data.overdue} daarvan hebben een verstreken
                        termijn. Er wordt niets verwijderd.
                      </p>
                      <table class="wwft-retention-table">
                        <thead>
                          <tr>
                            <th>Klant</th>
                            <th>Status</th>
                            <th>Einddatum relatie</th>
                            <th>Termijn verloopt</th>
                            <th>Resterend</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${rows.length === 0
                            ? html`<tr>
                                <td colspan="5">
                                  <p class="empty-state">
                                    Geen dossiers met een vastgelegde einddatum.
                                  </p>
                                </td>
                              </tr>`
                            : rows.map((row) => {
                                const cls = row.overdue
                                  ? 'is-overdue'
                                  : (row.days_remaining ?? 9999) <= 30
                                    ? 'is-due'
                                    : '';
                                return html`<tr class=${cls}>
                                  <td>${row.client_name}</td>
                                  <td>
                                    ${WWFT_STATUS_LABELS[
                                      row.dossier_status as keyof typeof WWFT_STATUS_LABELS
                                    ]?.label ?? row.dossier_status}
                                  </td>
                                  <td>${formatDateNL(row.base_date ?? '')}</td>
                                  <td>
                                    ${formatDateNL(row.retention_until ?? '')}
                                    ${row.overdue ? html`<strong> — verstreken</strong>` : ''}
                                  </td>
                                  <td>
                                    ${row.overdue
                                      ? '—'
                                      : `${row.days_remaining ?? 0} ${row.days_remaining === 1 ? 'dag' : 'dagen'}`}
                                  </td>
                                </tr>`;
                              })}
                        </tbody>
                      </table>
                    `
                  : html`<p class="empty-state">Overzicht niet beschikbaar.</p>`}
            `
          : nothing}
      </section>
    `;
  }

  private _onNewClientChange(e: Event): void {
    const value = (e.target as HTMLSelectElement).value;
    this.newClientId = value === '' ? '' : Number(value);
    this._simplicatePromise = null;
    this._simplicateKvk = null;
    this._simplicateLegalForm = null;
    if (this.newClientId !== '') {
      this._simplicatePromise = (async () => {
        try {
          const info = await fetchWwftSimplicateInfo(this.newClientId as number);
          this._simplicateKvk = info.kvk_number;
          this._simplicateLegalForm = info.legal_form;
          this.requestUpdate();
        } catch {
          // Simplicate niet bereikbaar of fout bij ophalen: velden blijven leeg.
          this._simplicateKvk = null;
          this._simplicateLegalForm = null;
          this.requestUpdate();
        }
      })();
    }
  }

  private _onClientFilterChange(e: Event): void {
    const value = (e.target as HTMLSelectElement).value;
    this.clientFilter = value === 'all' ? 'all' : value === 'person' ? 'person' : 'organization';
    this.newClientId = '';
    this._simplicatePromise = null;
    this._simplicateKvk = null;
    this._simplicateLegalForm = null;
    this._simplicateVerified = false;
    localStorage.setItem('wwft-client-filter', this.clientFilter);
  }

  private get _filteredClients(): WwftClient[] {
    if (this.clientFilter === 'all') return this.clients;
    return this.clients.filter((c) => (c.type ?? '') === this.clientFilter);
  }

  /** Dossiers die binnen het gekozen klanttypefilter vallen. Het type komt van
   * het dossier zelf (client_type); de cliëntenlijst bevat alleen klanten
   * zonder dossier en is uitsluitend bedoeld voor de aanmaakdropdown. */
  private get _visibleDossiers(): WwftDossier[] {
    if (this.clientFilter === 'all') return this.dossiers;
    return this.dossiers.filter((d) => (d.client_type ?? '') === this.clientFilter);
  }

  private async _create(): Promise<void> {
    if (this.newClientId === '') {
      showNotice('Kies eerst een klant.', 'error');
      return;
    }
    if (this._simplicatePromise) {
      try {
        await this._simplicatePromise;
      } catch {
        // negeer: prefills zijn optioneel
      }
    }
    // Simplicate-gegevens moeten expliciet geverifieerd worden (geen auto-verified)
    const hasSimplicateData = this._simplicateKvk !== null || this._simplicateLegalForm !== null;
    if (hasSimplicateData && !this._simplicateVerified) {
      showNotice('Verifieer eerst de Simplicate-gegevens voordat u het dossier aanmaakt.', 'warning');
      return;
    }
    try {
      const kvk = (this._simplicateKvk ?? '').replace(/[\s.-]/g, '');
      const id = await createWwftDossier(this.newClientId, {
        kvk_number: /^\d{8}$/.test(kvk) ? kvk : null,
        legal_form: this._simplicateLegalForm,
      });
      this.newClientId = '';
      this._simplicateKvk = null;
      this._simplicateLegalForm = null;
      this._simplicateVerified = false;
      this._simplicatePromise = null;
      if (id === null) {
        showNotice('Dossier aanmaken is mislukt.', 'error');
        return;
      }
      notifyWwftChanged();
      this.openId = id;
      showNotice('WWFT/AMLR-dossier aangemaakt.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Aanmaken mislukt.', 'error');
    }
  }

  private _onOpen(dossierId: number): void {
    this.openId = dossierId;
  }

  private _onBack(): void {
    this.openId = null;
    void this._load();
  }

  /**
   * Zet de cursor op de klantkeuze voor een nieuw dossier. Wordt aangeroepen
   * door de globale sneltoets Ctrl/Cmd+N.
   */
  _startNew(): void {
    this.querySelector<HTMLSelectElement>('select.wwft-new-client')?.focus();
  }

  render() {
    try {
      if (this.openId !== null) {
        return html`
          <kc-wwft-detail
            .dossierId=${this.openId}
            @wwft-back=${this._onBack}
          ></kc-wwft-detail>
        `;
      }

      return html`
        <div class="wwft-overview">
          ${this._renderOfficeBanner()}
          <div class="wwft-head">
            <h3>Cliëntenonderzoeken</h3>
            <div class="wwft-head-actions">
              <select
                class="wwft-filter-select"
                aria-label="Filter klanttype"
                title="Klanttype"
                .value=${this.clientFilter}
                @change=${this._onClientFilterChange}
              >
                <option value="all">Alles</option>
                <option value="organization">Ondernemingen</option>
                <option value="person">Personen</option>
              </select>
              <div class="wwft-new-dossier">
                <select
                  class="wwft-new-client"
                  aria-label="Kies klant voor nieuw dossier"
                  .value=${String(this.newClientId)}
                  @change=${this._onNewClientChange}
                >
                  <option value="">Kies klant...</option>
                  ${this._filteredClients.map(
                    (c) => html`<option value=${c.id}>${c.name}</option>`,
                  )}
                </select>
                <button class="btn btn-primary" @click=${this._create}>+ Nieuw dossier</button>
              </div>
            </div>
          </div>
          ${
            this.newClientId !== '' &&
            (this._simplicateKvk !== null || this._simplicateLegalForm !== null)
              ? html`
                  <div class="wwft-simplicate-verify">
                    <p class="field-hint wwft-intro">
                      Ingeladen via Simplicate:
                      ${this._simplicateKvk
                        ? `KvK ${this._simplicateKvk}`
                        : 'geen KvK-nummer'}
                      ${this._simplicateLegalForm
                        ? ` · Rechtsvorm ${this._simplicateLegalForm}`
                        : ''}.
                    </p>
                    <label class="form-group">
                      <input
                        type="checkbox"
                        ?checked=${this._simplicateVerified}
                        @change=${(e: Event) =>
                          (this._simplicateVerified = (e.target as HTMLInputElement).checked)}
                      />
                      <span>Ik verifieer dat deze Simplicate-gegevens (KvK, rechtsvorm) correct zijn.</span>
                    </label>
                    <p class="field-hint" style="color:var(--warning);margin-top:4px">
                      Simplicate-gegevens worden pas gebruikt na handmatige verificatie (SYNC ≠ VERIFIED).
                    </p>
                  </div>
                `
              : ''
          }
          <p class="field-hint wwft-intro">
            Wettelijke cliëntcontrole volgens de WWFT en, vanaf 10 juli 2027, de AMLR. Per bestaande klant één dossier met de 8 verplichte stappen. Start een dossier door een klant te kiezen.
          </p>
          <p class="wwft-retention-note">
            Hard verwijderen van WWFT/AMLR-dossiers is tijdelijk uitgeschakeld om gegevensverlies te voorkomen.
          </p>

          ${this.loading
            ? html`<p class="empty-state">Bezig met laden...</p>`
            : html`
              <div class="wwft-table-wrap" tabindex="0" aria-label="Dossierlijst; horizontaal scrollbaar">
                <table class="audit-table wwft-table">
                  <thead>
                    <tr>
                      <th>Klant</th>
                      <th>KvK</th>
                      <th>Status</th>
                      <th>Risico</th>
                      <th>Voortgang</th>
                      <th>Volgende review</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${this._visibleDossiers.map((d) => {
                      const status = WWFT_STATUS_LABELS[d.dossier_status];
                      const risk = wwftRiskBadge(d.risk_class);
                      const done = d.steps_done ?? 0;
                      const total = d.steps_total ?? 8;
                      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                      return html`
                        <tr>
                          <td>
                            <a
                              href="#"
                              class="wwft-client-link"
                              @click=${(e: Event) => {
                                e.preventDefault();
                                this._onOpen(d.id);
                              }}
                            >${d.client_name}</a
                            >
                            ${d.client_number
                              ? html`<span class="wwft-client-nr"
                                  >#${d.client_number}</span
                                >`
                              : ''}
                          </td>
                          <td>${d.kvk_number ? d.kvk_number : '—'}</td>
                          <td><span class="w-badge ${status.cls}">${status.label}</span></td>
                          <td><span class="w-badge ${risk.cls}">${risk.label}</span></td>
                          <td>
                            <span class="w-progress-label"
                              >${done}/${total}</span
                            >
                            <div class="w-progress">
                              <span style="width:${pct}%"></span>
                            </div>
                          </td>
                          <td>${d.next_review_date ? formatDateNL(d.next_review_date) : '—'}</td>
                          <td>
                            <button
                              class="btn-sm"
                              @click=${() => this._onOpen(d.id)}
                              >Bekijk</button
                            >
                          </td>
                        </tr>
                      `;
                    })}
                    ${
                      !this.dossiers.length
                        ? html`<tr>
                            <td colspan="7">
                              <p class="empty-state">
                                Nog geen WWFT/AMLR-dossiers. Kies een klant
                                om het eerste dossier te starten.
                              </p>
                            </td>
                          </tr>`
                        : this._visibleDossiers.length === 0
                          ? html`<tr>
                              <td colspan="7">
                                <p class="empty-state">
                                  Geen dossiers van dit klanttype.
                                </p>
                              </td>
                            </tr>`
                          : ''
                    }
                  </tbody>
                </table>
              </div>
              `}
          <p class="field-hint" style="margin-top:12px">
            Laatst bijgewerkt:
            ${this.dossiers.length
              ? formatDateTimeNL(
                  this.dossiers
                    .map((d) => d.updated_at)
                    .sort()
                    .pop() as string,
                )
              : '—'}
          </p>
          ${this._renderRetentionOverview()}
        </div>
      `;
    } catch (e) {
      console.error('[KcWwftOverview] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">
        Fout bij laden overzicht.
      </p>`;
    }
  }
}

if (!customElements.get('kc-wwft-overview')) {
  customElements.define('kc-wwft-overview', KcWwftOverview);
}
