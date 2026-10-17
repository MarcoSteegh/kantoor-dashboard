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
  previewWwftRetentionPurge,
  executeWwftRetentionPurge,
  createWwftDossier,
  notifyWwftChanged,
  WWFT_STATUS_LABELS,
  wwftRiskBadge,
} from '../wwft.ts';
import type { WwftDossier, WwftClient, WwftOfficeDocument, WwftPurgeResult, WwftRetentionOverview, WwftSimplicateInfo } from '../wwft.ts';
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
    purgeDossierId: { type: Number },
    purgeLoading: { type: Boolean },
    purgePreview: { type: Object },
    simplicateInfo: { type: Object },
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
  /** Dossier waarvoor een purge-preview is opgevraagd; null betekent geen. */
  declare purgeDossierId: number | null;
  declare purgeLoading: boolean;
  declare purgePreview: WwftPurgeResult | null;
  declare officeDocuments: WwftOfficeDocument[];

  private _simplicatePromise: Promise<void> | null = null;
  private _simplicateVerified = false;
  declare simplicateInfo: WwftSimplicateInfo | null;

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
    this.purgeDossierId = null;
    this.purgeLoading = false;
    this.purgePreview = null;
    this.simplicateInfo = null;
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
   * Dossiers waarvan een OSR-bevinding nog bevestigd moet worden door de
   * ingelogde gebruiker. Diegene die de bevinding vastlegde mag het
   * eindresultaat niet zelf vastleggen (art. 8 Wwft, functionele
   * scheiding), dus het werk ligt bij de reviewer van het dossier of, voor
   * een beheerder, bij wie het dossier op dat moment opent. Zonder deze
   * lijst zou iemand het alleen tegenkomen door elk dossier open te klappen.
   */
  private _renderQueue() {
    const user = store.currentUser;
    if (!user) return nothing;
    const isAdmin = user.role === 'beheerder';
    const waiting = this._visibleDossiers.filter((d) => {
      if ((d.osr_pending ?? 0) === 0) return false;
      // De beheerder mag elk dossier afhandelen; anderen alleen het dossier
      // waarvan zij de reviewer zijn.
      return isAdmin || d.reviewer_id === user.id;
    });
    const elsewhere = isAdmin
      ? 0
      : this._visibleDossiers.filter(
          (d) => (d.osr_pending ?? 0) > 0 && d.reviewer_id !== user.id,
        ).length;
    if (waiting.length === 0 && elsewhere === 0) return nothing;
    return html`
      <section class="wwft-queue" aria-label="Bevindingen wachten op bevestiging">
        <h4>Wacht op jou</h4>
        ${waiting.length > 0
          ? html`
              <p class="field-hint">
                ${waiting.length === 1
                  ? 'Er staat 1 dossier klaar om af te handelen.'
                  : `Er staan ${waiting.length} dossiers klaar om af te handelen.`}
                Je mag het eindresultaat niet zelf vastleggen als je de bevinding ook hebt gevonden.
              </p>
              <ul class="wwft-queue-list">
                ${waiting.map(
                  (d) => html`
                    <li>
                      <button class="wwft-queue-item" @click=${() => this._onOpen(d.id)}>
                        <span class="wwft-queue-client">${d.client_name}</span>
                        <span class="wwft-queue-count"
                          >${d.osr_pending}
                          ${d.osr_pending === 1 ? 'bevinding' : 'bevindingen'} te bevestigen</span
                        >
                      </button>
                    </li>
                  `,
                )}
              </ul>
            `
          : html`<p class="field-hint">Niets te doen. Er staan geen bevindingen open waarvan jij de reviewer bent.</p>`}
        ${elsewhere > 0
          ? html`
              <p class="field-hint">
                Daarnaast staan er bevindingen open in ${elsewhere === 1 ? '1 dossier' : `${elsewhere} dossiers`}
                waar een collega de reviewer is. Die kan die afhandelen.
              </p>
            `
          : ''}
      </section>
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
   * Droge run voor één dossier: toont vooraf exact wat een purge zou
   * verwijderen. Verandert niets; de server schrijft geen logrij.
   */
  private _onPurgePreview = async (dossierId: number): Promise<void> => {
    this.purgeDossierId = dossierId;
    this.purgePreview = null;
    try {
      this.purgeLoading = true;
      this.purgePreview = await previewWwftRetentionPurge(dossierId);
    } catch (e) {
      showNotice(
        e instanceof Error ? e.message : 'Purge-preview laden mislukt.',
        'error',
      );
      this.purgeDossierId = null;
    } finally {
      this.purgeLoading = false;
    }
  };

  private _onPurgeCancel = (): void => {
    this.purgeDossierId = null;
    this.purgePreview = null;
  };

  /**
   * Echte purge, pas na de preview. De retention_until uit de preview gaat
   * mee als bewijs dat de bevestiging op een actuele preview slaat; de
   * server weigert een verouderde bevestiging.
   */
  private _onPurgeConfirm = async (): Promise<void> => {
    const preview = this.purgePreview;
    if (!preview || this.purgeDossierId == null) return;
    try {
      this.purgeLoading = true;
      const result = await executeWwftRetentionPurge(
        preview.scope.dossier_id,
        preview.scope.retention_until,
      );
      const removed = Object.values(result.scope.tables).reduce((a, b) => a + b, 0);
      showNotice(
        `Dossier opgeschoond: ${removed} rijen verwijderd, ` +
          `${result.scope.suspicions_anonymized} meldingen geanonimiseerd.`,
        'success',
      );
      this.purgeDossierId = null;
      this.purgePreview = null;
      // Overzicht verversen: de aantallen in een nieuwe preview zijn nu nul.
      this.retentionOverview = await fetchWwftRetentionOverview();
      notifyWwftChanged();
    } catch (e) {
      showNotice(
        e instanceof Error ? e.message : 'Opschonen mislukt.',
        'error',
      );
    } finally {
      this.purgeLoading = false;
    }
  };

  /**
   * Bewaartermijn-paneel (F7), alleen zichtbaar voor de rol beheerder. Het
   * overzicht zelf verwijdert niets; per dossier met verstreken termijn kan
   * de beheerder via een preview expliciet een purge bevestigen (fase 2.3).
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
                        relatie${data.policy_reference ? html` (beleid: ${data.policy_reference})` : ''}.
                        ${data.eligible} van ${data.total} dossiers hebben
                        een einddatum; ${data.overdue} daarvan hebben een verstreken
                        termijn. Er wordt niets automatisch verwijderd.
                      </p>
                      <table class="wwft-retention-table">
                        <thead>
                          <tr>
                            <th>Klant</th>
                            <th>Status</th>
                            <th>Einddatum relatie</th>
                            <th>Termijn verloopt</th>
                            <th>Resterend</th>
                            <th>Actie</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${rows.length === 0
                            ? html`<tr>
                                <td colspan="6">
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
                                  <td>
                                    ${row.overdue
                                      ? html`<button
                                          class="btn-sm"
                                          type="button"
                                          ?disabled=${this.purgeLoading}
                                          @click=${() => void this._onPurgePreview(row.dossier_id)}
                                        >
                                          Opschonen
                                        </button>`
                                      : nothing}
                                  </td>
                                </tr>`;
                              })}
                        </tbody>
                      </table>
                      ${this._renderPurgePreview(data)}
                    `
                  : html`<p class="empty-state">Overzicht niet beschikbaar.</p>`}
            `
          : nothing}
      </section>
    `;
  }

  /**
   * Preview van een purge (fase 2.3): wat verdwijnt er, wat blijft er. Pas na
   * expliciete bevestiging wist de server echt; de preview zelf verandert
   * niets.
   */
  private _renderPurgePreview(data: WwftRetentionOverview) {
    if (this.purgeDossierId == null) return nothing;
    if (this.purgeLoading && !this.purgePreview) {
      return html`<p class="wwft-retention-meta">Preview laden…</p>`;
    }
    const preview = this.purgePreview;
    if (!preview) return nothing;
    const scope = preview.scope;
    const row = data.dossiers.find((d) => d.dossier_id === scope.dossier_id);
    const nonEmpty = Object.entries(scope.tables).filter(([, count]) => count > 0);
    const total = nonEmpty.reduce((sum, [, count]) => sum + count, 0);
    return html`
      <div class="wwft-purge-preview" role="group" aria-label="Purge-preview">
        <h5>
          Opschonen: ${row?.client_name ?? `dossier ${scope.dossier_id}`}
          (termijn tot ${formatDateNL(scope.retention_until)})
        </h5>
        <p class="wwft-retention-meta">
          Dit is een preview: er is nog niets verwijderd. Bij bevestiging
          verdwijnen ${total} rijen
          ${nonEmpty.length > 0 ? html`(${nonEmpty.map(([table, count]) => `${table}: ${count}`).join(', ')})` : nothing},
          worden ${scope.suspicions_anonymized} meldingen geanonimiseerd
          (alleen de beschrijving; referenties blijven) en worden
          ${scope.dossier_columns_cleared.length} dossiervelden leeggemaakt.
          Het dossier zelf, de meldreferenties, de audit trail en dit
          purge-logboek blijven bewaard.
        </p>
        <button
          class="btn-sm btn-danger"
          type="button"
          ?disabled=${this.purgeLoading}
          @click=${() => void this._onPurgeConfirm()}
        >
          Definitief opschonen
        </button>
        <button
          class="btn-sm"
          type="button"
          ?disabled=${this.purgeLoading}
          @click=${this._onPurgeCancel}
        >
          Annuleren
        </button>
      </div>
    `;
  }

  private _onNewClientChange(e: Event): void {
    const value = (e.target as HTMLSelectElement).value;
    this.newClientId = value === '' ? '' : Number(value);
    this._simplicatePromise = null;
    this.simplicateInfo = null;
    this._simplicateVerified = false;
    if (this.newClientId !== '') {
      this._simplicatePromise = (async () => {
        try {
          this.simplicateInfo = await fetchWwftSimplicateInfo(this.newClientId as number);
          this.requestUpdate();
        } catch {
          // Simplicate niet bereikbaar of fout bij ophalen: velden blijven leeg.
          this.simplicateInfo = null;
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
    this.simplicateInfo = null;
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

  /** Of er Simplicate-gegevens zijn om te verifiëren (één veld is genoeg). */
  private _simplicateLoaded(info: WwftSimplicateInfo): boolean {
    return (
      info.kvk_number !== null ||
      info.legal_form !== null ||
      info.statutory_name !== null ||
      info.trade_name !== null ||
      info.entity_address_line !== null ||
      info.entity_postal_code !== null ||
      info.entity_city !== null ||
      info.entity_country !== null
    );
  }

  /** Leesbare opsomming van de ingeladen gegevens voor het verificatieblok. */
  private _simplicateSummary(info: WwftSimplicateInfo): string {
    const parts: string[] = [
      info.kvk_number ? `KvK ${info.kvk_number}` : 'geen KvK-nummer',
    ];
    if (info.legal_form) parts.push(`rechtsvorm ${info.legal_form}`);
    if (info.statutory_name) parts.push(`statutaire naam ${info.statutory_name}`);
    if (info.trade_name) parts.push(`handelsnaam ${info.trade_name}`);
    const address = [
      info.entity_address_line,
      info.entity_postal_code,
      info.entity_city,
      info.entity_country,
    ]
      .filter((part): part is string => part !== null)
      .join(', ');
    if (address !== '') parts.push(`adres ${address}`);
    return parts.join(' · ');
  }

  private async _create(): Promise<void> {    if (this.newClientId === '') {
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
    const info = this.simplicateInfo;
    const hasSimplicateData =
      info !== null &&
      (info.kvk_number !== null ||
        info.legal_form !== null ||
        info.statutory_name !== null ||
        info.trade_name !== null ||
        info.entity_address_line !== null ||
        info.entity_postal_code !== null ||
        info.entity_city !== null ||
        info.entity_country !== null);
    if (hasSimplicateData && !this._simplicateVerified) {
      showNotice('Verifieer eerst de Simplicate-gegevens voordat u het dossier aanmaakt.', 'warning');
      return;
    }
    try {
      const kvk = (info?.kvk_number ?? '').replace(/[\s.-]/g, '');
      const id = await createWwftDossier(this.newClientId, {
        kvk_number: /^\d{8}$/.test(kvk) ? kvk : null,
        legal_form: info?.legal_form ?? null,
        statutory_name: info?.statutory_name ?? null,
        trade_name: info?.trade_name ?? null,
        entity_address_line: info?.entity_address_line ?? null,
        entity_postal_code: info?.entity_postal_code ?? null,
        entity_city: info?.entity_city ?? null,
        entity_country: info?.entity_country ?? null,
      });
      this.newClientId = '';
      this.simplicateInfo = null;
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
          ${this._renderQueue()}
          <div class="wwft-head">
            <h3>Cliëntenonderzoeken</h3>
            <div class="wwft-head-actions">
              <select
                id="wwft-filter-clienttype"
                name="wwft_client_filter"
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
                  id="wwft-new-dossier-client"
                  name="wwft_new_dossier_client"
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
            this.newClientId !== '' && this.simplicateInfo !== null && this._simplicateLoaded(this.simplicateInfo)
              ? html`
                  <div class="wwft-simplicate-verify">
                    <p class="field-hint wwft-intro">
                      Ingeladen via Simplicate:
                      ${this._simplicateSummary(this.simplicateInfo)}.
                    </p>
                    <label class="form-group">
                      <input
                        type="checkbox"
                        ?checked=${this._simplicateVerified}
                        @change=${(e: Event) =>
                          (this._simplicateVerified = (e.target as HTMLInputElement).checked)}
                      />
                      <span>Ik verifieer dat deze Simplicate-gegevens correct zijn en verantwoordelijk blijven.</span>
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
                      <th>Aandacht</th>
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
                          <td>
                            ${(d.osr_pending ?? 0) > 0
                              ? html`<span
                                  class="w-badge w-badge-attention"
                                  title="${d.osr_pending} bevinding(en) wachten op bevestiging van het eindresultaat"
                                  >${d.osr_pending} te bevestigen</span
                                >`
                              : html`<span class="w-badge w-badge-none">—</span>`}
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
