import { LitElement, html, TemplateResult } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { formatDateNL } from '../utils.ts';
import { store } from '../store.ts';
import type { Client, PlanningItem } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

export class KcClientDetail extends LitElement {
  static properties = {
    client: { type: Object },
    planningItems: { type: Array },
    planningYear: { type: Number },
  };

  declare client: Client | null;
  declare planningItems: PlanningItem[];
  declare planningYear: number;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.client = null;
    this.planningItems = [];
    this.planningYear = new Date().getFullYear();
  }

  render() {
    if (!this.client) {
      return html`<kc-not-found></kc-not-found>`;
    }

    const client = this.client;
    const items = this.planningItems;
    const contacts = (client.contacts || []).map((ct: { name: string; email?: string; phone?: string }) => {
      let display = ct.name;
      if (ct.email) display += ' (' + ct.email + ')';
      if (ct.phone) display += ' <a href="tel:' + ct.phone.replace(/\s/g, '') + '" title="Bellen via 3CX" style="color:var(--success);text-decoration:none;margin-left:4px">&#128222;</a>';
      return display;
    }).join(', ');

    let birthdayHtml: TemplateResult | string = '';
    if (client.birthdate) {
      const today = new Date();
      const bd = new Date(client.birthdate);
      const nextBd = new Date(today.getFullYear(), bd.getMonth(), bd.getDate());
      if (nextBd < today) nextBd.setFullYear(nextBd.getFullYear() + 1);
      const diffDays = Math.ceil((nextBd.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      const age = nextBd.getFullYear() - bd.getFullYear();
      if (diffDays === 0) {
        birthdayHtml = html`<p class="p-birthday today">Vandaag jarig! (wordt ${age} jaar)</p>`;
      } else if (diffDays <= 14) {
        birthdayHtml = html`<p class="p-birthday soon">Jarig over ${diffDays} dag${diffDays === 1 ? '' : 'en'} (wordt ${age} jaar)</p>`;
      }
    }

    return html`
      <div class="p-client-detail">
        <h3>${client.name}</h3>
        ${client.client_number ? html`<p class="p-client-kvk">Klantnummer: #${client.client_number}</p>` : ''}
        ${contacts ? html`<p class="p-client-contacts">${unsafeHTML(contacts)}</p>` : ''}
        ${birthdayHtml}
        <div style="margin:var(--space-lg) 0">
          <button class="btn-sm" data-on="add-planning" data-client="${client.id}">+ Planningitem</button>
          <button class="btn-sm" data-on="edit-client" data-id="${client.id}">Bewerken</button>
        </div>
        <table class="audit-table">
          <thead><tr><th>Type</th><th>Deadline</th><th>Medewerker</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${items.map(pi => {
              const user = store.users.find(u => u.id === pi.user_id);
              return html`
                <tr>
                  <td><span class="p-type-${pi.type}">${pi.typeCode}</span> ${pi.typeLabel}</td>
                  <td>${formatDateNL(pi.deadline)}</td>
                  <td>${user ? user.name : '-'}</td>
                  <td>${planningStatusLit(pi.status)}</td>
                  <td><button class="btn-sm" data-on="edit-planning" data-id="${pi.id}">Bewerken</button></td>
                </tr>
              `;
            })}
            ${!items.length ? html`<tr><td colspan="5"><p class="empty-state">Geen planningitems voor dit jaar.</p></td></tr>` : ''}
          </tbody>
        </table>
      </div>
    `;
  }
}

customElements.define('kc-client-detail', KcClientDetail);
