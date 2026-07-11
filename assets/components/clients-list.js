// @ts-nocheck
import { LitElement, html } from 'lit';
import { escapeText } from '../utils.js';

export class KcClientsList extends LitElement {
  static properties = {
    clients: { type: Array },
    search: { type: String },
  };

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.clients = [];
    this.search = '';
  }

  render() {
    const search = this.search.toLowerCase().trim();
    const filtered = search
      ? this.clients.filter(c => c.name.toLowerCase().includes(search) || (c.client_number || '').toLowerCase().includes(search))
      : this.clients;

    if (!filtered.length) {
      return html`<p class="empty-state">Geen klanten gevonden.</p>`;
    }

    const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'nl'));

    return html`
      ${sorted.map(c => {
        const contacts = (c.contacts || []).map(ct => escapeText(ct.name)).join(', ');
        return html`
          <div class="p-client-card">
            <div class="p-client-card-header">
              <strong>${escapeText(c.name)}</strong>
              ${c.client_number ? html`<span class="p-client-kvk">#${escapeText(c.client_number)}</span>` : ''}
            </div>
            ${contacts ? html`<div class="p-client-contacts">${contacts}</div>` : ''}
            <div class="p-card-actions">
              <button class="btn-sm" data-on="view-client" data-id="${c.id}">Bekijken</button>
              <button class="btn-sm" data-on="edit-client" data-id="${c.id}">Bewerken</button>
            </div>
          </div>
        `;
      })}
    `;
  }
}

customElements.define('kc-clients-list', KcClientsList);
