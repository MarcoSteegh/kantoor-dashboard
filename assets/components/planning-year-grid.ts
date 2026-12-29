import { LitElement, html } from 'lit';
import { store, isClientActive } from '../store.ts';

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

  updated() {
    requestAnimationFrame(() => {
      const wrap = this.querySelector('.p-grid-wrap') as HTMLElement | null;
      if (!wrap) return;
      const isScrollable = wrap.scrollWidth > wrap.clientWidth;
      wrap.classList.toggle('scrollable', isScrollable);
      if (!isScrollable) return;
      const onScroll = () => {
        const atEnd = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 4;
        wrap.classList.toggle('scrollable', !atEnd);
      };
      wrap.removeEventListener('scroll', onScroll);
      wrap.addEventListener('scroll', onScroll, { passive: true });
    });
  }

  get _clients() {
    const userItems = store.planningItems.filter(pi => pi.user_id === this.userId);
    const clientIds = [...new Set(userItems.map(pi => pi.client_id))];
    // Gedeactiveerde klanten vallen uit operationele weergaven (historie blijft
    // in de data). Zonder deze filter kan dezelfde klantnaam twee keer in het
    // jaarrooster staan, bijv. na een dubbele Simplicate-relatie.
    const clients = store.planningClients.filter(c => clientIds.includes(c.id) && isClientActive(c));
    return clients.sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }

  render() {
    try {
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
                const label = c.client_number ? `#${c.client_number} ${c.name}` : c.name;
                return html`
                  <tr>
                    <td class="p-grid-client"><a href="#" data-on="view-client" data-id="${c.id}">${label}</a></td>
                    ${MONTHS_NL.map((_, m) => {
                      const cellItems = userItems.filter(pi => pi.month === m);
                      if (!cellItems.length) {
                        return html`<td class="p-grid-cell p-cell-empty" data-month="${MONTHS_NL[m]}"></td>`;
                      }
                      const statuses = cellItems.map(pi => pi.status);
                      const worst = statuses.includes('open') ? 'open' : statuses.includes('bezig') ? 'bezig' : statuses.includes('concept') ? 'concept' : statuses.includes('wacht') ? 'wacht' : 'gereed';
                      return html`
                        <td class="p-grid-cell p-cell-${worst}" data-month="${MONTHS_NL[m]}">
                          ${cellItems.map(pi => html`
                            <span class="p-grid-tag p-tag-${pi.status}" title="${pi.typeLabel}" data-on="edit-planning" data-id="${pi.id}">${pi.typeCode}</span>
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
    } catch (e) {
      console.error('[KcPlanningYearGrid] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden jaaroverzicht.</p>`;
    }
  }
}

if (!customElements.get('kc-planning-year-grid')) {
  customElements.define('kc-planning-year-grid', KcPlanningYearGrid);
}
