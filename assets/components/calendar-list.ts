import { LitElement, html } from 'lit';
import { getDueMeta, normalizeMeta } from '../utils.ts';
import type { Task } from '../store.ts';

export class KcCalendarList extends LitElement {
  static properties = {
    tasks: { type: Array },
  };

  declare tasks: Task[];

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.tasks = [];
  }

  render() {
    try {
      if (!this.tasks.length) {
        return html`<p>Geen termijnen gevonden.</p>`;
      }

      const now = new Date();
      return html`
        <ul style="list-style:none;padding:0">
          ${this.tasks.map((t: Task) => {
            const due = getDueMeta(t, now);
            const meta = normalizeMeta(t.meta);
            return html`
              <li class="card ${due.stateClass || ''}">
                <div class="card-header">
                  <span><strong>${due.formattedDeadline}</strong> - ${meta.client || t.title}</span>
                  <small>${due.message}</small>
                </div>
                <div class="card-meta">${t.title} - ${t.user || 'Ongekoppeld'} - ${meta.dossierType} - ${meta.priority}</div>
              </li>
            `;
          })}
        </ul>
      `;
    } catch (e) {
      console.error('[KcCalendarList] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden termijnen.</p>`;
    }
  }
}

if (!customElements.get('kc-calendar-list')) {
  customElements.define('kc-calendar-list', KcCalendarList);
}
