import { LitElement, html } from 'lit';
import { escapeText } from '../utils.ts';
import { store } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

export class KcPlanningOverview extends LitElement {
  createRenderRoot() { return this; }

  get _totals() {
    type TotalEntry = { type: string; status: string; count: number; typeCode?: string; statusLabel?: string };
    const totals: Record<string, TotalEntry> = {};
    store.planningItems.forEach(pi => {
      const key = `${pi.type}|${pi.status}`;
      if (!totals[key]) totals[key] = { type: pi.type, status: pi.status, count: 0, typeCode: pi.typeCode, statusLabel: pi.statusLabel };
      totals[key].count++;
    });
    return Object.values(totals).sort((a, b) => a.type.localeCompare(b.type) || a.status.localeCompare(b.status));
  }

  render() {
    const types = this._totals;

    if (!types.length) {
      return html`<p class="empty-state">Geen planningitems voor dit jaar.</p>`;
    }

    return html`
      <table class="audit-table">
        <thead>
          <tr><th>Type</th><th>Status</th><th>Aantal</th></tr>
        </thead>
        <tbody>
          ${types.map(t => html`
            <tr>
              <td>${escapeText(t.typeCode)}</td>
              <td>${planningStatusLit(t.status)}</td>
              <td>${t.count}</td>
            </tr>
          `)}
        </tbody>
      </table>
    `;
  }
}

customElements.define('kc-planning-overview', KcPlanningOverview);
