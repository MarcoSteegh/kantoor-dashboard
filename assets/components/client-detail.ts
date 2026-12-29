import { LitElement, html, TemplateResult } from 'lit';
import { formatDateNL, escapeText, nextBirthday } from '../utils.ts';
import { store } from '../store.ts';
import type { Client, PlanningItem, Task } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

const LEGAL_FORM_LABELS: Record<string, string> = {
  bv: 'B.V.',
  nv: 'N.V.',
  vof: 'V.O.F.',
  cv: 'C.V.',
  maatschap: 'Maatschap',
  eenmanszaak: 'Eenmanszaak',
  stichting: 'Stichting',
  vereniging: 'Vereniging',
  cooperatie: 'Coöperatie',
};

function legalFormLabel(form: string): string {
  return LEGAL_FORM_LABELS[form] || form;
}

/** Naam normaliseren voor taken↔klant-matching (hoofdletters/tekens negeren). */
export function normalizeClientName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tasksForClient(clientName: string): Task[] {
  const norm = normalizeClientName(clientName);
  if (!norm) return [];
  return store.tasks
    .filter((t) => normalizeClientName(t.meta.client) === norm)
    .sort((a, b) =>
      (a.deadline || '9999-99-99').localeCompare(b.deadline || '9999-99-99'),
    );
}

export class KcClientDetail extends LitElement {
  static properties = {
    client: { type: Object },
    planningItems: { type: Array },
    planningYear: { type: Number },
    showAllYears: { type: Boolean },
  };

  declare client: Client | null;
  declare planningItems: PlanningItem[];
  declare planningYear: number;
  declare showAllYears: boolean;

  createRenderRoot() {
    return this;
  }

  constructor() {
    super();
    this.client = null;
    this.planningItems = [];
    this.planningYear = new Date().getFullYear();
    this.showAllYears = false;
  }

