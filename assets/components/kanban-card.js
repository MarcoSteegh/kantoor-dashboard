
/** @type {import('lit').LitElement} */
import { LitElement, html } from 'lit';
import { escapeText, getDueMeta, normalizeMeta } from '../utils.js';

export class KcKanbanCard extends LitElement {
  static properties = {
    task: { type: Object },
    now: { type: Object },
  };

  createRenderRoot() { return this; }

  constructor() {
    super();
    /** @type {import('../store.ts').Task|null} */
    this.task = null;
    this.now = new Date();
  }

  render() {
    if (!this.task) return '';
    const due = getDueMeta(this.task, this.now);
    const meta = normalizeMeta(this.task.meta);
    const stateClass = due.stateClass || '';
    const prio = meta.priority;

    return html`
      <div class="card ${stateClass} priority-${prio}" draggable="true"
        @dragstart=${this._onDragStart} @dragend=${this._onDragEnd}>
        <div class="card-header">
          <div>
            <div class="card-title">${escapeText(meta.client || this.task.title)}</div>
            <div class="card-subtitle">${escapeText(this.task.title)}</div>
          </div>
          <small>${escapeText(this.task.user || 'Ongekoppeld')}</small>
        </div>
        <div class="pill-row">
          <span class="pill">${escapeText(meta.dossierType)}</span>
          <span class="pill priority-${prio}">${escapeText(prio)}</span>
          ${meta.dossierNumber ? html`<span class="pill">${escapeText(meta.dossierNumber)}</span>` : ''}
        </div>
        <div class="card-meta"><strong>Deadline:</strong> ${escapeText(due.formattedDeadline || 'geen datum')} ${due.message ? `- ${escapeText(due.message)}` : ''}</div>
        <div class="card-meta"><strong>Notitie:</strong> ${escapeText(meta.note || 'geen')}</div>
        <div class="card-actions">
          <button class="btn-sm" data-on="edit-task" data-id="${this.task.id}">Bewerken</button>
          <button class="btn-sm" data-on="delete-task" data-id="${this.task.id}">Verwijderen</button>
        </div>
      </div>
    `;
  }

  /**
   * @param {DragEvent} e
   */
  _onDragStart(e) {
    if (!e.dataTransfer || !this.task) return;
    e.dataTransfer.setData('text/plain', String(this.task.id));
    const root = /** @type {Element|null} */(this.renderRoot);
    const card = this.querySelector('.card') || root?.querySelector('.card');
    if (card) card.classList.add('dragging');
  }

  _onDragEnd() {
    const root = /** @type {Element|null} */(this.renderRoot);
    const card = this.querySelector('.card') || root?.querySelector('.card');
    if (card) card.classList.remove('dragging');
  }
}

customElements.define('kc-kanban-card', KcKanbanCard);
