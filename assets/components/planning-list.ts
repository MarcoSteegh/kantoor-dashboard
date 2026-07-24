import { LitElement, html } from 'lit';
import { formatDateNL, getDueMeta } from '../utils.ts';
import { store } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

export class KcPlanningList extends LitElement {
  static properties = {
    userId: { type: Number },
    statusFilter: { type: String },
    clientId: { type: Number },
  };

  declare userId: number;
  declare statusFilter: string;
  declare clientId: number;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.userId = 0;
    this.statusFilter = '';
    this.clientId = 0;
  }

  get _items() {
    return store.planningItems.filter(pi => {
      if (this.userId && pi.user_id !== this.userId) return false;
      if (this.statusFilter && pi.status !== this.statusFilter) return false;
      if (this.clientId && pi.client_id !== this.clientId) return false;
      return true;
    }).sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''));
  }

  render() {
    const items = this._items;

    if (!items.length) {
      return html`<p class="empty-state">Geen planningitems gevonden.</p>`;
    }

    return html`
      ${items.map(pi => {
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
    `;
  }
}

customElements.define('kc-planning-list', KcPlanningList);
