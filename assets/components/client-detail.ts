import { LitElement, html, TemplateResult } from 'lit';
import { formatDateNL, escapeText, nextBirthday } from '../utils.ts';
import { store } from '../store.ts';
import type { Client, PlanningItem, Task } from '../store.ts';
import { planningStatusLit } from '../planning.ts';
import { KcButton } from './ui/KcButton.ts';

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
  };

  declare client: Client | null;
  declare planningItems: PlanningItem[];
  declare planningYear: number;

  createRenderRoot() {
    return this;
  }

  constructor() {
    super();
    this.client = null;
    this.planningItems = [];
    this.planningYear = new Date().getFullYear();
  }

  render() {
    try {
      if (!this.client) {
        return html`<kc-not-found></kc-not-found>`;
      }

      const client = this.client;
      const items = this.planningItems;
      const clientTasks = tasksForClient(client.name);
      const contactBlocks = (client.contacts || []).map(
        (ct: { name: string; email?: string; phone?: string }) =>
          html`<strong>${ct.name}</strong
            >${ct.email ? html`<br /><a href="mailto:${ct.email}" style="color:var(--accent);text-decoration:none">&#9993; ${ct.email}</a>` : ''}${ct.phone ? html`<br /><a href="#" data-on="call-customer" data-phone="${ct.phone}" data-client="${client.id}" style="color:var(--success);text-decoration:none;cursor:pointer" title="Bellen via 3CX">&#9742; ${ct.phone}</a>` : ''}`,
      );
      const clientContacts = contactBlocks.flatMap((block, i) =>
        i === 0 ? [block] : [html`<br />`, block],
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
          <h3>${client.name}</h3>
          ${client.client_number ? html`<p class="p-client-kvk">Klantnummer: #${client.client_number}</p>` : ''}
          ${client.email ? html`<p style="margin:0 0 2px"><a href="mailto:${client.email}" style="color:var(--accent);text-decoration:none">&#9993; ${client.email}</a></p>` : ''}
          ${client.phone ? html`<p style="margin:0 0 2px"><a href="#" data-on="call-customer" data-phone="${client.phone}" data-client="${client.id}" style="color:var(--success);text-decoration:none;cursor:pointer" title="Bellen via 3CX">&#9742; ${client.phone}</a></p>` : html`<p style="margin:0 0 2px;color:var(--muted)">&#9742; —</p>`}
          ${client.street || client.city ? html`<p style="color:var(--muted)">${client.street || ''}${client.house_number ? ' ' + client.house_number : ''}${client.addition ? ' ' + client.addition : ''}<br />${client.postcode || ''} ${client.city || ''}</p>` : ''}
          ${client.relation_manager ? html`<p style="color:var(--muted)">Medewerker: ${client.relation_manager}</p>` : ''}
          ${client.legal_form ? html`<p style="color:var(--muted)">Rechtsvorm: ${legalFormLabel(client.legal_form)}</p>` : ''}
          ${clientContacts.length ? html`<p class="p-client-contacts">${clientContacts}</p>` : ''}
          ${birthdayHtml}
          <div style="margin:var(--space-lg) 0">
            <kc-button
              size="sm"
              variant="primary"
              data-on="add-planning"
              data-client="${client.id}"
            >
              + Planningitem
            </kc-button>
            <kc-button size="sm" variant="secondary" data-on="edit-client" data-id="${client.id}">
              Bewerken
            </kc-button>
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
                    </td>
                    <td>${formatDateNL(pi.deadline)}</td>
                    <td>${user ? user.name : '-'}</td>
                    <td>${planningStatusLit(pi.status)}</td>
                    <td>
                      <kc-button
                        size="sm"
                        variant="secondary"
                        data-on="edit-planning"
                        data-id="${pi.id}"
                      >
                        Bewerken
                      </kc-button>
                    </td>
                  </tr>
                `;
              })}
              ${
                !items.length
                  ? html`<tr>
                      <td colspan="5">
                        <p class="empty-state">
                          Geen planningitems voor dit jaar.
                        </p>
                      </td>
                    </tr>`
                  : ''
              }
            </tbody>
          </table>
          <h3 style="margin:var(--space-lg) 0 8px">
            Taken (${clientTasks.length})
            <kc-button
              size="sm"
              variant="secondary"
              data-on="open-client-tasks"
              data-client-name="${client.name}"
            >
              Naar Taken
            </kc-button>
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
