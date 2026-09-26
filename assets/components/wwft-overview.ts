import { LitElement, html } from 'lit';
import { showNotice } from '../render.ts';
import { formatDateNL, formatDateTimeNL } from '../utils.ts';
import './wwft-detail.ts';
import {
  fetchWwftDossiers,
  fetchWwftClients,
  fetchWwftSimplicateInfo,
  createWwftDossier,
  deleteWwftDossier,
  notifyWwftChanged,
  WWFT_STATUS_LABELS,
  WWFT_RISK_LABELS,
} from '../wwft.ts';
import type { WwftDossier, WwftClient } from '../wwft.ts';

export class KcWwftOverview extends LitElement {
  static properties = {
    dossiers: { type: Array },
    clients: { type: Array },
    newClientId: { type: Number },
    openId: { type: Number },
    loading: { type: Boolean },
    clientFilter: { type: String },
  };

  declare dossiers: WwftDossier[];
  declare clients: WwftClient[];
  declare newClientId: number | '';
  declare openId: number | null;
  declare loading: boolean;
  declare clientFilter: 'all' | 'organization' | 'person';

  private _simplicatePromise: Promise<void> | null = null;
  private _simplicateKvk: string | null = null;
  private _simplicateLegalForm: string | null = null;

  constructor() {
    super();
    this.dossiers = [];
    this.clients = [];
    this.newClientId = '';
    this.openId = null;
    this.loading = false;
    this.clientFilter = 'all';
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
      this.dossiers = await fetchWwftDossiers();
      this.clients = await fetchWwftClients();
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Dossiers laden mislukt.', 'error');
    } finally {
      this.loading = false;
    }
  };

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
  }

  private get _filteredClients(): WwftClient[] {
    if (this.clientFilter === 'all') return this.clients;
    return this.clients.filter((c) => (c.type ?? '') === this.clientFilter);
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
    try {
      const kvk = (this._simplicateKvk ?? '').replace(/[\s.-]/g, '');
      const id = await createWwftDossier(this.newClientId, {
        kvk_number: /^\d{8}$/.test(kvk) ? kvk : null,
        legal_form: this._simplicateLegalForm,
      });
      this.newClientId = '';
      this._simplicateKvk = null;
      this._simplicateLegalForm = null;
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

  private async _onDelete(dossier: WwftDossier): Promise<void> {
    if (!window.confirm(`WWFT/AMLR-dossier van ${dossier.client_name} definitief verwijderen?`)) {
      return;
    }
    try {
      await deleteWwftDossier(dossier.id);
      notifyWwftChanged();
      showNotice('Dossier verwijderd.', 'success');
    } catch (e) {
      showNotice(e instanceof Error ? e.message : 'Verwijderen mislukt.', 'error');
    }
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
          <div class="wwft-head">
            <h3>Cliëntenonderzoeken</h3>
            <div class="toolbar-actions">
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
<button @click=${this._create}>+ Nieuw dossier</button>
            </div>
          </div>
          ${
            this.newClientId !== '' &&
            (this._simplicateKvk !== null || this._simplicateLegalForm !== null)
              ? html`<p class="field-hint wwft-intro">
                  Ingeladen via Simplicate:
                  ${this._simplicateKvk
                    ? `KvK ${this._simplicateKvk}`
                    : 'geen KvK-nummer'}
                  ${this._simplicateLegalForm
                    ? ` · Rechtsvorm ${this._simplicateLegalForm}`
                    : ''}.
                </p>`
              : ''
          }
          <p class="field-hint wwft-intro">
            Wettelijke cliëntcontrole volgens de WWFT en, vanaf 10 juli 2027,
            de AMLR. Per bestaande klant één dossier met de 8 verplichte
            stappen. Start een dossier door rechts een klant te kiezen.
          </p>

          ${this.loading
            ? html`<p class="empty-state">Bezig met laden...</p>`
            : html`
                <table class="audit-table">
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
                    ${this.dossiers.map((d) => {
                      const status = WWFT_STATUS_LABELS[d.dossier_status];
                      const risk = WWFT_RISK_LABELS[d.risk_class];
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
                            <button
                              class="btn-sm w-btn-danger"
                              @click=${() => this._onDelete(d)}
                              >Verwijder</button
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
                        : ''
                    }
                  </tbody>
                </table>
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