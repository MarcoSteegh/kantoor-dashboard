import { LitElement, html } from 'lit';
import { escapeText } from '../utils.ts';
import { store } from '../store.ts';

const MONTHS_NL = ['jan','feb','mrt','apr','mei','jun','jul','aug','sep','okt','nov','dec'];

export class KcPlanningYearGrid extends LitElement {
  static properties = {
    userId: { type: Number },
    userName: { type: String },
  };

  declare userId: number;
  declare userName: string;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.userId = 0;
    this.userName = '';
  }

  get _clients() {
    const userItems = store.planningItems.filter(pi => pi.user_id === this.userId);
    const clientIds = [...new Set(userItems.map(pi => pi.client_id))];
    const clients = store.planningClients.filter(c => clientIds.includes(c.id));
    return clients.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }

  render() {
    if (!this._clients.length) {
      return html`<p class="empty-state">Geen klanten met planning voor dit jaar.</p>`;
    }

    return html`
      <div class="p-grid-wrap">
        <table class="p-grid">
          <thead>
            <tr>
              <th class="p-grid-client">Klant</th>
              ${MONTHS_NL.map(m => html`<th>${m}</th>`)}
            </tr>
          </thead>
          <tbody>
            ${this._clients.map(c => {
              const userItems = store.planningItems.filter(pi => pi.client_id === c.id && pi.user_id === this.userId);
              const label = c.client_number ? `#${escapeText(c.client_number)} ${escapeText(c.name)}` : escapeText(c.name);
              return html`
                <tr>
                  <td class="p-grid-client"><a href="#" data-on="view-client" data-id="${c.id}">${label}</a></td>
                  ${MONTHS_NL.map((_, m) => {
                    const cellItems = userItems.filter(pi => pi.month === m);
                    if (!cellItems.length) {
                      return html`<td class="p-grid-cell p-cell-empty"></td>`;
                    }
                    const statuses = cellItems.map(pi => pi.status);
                    const worst = statuses.includes('open') ? 'open' : statuses.includes('bezig') ? 'bezig' : 'gereed';
                    return html`
                      <td class="p-grid-cell p-cell-${worst}">
                        ${cellItems.map(pi => html`
                          <span class="p-grid-tag p-tag-${pi.status}" title="${escapeText(pi.typeLabel)}" data-on="edit-planning" data-id="${pi.id}">${escapeText(pi.typeCode)}</span>
                        `)}
                      </td>
                    `;
                  })}
                </tr>
              `;
            })}
          </tbody>
        </table>
      </div>
    `;
  }
}

customElements.define('kc-planning-year-grid', KcPlanningYearGrid);
