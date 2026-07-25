import { LitElement, html } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import type { Client } from '../store.ts';

export class KcClientsList extends LitElement {
  static properties = {
    clients: { type: Array },
    search: { type: String },
    typeFilter: { type: String },
  };

  declare clients: Client[];
  declare search: string;
  declare typeFilter: string;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.clients = [];
    this.search = '';
    this.typeFilter = '';
  }

  render() {
    const search = this.search.toLowerCase().trim();
    const filtered = this.clients.filter((c: Client) => {
      if (search && !c.name.toLowerCase().includes(search) && !(c.client_number || '').toLowerCase().includes(search)) return false;
      if (this.typeFilter && c.type !== this.typeFilter) return false;
      return true;
    });

    if (!filtered.length) {
      return html`<p class="empty-state">Geen klanten gevonden.</p>`;
    }

    const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'nl'));

    return html`
      ${sorted.map(c => {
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
      })}
    `;
  }
}

customElements.define('kc-clients-list', KcClientsList);
