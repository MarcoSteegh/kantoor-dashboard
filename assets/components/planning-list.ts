import { LitElement, html } from 'lit';
import { formatDateNL, getDueMeta } from '../utils.ts';
import { store } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

const PAGE_SIZE = 50;

export class KcPlanningList extends LitElement {
  static properties = {
    userId: { type: Number },
    statusFilter: { type: String },
    clientId: { type: Number },
    clientType: { type: String },
    search: { type: String },
  };

  declare userId: number;
  declare statusFilter: string;
  declare clientId: number;
  declare clientType: string;
  declare search: string;
  private _visibleCount: number;
  private _scrollHandler: (() => void) | null;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.userId = 0;
    this.statusFilter = '';
    this.clientId = 0;
    this.clientType = '';
    this.search = '';
    this._visibleCount = PAGE_SIZE;
    this._scrollHandler = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._scrollHandler = () => this._onScroll();
    const sc = this.closest('.view-scroll') || this.closest('.view');
    if (sc) sc.addEventListener('scroll', this._scrollHandler, { passive: true });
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
    if (changed.has('userId') || changed.has('statusFilter') || changed.has('clientId') || changed.has('clientType') || changed.has('search')) {
      this._visibleCount = PAGE_SIZE;
    }
  }

  private _onScroll() {
    const sc = this.closest('.view-scroll') || this.closest('.view');
    if (!sc) return;
    if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 200) {
      const items = this._items;
      if (this._visibleCount < items.length) {
        this._visibleCount = Math.min(this._visibleCount + PAGE_SIZE, items.length);
        this.requestUpdate();
      }
    }
  }

  get _items() {
    const search = this.search.toLowerCase().trim();
    return store.planningItems.filter(pi => {
      if (this.userId && pi.user_id !== this.userId) return false;
      if (this.statusFilter && pi.status !== this.statusFilter) return false;
      if (this.clientId && pi.client_id !== this.clientId) return false;
      if (this.clientType) {
        const client = store.planningClients.find(c => c.id === pi.client_id);
        if (!client || client.type !== this.clientType) return false;
      }
      if (search) {
        const clientName = (pi.client_name || '').toLowerCase();
        const notes = (pi.notes || '').toLowerCase();
        const typeCode = (pi.typeCode || '').toLowerCase();
        if (!clientName.includes(search) && !notes.includes(search) && !typeCode.includes(search)) return false;
      }
      return true;
    }).sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));
  }

  render() {
    try {
      const items = this._items;

      if (!items.length) {
        return html`<p class="empty-state">Geen planningitems gevonden.</p>`;
      }

      const visible = items.slice(0, this._visibleCount);
      const hasMore = this._visibleCount < items.length;

      return html`
        ${visible.map(pi => {
          const due = getDueMeta(pi, new Date());
          const userName = pi.user_id
            ? (store.users.find(u => u.id === pi.user_id)?.name || 'Onbekend')
            : 'Nog niet toegewezen';
          return html`
            <div class="p-card">
              <div class="p-card-header">
                <span class="p-card-title">${pi.client_name}</span>
                <span class="p-card-type p-type-${pi.type}">${pi.typeCode}</span>
              </div>
              <div class="p-card-meta">${pi.typeLabel} · ${formatDateNL(pi.deadline)} ${due.message ? html`<span class="${due.stateClass}">${due.message}</span>` : ''}</div>
              <div class="p-card-meta">${planningStatusLit(pi.status)} · ${userName}</div>
              <div class="p-card-actions">
                <button class="btn-sm" data-on="edit-planning" data-id="${pi.id}">Bewerken</button>
                <button class="btn-sm" data-on="delete-planning" data-id="${pi.id}">Verwijderen</button>
              </div>
            </div>
          `;
        })}
        ${hasMore ? html`<div style="text-align:center;padding:16px;color:var(--muted)">
          ${items.length - this._visibleCount} van ${items.length} items — scroll naar beneden voor meer
        </div>` : ''}
      `;
    } catch (e) {
      console.error('[KcPlanningList] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden planning.</p>`;
    }
  }
}

if (!customElements.get('kc-planning-list')) {
  customElements.define('kc-planning-list', KcPlanningList);
}
