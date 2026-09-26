import { LitElement, html } from 'lit';
import { formatDateTimeNL } from '../utils.ts';
import type { AuditEntry } from '../store.ts';

export class KcAuditLog extends LitElement {
  static properties = {
    rows: { type: Array },
    page: { type: Number },
    total: { type: Number },
    loading: { type: Boolean },
  };

  declare rows: AuditEntry[];
  declare page: number;
  declare total: number;
  declare loading: boolean;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.rows = [];
    this.page = 1;
    this.total = 0;
    this.loading = false;
  }

  get _totalPages() {
    return Math.ceil(this.total / 50) || 1;
  }

  render() {
    if (this.loading) {
      return html`<p>Laden...</p>`;
    }

    if (!this.rows.length) {
      return html`<p>Geen logboekregels.</p>`;
    }

    return html`
      <table class="audit-table">
        <thead>
          <tr><th>Datum</th><th>Gebruiker</th><th>Actie</th><th>Type</th><th>ID</th><th>Omschrijving</th><th>IP</th></tr>
        </thead>
        <tbody>
          ${this.rows.map(r => html`
            <tr>
              <td>${formatDateTimeNL(r.created_at)}</td>
              <td>${r.user_name ?? '-'}</td>
              <td>${r.action}</td>
              <td>${r.entity_type}</td>
              <td>${r.entity_id ?? '-'}</td>
              <td>${r.summary}</td>
              <td>${r.ip_address === '::1' || r.ip_address === '127.0.0.1' ? 'lokaal' : (r.ip_address ?? '-')}</td>
            </tr>
          `)}
        </tbody>
      </table>
      <p id="audit-page-info">Pagina ${this.page} van ${this._totalPages} (${this.total} totaal)</p>
      <div class="flex-row" style="gap:var(--space-sm)">
        <button id="audit-prev" class="btn-sm" ?disabled=${this.page <= 1} @click=${() => this._changePage(-1)}>Vorige</button>
        <button id="audit-next" class="btn-sm" ?disabled=${this.page >= this._totalPages} @click=${() => this._changePage(1)}>Volgende</button>
      </div>
    `;
  }

  _changePage(delta: number) {
    this.dispatchEvent(new CustomEvent('page-change', { detail: { page: this.page + delta }, bubbles: true, composed: true }));
  }
}

if (!customElements.get('kc-audit-log')) {
  customElements.define('kc-audit-log', KcAuditLog);
}
