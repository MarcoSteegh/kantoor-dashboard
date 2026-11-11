import { LitElement, html } from 'lit';
import { STATUSES } from '../config.ts';
import { store } from '../store.ts';
import type { Task } from '../store.ts';
import { apiRequest } from '../api.ts';
import { API_BASE } from '../config.ts';
import { getDueMeta, normalizeMeta, parseDateOnly } from '../utils.ts';
import { showNotice } from '../render.ts';
import { isKbMoveKey, moveKbFocus } from '../kb-nav.ts';

export class KcKanbanBoard extends LitElement {
  static properties = {
    tasks: { type: Array },
  };

  declare tasks: Task[];
  _now: Date;
  _tick!: ReturnType<typeof setInterval>;

  // Toetsenbordnavigatie: welke kaart had focus en bevindt de focus zich in het bord?
  _kbFocusTaskId: number | null = null;
  _kbFocusWithin = false;
  _kbExpectFocus = false;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.tasks = [];
    this._now = new Date();
  }

  connectedCallback() {
    super.connectedCallback();
    this._tick = setInterval(() => { this._now = new Date(); this.requestUpdate(); }, 60000);
    this.addEventListener('keydown', this._onKbKeydown);
    this.addEventListener('focusin', this._onKbFocusin);
    this.addEventListener('focusout', this._onKbFocusout);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this._tick);
    this.removeEventListener('keydown', this._onKbKeydown);
    this.removeEventListener('focusin', this._onKbFocusin);
    this.removeEventListener('focusout', this._onKbFocusout);
  }

  updated() {
    if (this._kbFocusTaskId === null) return;
    if (!this._kbFocusWithin && !this._kbExpectFocus) return;
    const card = this.querySelector<HTMLElement>(`.card[data-task-id="${this._kbFocusTaskId}"]`);
    if (card && document.activeElement !== card) {
      card.focus();
      this._kbExpectFocus = false;
    }
  }

  _onKbFocusin = (e: FocusEvent) => {
    const card = (e.target as HTMLElement).closest?.('.card') as HTMLElement | null;
    if (!card) return;
    this._kbFocusWithin = true;
    const id = Number(card.dataset.taskId);
    if (Number.isFinite(id)) this._kbFocusTaskId = id;
  };

  _onKbFocusout = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    this._kbFocusWithin = !!next && this.contains(next);
  };

  _kbFocusCard(card: HTMLElement): void {
    this._kbFocusWithin = true;
    const id = Number(card.dataset.taskId);
    if (Number.isFinite(id)) this._kbFocusTaskId = id;
    card.focus();
  }

  _kbMoveStatus(card: HTMLElement, dir: number): void {
    const id = Number(card.dataset.taskId);
    if (!Number.isFinite(id)) return;
    const status = card.closest('.column')?.getAttribute('data-status') ?? '';
    const idx = STATUSES.indexOf(status);
    const nextStatus = STATUSES[idx + dir];
    if (!nextStatus || nextStatus === status) return;
    this._kbExpectFocus = true;
    void this._changeStatus(id, nextStatus);
  }

  _onKbKeydown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const card = target?.closest?.('.card') as HTMLElement | null;
    if (!card || !this.contains(card)) return;

    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      this._kbMoveStatus(card, e.key === 'ArrowRight' ? 1 : -1);
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const id = Number(card.dataset.taskId);
      if (Number.isFinite(id)) void import('../modal.ts').then(m => m.editTask(id));
      return;
    }

    if (e.key === 'Delete') {
      e.preventDefault();
      card.querySelector<HTMLElement>('[data-on="delete-task"]')?.click();
      return;
    }

    if (!isKbMoveKey(e.key)) return;
    e.preventDefault();
    const cols = Array.from(this.querySelectorAll('.column'));
    const colIdx = cols.indexOf(card.closest('.column') as HTMLElement);
    if (colIdx === -1) return;
    const siblings = Array.from(card.parentElement?.querySelectorAll('.card') ?? []);
    const row = siblings.indexOf(card);
    const rows = cols.map(c => c.querySelectorAll('.card').length);
    const next = moveKbFocus(colIdx, row, cols.length, rows, e.key);
    const nextCard = cols[next.col]?.querySelectorAll('.card')[next.row] as HTMLElement | undefined;
    if (nextCard) this._kbFocusCard(nextCard);
  };

  _onDragStart(e: DragEvent, taskId: number) {
    (e.dataTransfer as DataTransfer).setData('text/plain', String(taskId));
    const card = e.currentTarget as HTMLElement;
    if (card) card.classList.add('dragging');
  }

  _onDragEnd(e: DragEvent) {
    const card = e.currentTarget as HTMLElement;
    if (card) card.classList.remove('dragging');
  }

  async _onDrop(e: DragEvent, colStatus: string) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).classList.remove('drag-over');
    const taskId = Number((e.dataTransfer as DataTransfer).getData('text/plain'));
    await this._changeStatus(taskId, colStatus);
  }

  async _onStatusChange(e: Event, task: Task) {
    const select = e.currentTarget as HTMLSelectElement;
    const newStatus = select.value;
    if (newStatus === task.status) return;
    select.disabled = true;
    await this._changeStatus(task.id, newStatus);
    select.disabled = false;
  }

  async _changeStatus(taskId: number, newStatus: string) {
    const task = store.tasks.find(t => t.id === taskId);
    if (!task || task.status === newStatus) return;
    const oldStatus = task.status;
    task.status = newStatus;
    const { refreshViews } = await import('../app.ts');
    refreshViews();
    try {
      const data = { title: task.title, status: newStatus, deadline: task.deadline, user_id: task.userId, notes: task.notes };
      await apiRequest('PUT', `${API_BASE}/api/tasks.php?id=${taskId}`, data);
    } catch (e) {
      task.status = oldStatus;
      refreshViews();
      showNotice('Fout bij status wijzigen: ' + (e as Error).message, 'error');
    }
  }

  _cardHTML(t: Task) {
    const due = getDueMeta(t, this._now);
    const meta = normalizeMeta(t.meta);
    return html`
      <div class="card ${due.stateClass || ''} priority-${meta.priority}" draggable="true"
        tabindex="0"
        data-task-id="${t.id}"
        aria-label="Taak ${t.id}: ${meta.client || t.title}, ${t.status}, deadline ${due.formattedDeadline || 'geen datum'}"
        @dragstart=${(e: DragEvent) => this._onDragStart(e, t.id)}
        @dragend=${this._onDragEnd}>
        <div class="card-header">
          <div>
            <div class="card-title">${meta.client || t.title}</div>
            <div class="card-subtitle">${t.title}</div>
          </div>
          <small>${t.user || 'Ongekoppeld'}</small>
        </div>
        <div class="pill-row">
          <span class="pill">${meta.dossierType}</span>
          <span class="pill priority-${meta.priority}">${meta.priority}</span>
          ${meta.dossierNumber ? html`<span class="pill">${meta.dossierNumber}</span>` : ''}
        </div>
        <div class="card-meta"><strong>Deadline:</strong> ${due.formattedDeadline || 'geen datum'} ${due.message ? html`- ${due.message}` : ''}</div>
        <div class="card-meta"><strong>Notitie:</strong> ${meta.note || 'geen'}</div>
        <div class="card-actions">
          <select class="card-status-select" data-task-id="${t.id}" aria-label="Status van ${meta.client || t.title}" @change=${(e: Event) => this._onStatusChange(e, t)}>
            ${STATUSES.map(s => html`<option value="${s}" ?selected=${s === t.status}>${s}</option>`)}
          </select>
          <button class="btn-sm" data-on="edit-task" data-id="${t.id}">Bewerken</button>
          <button class="btn-sm" data-on="delete-task" data-id="${t.id}">Verwijderen</button>
        </div>
      </div>
    `;
  }

  render() {
    try {
      const activeTasks = this.tasks.filter(task => !task.rejectedAt);
      if (!activeTasks.length) {
      const msg = store.tasks.some(task => !task.rejectedAt)
        ? 'Geen dossiers gevonden. Pas de filters aan.'
        : 'Nog geen taken. Klik op "+ Nieuwe taak" om te beginnen.';
      return html`<p class="empty-state">${msg}</p>`;
    }

    const tasksByStatus: Record<string, Task[]> = {};
    STATUSES.forEach(s => { tasksByStatus[s] = []; });
    activeTasks.forEach((t: Task) => {
      if (!tasksByStatus[t.status]) tasksByStatus[t.status] = [];
      tasksByStatus[t.status].push(t);
    });

    return html`
      ${STATUSES.map(status => {
        const colTasks = (tasksByStatus[status] || []).slice().sort(
          (a: Task, b: Task) => (parseDateOnly(a.deadline)?.getTime() ?? 0) - (parseDateOnly(b.deadline)?.getTime() ?? 0)
        );
        return html`
          <div class="column" data-status="${status}"
            @dragover=${(e: DragEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).classList.add('drag-over'); }}
            @dragleave=${(e: DragEvent) => (e.currentTarget as HTMLElement).classList.remove('drag-over')}
            @drop=${(e: DragEvent) => this._onDrop(e, status)}>
            <h3>${status} (${colTasks.length})</h3>
            ${colTasks.map((t: Task) => this._cardHTML(t))}
          </div>
        `;
      })}
    `;
    } catch (e) {
      console.error('[KcKanbanBoard] Render fout:', e);
      return html`<p style="color:var(--error);padding:16px">Fout bij laden kanban-bord.</p>`;
    }
  }
}

if (!customElements.get('kc-kanban-board')) {
  customElements.define('kc-kanban-board', KcKanbanBoard);
}