  render() {
    try {
      if (!this.client) {
        return html`<kc-not-found></kc-not-found>`;
      }

      const client = this.client;
      const items = this.planningItems;
      const clientTasks = tasksForClient(client.name);
      const clientContacts = client.contacts || [];
      const streetLine = [client.street, client.house_number, client.addition]
        .filter(Boolean)
        .join(' ');
      const cityLine = [client.postcode, client.city].filter(Boolean).join(' ');
      const btwRegimeLabels: Record<string, string> = { none: 'Geen BTW', month: 'Maand', quarter: 'Kwartaal', year: 'Jaar' };
      const btwRegimeLabel = client.btw_regime ? (btwRegimeLabels[client.btw_regime] || client.btw_regime) : '';
      const hasInfo = Boolean(
        client.email ||
          client.phone ||
          streetLine ||
          cityLine ||
          client.accountant ||
          client.assistant_accountant ||
          btwRegimeLabel ||
          clientContacts.length,
      );

      let birthdayHtml: TemplateResult | string = '';
      if (client.birthdate) {
        const today = new Date();
        const bd = new Date(client.birthdate);
        const nextBd = nextBirthday(client.birthdate, today);
        const diffDays = Math.ceil(
          (nextBd.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
        );
        const age = nextBd.getFullYear() - bd.getFullYear();
        if (diffDays === 0) {
          birthdayHtml = html`<p class="p-birthday today">
            Vandaag jarig! (wordt ${age} jaar)
          </p>`;
        } else if (diffDays <= 14) {
          birthdayHtml = html`<p class="p-birthday soon">
            ${`Jarig over ${diffDays} dag${diffDays === 1 ? '' : 'en'} (wordt ${age} jaar)`}
          </p>`;
        }
      }

      return html`
        <div class="p-client-detail">
          <div class="p-client-hero">
            <div class="p-client-identity">
              <h3 class="p-client-name">${client.name}</h3>
              ${client.client_number || client.legal_form
                ? html`<div class="p-client-pills">
                    ${client.client_number
                      ? html`<span class="p-client-pill"><span class="p-client-sr-only">Klantnummer: </span>#${client.client_number}</span>`
                      : ''}
                    ${client.legal_form
                      ? html`<span class="p-client-pill"><span class="p-client-sr-only">Rechtsvorm: </span>${legalFormLabel(client.legal_form)}</span>`
                      : ''}
                  </div>`
                : ''}
            </div>
            <div class="p-client-actions">
              <button
                class="btn-sm btn-primary"
                data-on="add-planning"
                data-client="${client.id}"
              >
                + Planningitem
              </button>
              ${client.btw_regime !== 'none'
                ? html`<button
                    class="btn-sm"
                    data-on="open-btw-series"
                    data-client="${client.id}"
                    title="BTW-aangiften voor een heel jaar plannen"
                  >
                    + BTW-reeks
                  </button>`
                : ''}
              <button class="btn-sm" data-on="edit-client" data-id="${client.id}">
                Bewerken
              </button>
            </div>
          </div>
          ${birthdayHtml}
          ${hasInfo
            ? html`<dl class="p-client-info-card">
                ${client.email
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon p-client-info-icon--accent"
                          ><kc-icon name="mail" size="sm"></kc-icon
                        ></span>
                        E-mail
                      </dt>
                      <dd class="p-client-info-value">
                        <a class="p-client-link" href="mailto:${client.email}">${client.email}</a>
                      </dd>
                    </div>`
                  : ''}
                ${client.phone
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon p-client-info-icon--success"
                          ><kc-icon name="phone" size="sm"></kc-icon
                        ></span>
                        Telefoon
                      </dt>
                      <dd class="p-client-info-value">
                        <a
                          class="p-client-link p-client-link--phone"
                          href="#"
                          data-on="call-customer"
                          data-phone="${client.phone}"
                          data-client="${client.id}"
                          title="Bellen via 3CX"
                          >${client.phone}</a
                        >
                      </dd>
                    </div>`
                  : ''}
                ${streetLine || cityLine
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon"
                          ><kc-icon name="mapPin" size="sm"></kc-icon
                        ></span>
                        Adres
                      </dt>
                      <dd class="p-client-info-value">
                        <a
                          class="p-client-link"
                          href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([streetLine, cityLine].filter(Boolean).join(', '))}"
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Openen in Google Maps"
                        >
                          ${streetLine}${streetLine && cityLine ? html`<br />` : ''}${cityLine}
                        </a>
                      </dd>
                    </div>`
                  : ''}
                ${client.accountant
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon p-client-info-icon--accent"
                          ><kc-icon name="user" size="sm"></kc-icon
                        ></span>
                        Relatiebeheerder
                      </dt>
                      <dd class="p-client-info-value">${client.accountant}</dd>
                    </div>`
                  : ''}
                ${client.assistant_accountant
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon"
                          ><kc-icon name="user" size="sm"></kc-icon
                        ></span>
                        Assistent
                      </dt>
                      <dd class="p-client-info-value">${client.assistant_accountant}</dd>
                    </div>`
                  : ''}
                ${btwRegimeLabel
                  ? html`<div class="p-client-info-item">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon"
                          ><kc-icon name="calendar" size="sm"></kc-icon
                        ></span>
                        BTW-aangifte
                      </dt>
                      <dd class="p-client-info-value">${btwRegimeLabel}</dd>
                    </div>`
                  : ''}
                ${clientContacts.length
                  ? html`<div class="p-client-info-item p-client-info-item--wide">
                      <dt class="p-client-info-label">
                        <span class="p-client-info-icon p-client-info-icon--accent"
                          ><kc-icon name="users" size="sm"></kc-icon
                        ></span>
                        Contactpersonen
                      </dt>
                      <dd class="p-client-info-value p-client-contacts">
                        ${clientContacts.map(
                          (ct) => html`<div class="p-client-contact">
                            <strong>${ct.name}</strong>
                            ${ct.email || ct.phone
                              ? html`<div class="p-client-contact-links">
                                  ${ct.email
                                    ? html`<a class="p-client-link" href="mailto:${ct.email}"
                                        >${ct.email}</a
                                      >`
                                    : ''}
                                  ${ct.phone
                                    ? html`<a
                                        class="p-client-link p-client-link--phone"
                                        href="#"
                                        data-on="call-customer"
                                        data-phone="${ct.phone}"
                                        data-client="${client.id}"
                                        title="Bellen via 3CX"
                                        >${ct.phone}</a
                                      >`
                                    : ''}
                                </div>`
                              : ''}
                          </div>`,
                        )}
                      </dd>
                    </div>`
                  : ''}
              </dl>`
            : ''}
          <div class="p-client-planning-head">
            <h3 style="margin:var(--space-lg) 0 8px">
              Planning ${this.showAllYears ? 'alle jaren' : this.planningYear}
            </h3>
            <label class="p-client-all-years">
              <input
                type="checkbox"
                data-on="toggle-client-all-years"
                ?checked=${this.showAllYears}
              >
              Alle jaren
            </label>
          </div>
          <table class="audit-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Deadline</th>
                <th>Medewerker</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${items.map((pi) => {
                const user = store.users.find((u) => u.id === pi.user_id);
                return html`
                  <tr>
                    <td>
                      <span class="p-type-${pi.type}">${pi.typeCode}</span>
                      ${this.showAllYears
                        ? html`<span class="p-client-planning-year">${pi.year}</span>`
                        : ''}
                    </td>
                    <td>${formatDateNL(pi.deadline)}</td>
                    <td>${user ? user.name : '-'}</td>
                    <td>${planningStatusLit(pi.status)}</td>
                    <td>
                      <button
                        class="btn-sm"
                        data-on="edit-planning"
                        data-id="${pi.id}"
                      >
                        Bewerken
                      </button>
                    </td>
                  </tr>
                `;
              })}
              ${
                !items.length
                  ? html`<tr>
                      <td colspan="5">
                        <p class="empty-state">
                          Geen planningitems voor ${this.showAllYears ? 'alle jaren' : this.planningYear}.
                        </p>
                      </td>
                    </tr>`
                  : ''
              }
            </tbody>
          </table>
          <h3 style="margin:var(--space-lg) 0 8px">
            Taken (${clientTasks.length})
            <button
              class="btn-sm"
              data-on="open-client-tasks"
              data-client-name="${client.name}"
            >
              Naar Taken
            </button>
          </h3>
          <table class="audit-table" id="client-tasks-table">
            <thead>
              <tr>
                <th>Taak</th>
                <th>Dossiernummer</th>
                <th>Status</th>
                <th>Deadline</th>
                <th>Medewerker</th>
              </tr>
            </thead>
            <tbody>
              ${clientTasks.map(
                (t) => html`
                  <tr>
                    <td>${escapeText(t.title)}</td>
                    <td>${t.meta.dossierNumber || '-'}</td>
                    <td>${t.status}</td>
                    <td>${t.deadline ? formatDateNL(t.deadline) : '-'}</td>
                    <td>${t.user || '-'}</td>
                  </tr>
                `,
              )}
              ${
                !clientTasks.length
                  ? html`<tr>
                      <td colspan="5">
                        <p class="empty-state">Geen taken voor deze klant.</p>
                      </td>
                    </tr>`
                  : ''
              }
            </tbody>
          </table>
        </div>
      `;
    } catch (e) {
      console.error('[KcClientDetail] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">
        Fout bij laden klantgegevens.
      </p>`;
    }
  }
}

if (!customElements.get('kc-client-detail')) {
  customElements.define('kc-client-detail', KcClientDetail);
}
