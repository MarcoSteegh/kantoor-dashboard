import { LitElement, html } from 'lit';
import { escapeText, getDueMeta, normalizeMeta } from '../utils.ts';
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
                <span><strong>${escapeText(due.formattedDeadline)}</strong> - ${escapeText(meta.client || t.title)}</span>
                <small>${escapeText(due.message)}</small>
              </div>
              <div class="card-meta">${escapeText(t.title)} - ${escapeText(t.user || 'Ongekoppeld')} - ${escapeText(meta.dossierType)} - ${escapeText(meta.priority)}</div>
            </li>
          `;
        })}
      </ul>
    `;
  }
}

customElements.define('kc-calendar-list', KcCalendarList);
