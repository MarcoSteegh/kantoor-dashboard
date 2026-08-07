import { LitElement, html } from 'lit';
import { store } from '../store.ts';
import { planningStatusLit } from '../planning.ts';

export class KcPlanningOverview extends LitElement {
  createRenderRoot() { return this; }

  get _totals() {
    type TotalEntry = { type: string; status: string; count: number; typeTotal: number; typeCode?: string; statusLabel?: string };
    const totals: Record<string, TotalEntry> = {};
    const typeCounts: Record<string, number> = {};
    store.planningItems.forEach(pi => {
      typeCounts[pi.type] = (typeCounts[pi.type] || 0) + 1;
    });
    store.planningItems.forEach(pi => {
      const key = `${pi.type}|${pi.status}`;
      if (!totals[key]) totals[key] = { type: pi.type, status: pi.status, count: 0, typeTotal: typeCounts[pi.type], typeCode: pi.typeCode, statusLabel: pi.statusLabel };
      totals[key].count++;
    });
    return Object.values(totals).sort((a, b) => a.type.localeCompare(b.type) || a.status.localeCompare(b.status));
  }

  private _onTypeClick(type: string, typeCode: string) {
    const items = store.planningItems.filter(pi => pi.type === type);
    const total = items.length;

    const byStatus: Record<string, number> = { open: 0, bezig: 0, concept: 0, wacht: 0, gereed: 0 };
    items.forEach(pi => { byStatus[pi.status] = (byStatus[pi.status] || 0) + 1; });

    const byUser: Record<string, { name: string; open: number; bezig: number; concept: number; wacht: number; gereed: number }> = {};
    items.forEach(pi => {
      const uid = pi.user_id || 0;
      if (!byUser[uid]) {
        const user = store.users.find(u => u.id === pi.user_id);
        byUser[uid] = { name: user?.name || 'Niet toegewezen', open: 0, bezig: 0, concept: 0, wacht: 0, gereed: 0 };
      }
      byUser[uid][pi.status as keyof typeof byUser[string]]++;
    });

    const event = new CustomEvent('show-type-detail', {
      detail: { type, typeCode, total, byStatus, byUser },
      bubbles: true,
      composed: true,
    });
    this.dispatchEvent(event);
  }

  render() {
    try {
      const types = this._totals;

      if (!types.length) {
        return html`<p class="empty-state">Geen planningitems voor dit jaar.</p>`;
      }

      return html`
        <table class="audit-table">
          <thead>
            <tr><th>Type</th><th>Status</th><th>Aantal</th><th>Totaal</th><th>%</th></tr>
          </thead>
          <tbody>
            ${types.map(t => html`
              <tr>
                <td><a href="#" class="overview-type-link" @click=${(e: Event) => { e.preventDefault(); this._onTypeClick(t.type, t.typeCode || t.type); }}>${t.typeCode}</a></td>
                <td>${planningStatusLit(t.status)}</td>
                <td>${t.count}</td>
                <td>${t.typeTotal}</td>
                <td>${t.typeTotal > 0 ? Math.round(t.count / t.typeTotal * 100) : 0}%</td>
              </tr>
            `)}
          </tbody>
        </table>
      `;
    } catch (e) {
      console.error('[KcPlanningOverview] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden overzicht.</p>`;
    }
  }
}

if (!customElements.get('kc-planning-overview')) {
  customElements.define('kc-planning-overview', KcPlanningOverview);
}
