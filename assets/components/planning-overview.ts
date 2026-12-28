import { LitElement, html } from 'lit';
import { store } from '../store.ts';
import { LEGAL_FORM_LABELS, legalFormLabel } from '../config.ts';
import { planningStatusLit } from '../planning.ts';

const MONTHS_NL = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];
const UNRECOGNIZED_FORM = 'Onbekend / niet ingevuld';
const PERSON_FORM = 'Particulier';

function normalizeLegalForm(form: string | null | undefined): string {
  const raw = (form || '').trim().toLowerCase();
  if (!raw) return '';
  const normalized = raw.replace(/\./g, '').replace(/\s+/g, ' ').trim();
  if (['bv', 'besloten vennootschap'].includes(normalized)) return 'bv';
  if (['nv', 'naamloze vennootschap'].includes(normalized)) return 'nv';
  if (['vof', 'vennootschap onder firma'].includes(normalized)) return 'vof';
  if (['cv', 'commanditaire vennootschap'].includes(normalized)) return 'cv';
  if (['maatschap', 'mts'].includes(normalized)) return 'maatschap';
  if (normalized === 'eenmanszaak') return 'eenmanszaak';
  if (['stichting', 'stg'].includes(normalized)) return 'stichting';
  if (['vereniging', 'vng'].includes(normalized)) return 'vereniging';
  if (['cooperatie', 'coöperatie', 'cooperatieve vereniging', 'coöperatieve vereniging', 'ua', 'u a'].includes(normalized)) return 'cooperatie';
  if (LEGAL_FORM_LABELS[normalized]) return normalized;
  if (LEGAL_FORM_LABELS[raw]) return raw;
  return normalized;
}

function legalFormBucket(client: { legal_form?: string | null; type?: string | null }): string {
  const normalized = normalizeLegalForm(client.legal_form);
  if (normalized && LEGAL_FORM_LABELS[normalized]) return legalFormLabel(normalized);
  if (!normalized && client.type === 'person') return PERSON_FORM;
  return UNRECOGNIZED_FORM;
}



export class KcPlanningOverview extends LitElement {
  static properties = {
    year: { type: Number },
  };
  declare year: number;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.year = new Date().getFullYear();
  }

  get _monthlyLegalFormTotals() {
    const forms = new Map<string, Map<number, Set<number>>>();
    const formByClientId = new Map<number, string>();
    store.planningClients.forEach(client => {
      formByClientId.set(client.id, legalFormBucket(client));
    });
    store.planningItems.filter(pi => Number(pi.year) === Number(this.year)).forEach(pi => {
      if (!pi.deadline) return;
      const deadline = new Date(`${pi.deadline}T00:00:00`);
      if (Number.isNaN(deadline.getTime()) || deadline.getFullYear() !== Number(this.year)) return;
      const form = formByClientId.get(pi.client_id) || UNRECOGNIZED_FORM;
      if (!forms.has(form)) forms.set(form, new Map());
      const months = forms.get(form)!;
      const month = deadline.getMonth();
      if (!months.has(month)) months.set(month, new Set());
      months.get(month)!.add(pi.client_id);
    });
    return [...forms.entries()].sort((a, b) => {
      if (a[0] === UNRECOGNIZED_FORM) return 1;
      if (b[0] === UNRECOGNIZED_FORM) return -1;
      return a[0].localeCompare(b[0], 'nl');
    }).map(([form, months]) => ({
      form,
      months: MONTHS_NL.map((_, month) => [...(months.get(month) || [])].length),
      total: new Set([...months.values()].flatMap(clients => [...clients])).size,
    }));
  }

  private _onLegalFormMonthClick(form: string, month: number) {
    const clientIds = new Set(store.planningClients
      .filter(client => legalFormBucket(client) === form)
      .map(client => client.id));
    const items = store.planningItems.filter(pi => {
      if (Number(pi.year) !== Number(this.year) || !pi.deadline || !clientIds.has(pi.client_id)) return false;
      const deadline = new Date(`${pi.deadline}T00:00:00`);
      return !Number.isNaN(deadline.getTime()) && deadline.getFullYear() === Number(this.year) && deadline.getMonth() === month;
    });
    this.dispatchEvent(new CustomEvent('show-legal-form-month-detail', {
      detail: { form, month, year: this.year, items },
      bubbles: true,
      composed: true,
    }));
  }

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
    this.dispatchEvent(new CustomEvent('show-type-detail', {
      detail: { type, typeCode, total, byStatus, byUser },
      bubbles: true,
      composed: true,
    }));
  }

  render() {
    try {
      const types = this._totals;
      const legalForms = this._monthlyLegalFormTotals;
      const monthGrid = legalForms.length ? html`
        <section class="planning-legal-form-overview">
          <h3>Gepland per rechtsvorm en maand — ${this.year}</h3>
          <p class="planning-overview-note">Aantal unieke klanten met een deadline in de maand. Klik op een aantal voor de onderliggende planningitems.</p>
          <div class="p-grid-wrap">
            <table class="p-grid planning-legal-form-grid">
              <thead><tr><th class="p-grid-client">Rechtsvorm</th>${MONTHS_NL.map(month => html`<th>${month}</th>`)}<th>Totaal klanten</th></tr></thead>
              <tbody>
                ${legalForms.map(row => html`<tr>
                  <td class="p-grid-client">${row.form}</td>
                  ${row.months.map((count, month) => html`<td class="p-grid-cell ${count ? '' : 'p-cell-empty'}">
                    ${count ? html`<button class="planning-month-count" aria-label="Toon ${count} ${row.form}-klanten in ${MONTHS_NL[month]} ${this.year}" @click=${() => this._onLegalFormMonthClick(row.form, month)}>${count}</button>` : html`<span class="planning-month-zero">—</span>`}
                  </td>`)}
                  <td class="p-grid-cell planning-form-total">${row.total}</td>
                </tr>`)}
              </tbody>
            </table>
          </div>
        </section>
      ` : html`<p class="empty-state">Geen planningitems met deadline voor ${this.year}.</p>`;

      if (!types.length) return monthGrid;
      return html`
        ${monthGrid}
        <h3>Planning per onderwerp en status</h3>
        <table class="audit-table">
          <thead><tr><th>Type</th><th>Status</th><th>Aantal</th><th>Totaal</th><th>%</th></tr></thead>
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
