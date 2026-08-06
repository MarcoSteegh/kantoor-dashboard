import { LitElement, html } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { Client } from '../store.ts';

const RECENT_KEY = 'recentClientIds';
const RECENT_MAX = 5;
const PAGE_SIZE = 50;

function getRecentIds(): number[] {
  return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
}

function renderClientCard(c: Client) {
  const contacts = (c.contacts || []).map((ct: { name: string; email?: string; phone?: string }) => {
    let lines = `<span style="font-weight:500">${ct.name}</span>`;
    if (ct.email) lines += '<br><a href="mailto:' + ct.email + '" style="color:var(--accent);text-decoration:none;font-size:var(--font-sm)">&#9993; ' + ct.email + '</a>';
    if (ct.phone) lines += '<br><a href="#" data-on="call-customer" data-phone="' + ct.phone + '" data-client="' + c.id + '" style="color:var(--success);text-decoration:none;font-size:var(--font-sm);cursor:pointer" title="Bellen via 3CX">&#9742; ' + ct.phone + '</a>';
    return lines;
  }).join('<br>');
  return html`
    <div class="p-client-card">
      <div class="p-client-card-header">
        <strong>${c.name}</strong>
        ${c.client_number ? html`<span class="p-client-kvk">#${c.client_number}</span>` : ''}
      </div>
      ${contacts ? html`<div class="p-client-contacts">${unsafeHTML(contacts)}</div>` : ''}
      <div class="p-card-actions">
        <button class="btn-sm" data-on="view-client" data-id="${c.id}">Bekijken</button>
        <button class="btn-sm" data-on="edit-client" data-id="${c.id}">Bewerken</button>
      </div>
    </div>
  `;
}

export class KcClientsList extends LitElement {
  static properties = {
    clients: { type: Array },
    search: { type: String },
    typeFilter: { type: String },
  };

  declare clients: Client[];
  declare search: string;
  declare typeFilter: string;
  private _visibleCount: number;
  private _scrollHandler: (() => void) | null;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.clients = [];
    this.search = '';
    this.typeFilter = '';
    this._visibleCount = PAGE_SIZE;
    this._scrollHandler = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._scrollHandler = () => this._onScroll();
    const scrollContainer = this.closest('.view');
    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', this._scrollHandler, { passive: true });
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._scrollHandler) {
      const scrollContainer = this.closest('.view');
      if (scrollContainer) {
        scrollContainer.removeEventListener('scroll', this._scrollHandler);
      }
      this._scrollHandler = null;
    }
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('clients') || changed.has('search') || changed.has('typeFilter')) {
      this._visibleCount = PAGE_SIZE;
    }
  }

  private _onScroll() {
    const container = this.closest('.view');
    if (!container) return;
    if (container.scrollTop + container.clientHeight >= container.scrollHeight - 200) {
      const filtered = this._getFiltered();
      if (this._visibleCount < filtered.length) {
        this._visibleCount = Math.min(this._visibleCount + PAGE_SIZE, filtered.length);
        this.requestUpdate();
      }
    }
  }

  private _getFiltered(): Client[] {
    const search = this.search.toLowerCase().trim();
    return this.clients.filter((c: Client) => {
      if (search && !c.name.toLowerCase().includes(search) && !(c.client_number || '').toLowerCase().includes(search)) return false;
      if (this.typeFilter && c.type !== this.typeFilter) return false;
      return true;
    }).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }

  render() {
    try {
      const sorted = this._getFiltered();

      if (!sorted.length) {
        return html`<p class="empty-state">Geen klanten gevonden.</p>`;
      }

      const recentIds = (!this.search && !this.typeFilter) ? getRecentIds() : [];
      const recentClients = recentIds
        .map(id => sorted.find(c => c.id === id))
        .filter((c): c is Client => c !== undefined)
        .slice(0, RECENT_MAX);

      const visible = sorted.slice(0, this._visibleCount);
      const hasMore = this._visibleCount < sorted.length;

      return html`
        ${recentClients.length ? html`
          <div class="clients-recent-section">
            <h3 class="clients-section-title">Recent bekeken</h3>
            <div class="clients-recent-grid">
              ${recentClients.map(c => renderClientCard(c))}
            </div>
            <hr class="clients-divider">
          </div>
        ` : ''}
        <div class="clients-all-grid">
          ${visible.map(c => renderClientCard(c))}
        </div>
        ${hasMore ? html`<div class="clients-load-more" style="text-align:center;padding:16px;color:var(--muted)">
          ${sorted.length - this._visibleCount} van ${sorted.length} klanten — scroll naar beneden voor meer
        </div>` : ''}
      `;
    } catch (e) {
      console.error('[KcClientsList] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden klanten.</p>`;
    }
  }
}

customElements.define('kc-clients-list', KcClientsList);
