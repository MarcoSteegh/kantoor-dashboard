import { LitElement, html, type TemplateResult } from 'lit';
import { isClientActive, type Client } from '../store.ts';

const RECENT_KEY = 'recentClientIds';
const SORT_KEY = 'clientsSort';
const PAGE_SIZE = 50;

function numericPrefix(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d+)/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) ? n : null;
}

function compareByNumber(a: Client, b: Client): number {
  const an = numericPrefix(a.client_number);
  const bn = numericPrefix(b.client_number);
  // Missing numbers sort last.
  if (an === null && bn === null) return a.name.localeCompare(b.name, 'nl');
  if (an === null) return 1;
  if (bn === null) return -1;
  if (an !== bn) return an - bn;
  // Tie-breaker: full string, then name.
  const cmp = String(a.client_number).localeCompare(String(b.client_number), 'nl', { numeric: true });
  if (cmp !== 0) return cmp;
  return a.name.localeCompare(b.name, 'nl');
}

export function getRecentIds(): number[] {
  return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
}

export function renderClientCard(c: Client) {
  const rows: TemplateResult[] = [];
  (c.contacts || []).forEach((ct) => {
    if (rows.length) rows.push(html`<br />`);
    rows.push(html`<span style="font-weight:500">${ct.name}</span>`);
    if (ct.email) {
      rows.push(
        html`<br /><a
            href="mailto:${ct.email}"
            style="color:var(--accent);text-decoration:none;font-size:var(--font-sm)"
            >✉ ${ct.email}</a
          >`,
      );
    }
    if (ct.phone) {
      rows.push(
        html`<br /><a
            href="#"
            data-on="call-customer"
            data-phone="${ct.phone}"
            data-client="${c.id}"
            style="color:var(--success);text-decoration:none;font-size:var(--font-sm);cursor:pointer"
            title="Bellen via 3CX"
            >☎ ${ct.phone}</a
          >`,
      );
    }
  });
  return html`
    <div class="p-client-card">
      <div class="p-client-card-header">
        <strong>${c.name}</strong>
        ${c.client_number ? html`<span class="p-client-kvk">#${c.client_number}</span>` : ''}
      </div>
      ${rows.length ? html`<div class="p-client-contacts">${rows}</div>` : ''}
      <div class="p-card-actions">
        <button class="btn-sm" data-on="view-client" data-id="${c.id}">
          Bekijken
        </button>
        <button class="btn-sm" data-on="edit-client" data-id="${c.id}">
          Bewerken
        </button>
      </div>
    </div>
  `;
}

export class KcClientsList extends LitElement {
  static properties = {
    clients: { type: Array },
    search: { type: String },
    typeFilter: { type: String },
    sort: { type: String },
  };

  declare clients: Client[];
  declare search: string;
  declare typeFilter: string;
  declare sort: 'name' | 'number' | 'recent';
  private _visibleCount: number;
  private _scrollHandler: (() => void) | null;

  createRenderRoot() {
    return this;
  }

  constructor() {
    super();
    this.clients = [];
    this.search = '';
    this.typeFilter = '';
    let stored = 'name';
    try { stored = localStorage.getItem(SORT_KEY) || 'name'; } catch { /* ignore */ }
    this.sort = (stored === 'number' || stored === 'recent') ? stored : 'name';
    this._visibleCount = PAGE_SIZE;
    this._scrollHandler = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._scrollHandler = () => this._onScroll();
    const sc = this.closest('.view-scroll') || this.closest('.view');
    if (sc)
      sc.addEventListener('scroll', this._scrollHandler, { passive: true });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._scrollHandler) {
      const sc = this.closest('.view-scroll') || this.closest('.view');
      if (sc) sc.removeEventListener('scroll', this._scrollHandler);
      this._scrollHandler = null;
    }
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('sort')) {
      try { localStorage.setItem(SORT_KEY, this.sort); } catch { /* ignore */ }
    }
    if (
      changed.has('clients') ||
      changed.has('search') ||
      changed.has('typeFilter') ||
      changed.has('sort')
    ) {
      this._visibleCount = PAGE_SIZE;
    }
  }

  private _onScroll() {
    const sc = this.closest('.view-scroll') || this.closest('.view');
    if (!sc) return;
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 200) {
      const filtered = this._getFiltered();
      if (this._visibleCount < filtered.length) {
        this._visibleCount = Math.min(
          this._visibleCount + PAGE_SIZE,
          filtered.length,
        );
        this.requestUpdate();
      }
    }
  }

  private _getFiltered(): Client[] {
    const search = this.search.toLowerCase().trim();
    const filtered = this.clients.filter((c: Client) => {
      if (!isClientActive(c)) return false;
      if (
        search &&
        !c.name.toLowerCase().includes(search) &&
        !(c.client_number || '').toLowerCase().includes(search)
      )
        return false;
      if (this.typeFilter && c.type !== this.typeFilter) return false;
      return true;
    });

    const sort = this.sort || 'name';

    if (sort === 'number') {
      return filtered.sort((a, b) => compareByNumber(a, b));
    }
    if (sort === 'recent') {
      const recent = getRecentIds();
      const rank = (id: number) => {
        const i = recent.indexOf(id);
        return i === -1 ? Number.MAX_SAFE_INTEGER : i;
      };
      return filtered.sort((a, b) => {
        const r = rank(a.id) - rank(b.id);
        if (r !== 0) return r;
        return a.name.localeCompare(b.name, 'nl');
      });
    }
    return filtered.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }

  render() {
    try {
      const sorted = this._getFiltered();

      if (!sorted.length) {
        return html`<p class="empty-state">Geen klanten gevonden.</p>`;
      }

      const visible = sorted.slice(0, this._visibleCount);
      const hasMore = this._visibleCount < sorted.length;

      return html`
        <div class="clients-all-grid">
          ${visible.map((c) => renderClientCard(c))}
        </div>
        ${
          hasMore
            ? html`<div
                class="clients-load-more"
                style="text-align:center;padding:16px;color:var(--muted)"
              >
                ${`${sorted.length - this._visibleCount} van ${sorted.length} klanten — scroll naar beneden voor meer`}
              </div>`
            : ''
        }
      `;
    } catch (e) {
      console.error('[KcClientsList] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">
        Fout bij laden klanten.
      </p>`;
    }
  }
}

if (!customElements.get('kc-clients-list')) {
  customElements.define('kc-clients-list', KcClientsList);
}
