import { LitElement, html } from 'lit';
import { getDueMeta, normalizeMeta } from '../utils.ts';
import { Task } from '../store.ts';

export class KcKanbanCard extends LitElement {
  static properties = {
    task: { type: Object },
    now: { type: Object },
  };

  task: Task | null = null;
  now: Date = new Date();

  createRenderRoot() { return this; }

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
            <div class="card-title">${meta.client || this.task.title}</div>
            <div class="card-subtitle">${this.task.title}</div>
          </div>
          <small>${this.task.user || 'Ongekoppeld'}</small>
        </div>
        <div class="pill-row">
          <span class="pill">${meta.dossierType}</span>
          <span class="pill priority-${prio}">${prio}</span>
          ${meta.dossierNumber ? html`<span class="pill">${meta.dossierNumber}</span>` : ''}
        </div>
        <div class="card-meta"><strong>Deadline:</strong> ${due.formattedDeadline || 'geen datum'} ${due.message ? `- ${due.message}` : ''}</div>
        <div class="card-meta"><strong>Notitie:</strong> ${meta.note || 'geen'}</div>
        <div class="card-actions">
          <button class="btn-sm" data-on="edit-task" data-id="${this.task.id}">Bewerken</button>
          <button class="btn-sm" data-on="delete-task" data-id="${this.task.id}">Verwijderen</button>
        </div>
      </div>
    `;
  }

  _onDragStart(e: DragEvent) {
    if (!e.dataTransfer || !this.task) return;
    e.dataTransfer.setData('text/plain', String(this.task.id));
    const root = this.renderRoot;
    const card = this.querySelector('.card') || root?.querySelector('.card');
    if (card) card.classList.add('dragging');
  }

  _onDragEnd() {
    const root = this.renderRoot;
    const card = this.querySelector('.card') || root?.querySelector('.card');
    if (card) card.classList.remove('dragging');
  }
}

if (!customElements.get('kc-kanban-card')) {
  customElements.define('kc-kanban-card', KcKanbanCard);
}
