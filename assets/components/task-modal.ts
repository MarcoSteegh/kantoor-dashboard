import { LitElement, html } from 'lit';
import { store } from '../store.ts';
import type { Task } from '../store.ts';
import { apiRequest } from '../api.ts';
import { API_BASE, STATUSES, PRIORITIES, dossierTypes, defaultMeta, configReady } from '../config.ts';
import { askConfirm } from '../confirm.ts';
import { validate, required, maxLength } from '../validate.ts';
import { normalizeMeta, encodeTaskNotes, escapeText, formatDateTimeNL } from '../utils.ts';
import { showModal, clearModalGuard } from '../modal.ts';

interface TaskComment {
  id: number;
  task_id: number;
  user_id: number;
  user_name: string;
  text: string;
  created_at: string;
}

export class KcTaskModal extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
    _comments: { type: Array },
    _commentsLoading: { type: Boolean },
  };

  declare open: boolean;
  declare _comments: TaskComment[];
  declare _commentsLoading: boolean;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.open = false;
    this._comments = [];
    this._commentsLoading = false;
  }

  connectedCallback() {
    super.connectedCallback();
    configReady.then(() => this.requestUpdate());
    window.addEventListener('planning-clients-updated', this._onPlanningClientsUpdated);
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    window.removeEventListener('planning-clients-updated', this._onPlanningClientsUpdated);
  }

  _onPlanningClientsUpdated = () => {
    if (!this.open) return;
    this._populateClientSelect();
  };

  updated(changed: Map<string, unknown>) {
    if (changed.has('open')) {
      this.style.display = this.open ? 'flex' : 'none';
    }
  }

  _onOverlayClick(e: Event) {
    if (e.target === this) this.close();
  }

  show(task: Task | null = null) {
    this._populateForm(task);
    this._comments = [];
    if (task) {
      this._loadComments(task.id);
    }
    this.open = true;
  }

  editTask(id: number) {
    const task = store.tasks.find(t => t.id === id);
    if (task) this.show(task);
  }

  close() {
    this.open = false;
    store.editingId = null;
  }

  _populateSelects() {
    const map = (id: string, items: string[]) => {
      const sel = this.querySelector(id) as HTMLSelectElement | null;
      if (!sel || sel.options.length) return;
      items.forEach((v: string) => { const o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
    };
    map('#dossier-type', dossierTypes);
    map('#task-priority', PRIORITIES);
    map('#task-status', STATUSES);

    const userSel = this.querySelector('#task-user') as HTMLSelectElement | null;
    if (userSel && !userSel.options.length) {
      userSel.innerHTML = '<option value="">Niemand</option>';
      store.users.forEach(u => {
        const o = document.createElement('option');
        o.value = String(u.id);
        o.textContent = u.name;
        userSel.appendChild(o);
      });
    }

    this._populateClientSelect();
  }

  _populateClientSelect() {
    const clientSel = this.querySelector('#dossier-client') as HTMLSelectElement | null;
    if (!clientSel) return;
    const currentVal = clientSel.value;
    clientSel.innerHTML = '<option value="">Kies klant...</option>';
    for (const client of store.planningClients) {
      if (client.relation_label && /employee|medewerker/i.test(client.relation_label)) continue;
      const o = document.createElement('option');
      o.value = client.name;
      o.textContent = client.name;
      clientSel.appendChild(o);
    }
    if (currentVal) clientSel.value = currentVal;
  }

  _populateForm(task: Task | null) {
    this._populateSelects();

    const meta = task ? normalizeMeta(task.meta) : normalizeMeta(defaultMeta);
    const titleEl = this.querySelector('#modal-title');

    if (task) {
      store.editingId = task.id;
      if (titleEl) titleEl.textContent = 'Dossier bewerken';
      this._val('task-title', task.title);
      this._val('task-status', task.status);
      this._val('task-deadline', task.deadline || '');
      this._val('task-user', String(task.userId || ''));
    } else {
      store.editingId = null;
      if (titleEl) titleEl.textContent = 'Nieuwe taak';
      this._val('task-title', '');
      this._val('task-status', 'In voorbereiding');
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      this._val('task-deadline', tomorrow.toISOString().split('T')[0]);
      const defaultUser = store.users.find(u => u.name === (store.currentUser?.name || '')) || store.users[0];
      this._val('task-user', defaultUser ? String(defaultUser.id) : '');
    }

    this._val('dossier-client', meta.client);
    this._val('dossier-number', meta.dossierNumber);
    this._val('dossier-type', meta.dossierType);
    this._val('task-priority', meta.priority);
    this._val('task-notes', meta.note);

    showModal('task-modal');
  }

  async save() {
    const title = this._val('task-title').trim();
    const status = this._val('task-status');
    const deadline = this._val('task-deadline');
    const userId = Number(this._val('task-user'));
    const existingMeta = store.editingId != null
      ? normalizeMeta(store.tasks.find(t => t.id === store.editingId)?.meta || {})
      : defaultMeta;
    const meta = normalizeMeta({
      client: this._val('dossier-client'),
      dossierNumber: this._val('dossier-number'),
      dossierType: this._val('dossier-type'),
      priority: this._val('task-priority'),
      progress: existingMeta.progress,
      note: this._val('task-notes'),
    });

    if (!validate(window.showNotice,
      () => required(meta.client, 'Klant'),
      () => required(title, 'Taak'),
      () => required(deadline, 'Deadline'),
      () => maxLength(title, 200, 'Taak'),
      () => maxLength(meta.client, 200, 'Klant'),
      () => maxLength(meta.dossierNumber, 50, 'Dossiernummer'),
      () => maxLength(meta.note, 2000, 'Notitie'),
    )) return;

    const saveBtn = this.querySelector('[data-on="save-task"]') as HTMLButtonElement | null;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Opslaan...'; }

    const isEdit = store.editingId != null;
    const data = { title, status, deadline, user_id: userId, notes: encodeTaskNotes(meta) };

    try {
      await apiRequest(isEdit ? 'PUT' : 'POST', `${API_BASE}/api/tasks.php${isEdit ? `?id=${store.editingId}` : ''}`, data);
      clearModalGuard('task-modal');
      this.close();
      const { refreshAll } = await import('../app.ts');
      void refreshAll();
    } catch (e) {
      window.showNotice(`Fout bij opslaan: ${(e as Error).message}`, 'error');
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Opslaan'; }
    }
  }

  async deleteTask(id: number) {
    const ok = await askConfirm('Weet je zeker dat je dit dossier wilt verwijderen?', { okText: 'Verwijderen' });
    if (!ok) return;

    try {
      await apiRequest('DELETE', `${API_BASE}/api/tasks.php?id=${id}`);
      clearModalGuard('task-modal');
      this.close();
      const { refreshAll } = await import('../app.ts');
      void refreshAll();
    } catch (e) {
      window.showNotice(`Fout bij verwijderen: ${(e as Error).message}`, 'error');
    }
  }

  async _loadComments(taskId: number) {
    this._commentsLoading = true;
    try {
      const res = await apiRequest<{ data: TaskComment[] }>('GET', `${API_BASE}/api/task-comments.php?task_id=${taskId}`);
      this._comments = res.data?.data || [];
    } catch {
      this._comments = [];
    } finally {
      this._commentsLoading = false;
    }
  }

  async _saveAsTemplate() {
    const title = this._val('task-title').trim();
    if (!title) return;

    const name = prompt('Naam voor het sjabloon:', title);
    if (!name) return;

    try {
      await apiRequest('POST', `${API_BASE}/api/task-templates.php`, {
        name,
        title,
        status: this._val('task-status'),
        dossier_type: this._val('dossier-type') || null,
        priority: this._val('task-priority') || null,
        user_id: Number(this._val('task-user')) || null,
        notes: this._val('task-notes') || null,
        deadline_month: null,
        deadline_day: null,
      });
      window.showNotice('Sjabloon opgeslagen.', 'success');
    } catch (e) {
      window.showNotice(`Fout bij opslaan sjabloon: ${(e as Error).message}`, 'error');
    }
  }

  async _addComment() {
    const input = this.querySelector('#comment-input') as HTMLTextAreaElement | null;
    if (!input) return;
    const text = input.value.trim();
    if (!text || !store.editingId) return;

    const btn = this.querySelector('#comment-add-btn') as HTMLButtonElement | null;
    if (btn) { btn.disabled = true; }

    try {
      const result = await apiRequest<{ id: number; user_name: string; created_at: string }>('POST', `${API_BASE}/api/task-comments.php`, {
        task_id: store.editingId,
        text,
      });
      if (result.ok && result.data) {
        this._comments = [...this._comments, {
          id: result.data.id,
          task_id: store.editingId!,
          user_id: store.currentUser!.id,
          user_name: result.data.user_name || store.currentUser!.name,
          text,
          created_at: result.data.created_at,
        }];
        input.value = '';
      }
    } catch (e) {
      window.showNotice(`Fout bij opslaan opmerking: ${(e as Error).message}`, 'error');
    } finally {
      if (btn) { btn.disabled = false; }
    }
  }

  async _deleteComment(commentId: number) {
    const ok = await askConfirm('Weet je zeker dat je deze opmerking wilt verwijderen?', { okText: 'Verwijderen' });
    if (!ok) return;

    try {
      await apiRequest('DELETE', `${API_BASE}/api/task-comments.php?id=${commentId}`);
      this._comments = this._comments.filter(c => c.id !== commentId);
    } catch (e) {
      window.showNotice(`Fout bij verwijderen: ${(e as Error).message}`, 'error');
    }
  }

  _val(id: string, value?: string): string {
    const el = this.querySelector(`#${id}`) as HTMLInputElement | HTMLSelectElement | null;
    if (!el) return value ?? '';
    if (value !== undefined) { el.value = value; return value; }
    return el.value;
  }

  render() {
    const isEdit = store.editingId != null;
    return html`
      <div class="modal-content">
        <button type="button" class="modal-close" data-on="modal-close" data-modal-id="task-modal" aria-label="Sluiten">&times;</button>
        <h2 id="modal-title">Nieuwe taak</h2>
        <form id="task-form">
          <div class="form-grid">
            <div class="form-group">
              <label for="dossier-client">Klant</label>
              <select id="dossier-client"></select>
            </div>
            <div class="form-group">
              <label for="dossier-number">Dossiernummer</label>
              <input id="dossier-number" type="text" placeholder="Bijv. VPB-2025-014" maxlength="50">
            </div>
            <div class="form-group">
              <label for="dossier-type">Dossiertype</label>
              <select id="dossier-type"></select>
            </div>
            <div class="form-group">
              <label for="task-priority">Prioriteit</label>
              <select id="task-priority"></select>
            </div>
            <div class="form-group full">
              <label for="task-title">Taak / eerstvolgende actie</label>
              <input id="task-title" type="text" placeholder="Bijv. Concept VPB maken" maxlength="200">
            </div>
            <div class="form-group">
              <label for="task-status">Status</label>
              <select id="task-status"></select>
            </div>
            <div class="form-group">
              <label for="task-deadline">Deadline <span class="date-hint">(dd-mm-jjj)</span></label>
              <input id="task-deadline" type="date">
            </div>
            <div class="form-group">
              <label for="task-user">Verantwoordelijke</label>
              <select id="task-user"></select>
            </div>
            <div class="form-group full">
              <label for="task-notes">Notities</label>
              <textarea id="task-notes" rows="3" placeholder="..." maxlength="2000"></textarea>
            </div>
          </div>
          <div class="actions">
            <button type="button" class="cancel" data-on="close-task-modal">Annuleren</button>
            ${isEdit ? html`<button type="button" class="btn-sm" style="margin-right:auto" @click=${() => this._saveAsTemplate()}>Sjabloon</button>` : ''}
            <button type="button" data-on="save-task">Opslaan</button>
          </div>
        </form>
        ${isEdit ? html`
          <div class="comments-section" style="margin-top:var(--space-lg);border-top:1px solid var(--border);padding-top:var(--space-md)">
            <h3 style="font-size:0.95rem;margin-bottom:var(--space-sm)">Opmerkingen</h3>
            ${this._commentsLoading ? html`<p style="color:var(--text-muted)">Laden...</p>` : ''}
            ${!this._commentsLoading && this._comments.length === 0 ? html`<p style="color:var(--text-muted);font-size:0.85rem">Geen opmerkingen.</p>` : ''}
            ${this._comments.map(c => html`
              <div class="comment-item" style="display:flex;justify-content:space-between;align-items:flex-start;padding:var(--space-xs) 0;border-bottom:1px solid var(--border-light)">
                <div style="flex:1">
                  <strong style="font-size:0.85rem">${escapeText(c.user_name)}</strong>
                  <span style="font-size:0.75rem;color:var(--text-muted);margin-left:var(--space-xs)">${formatDateTimeNL(c.created_at)}</span>
                  <p style="margin:2px 0 0;font-size:0.85rem;white-space:pre-wrap">${escapeText(c.text)}</p>
                </div>
                ${(c.user_id === store.currentUser?.id || store.currentUser?.role === 'beheerder') ? html`
                  <button type="button" class="btn-sm danger-button" style="margin-left:var(--space-xs);padding:2px 6px;font-size:0.75rem" @click=${() => this._deleteComment(c.id)}>Verwijder</button>
                ` : ''}
              </div>
            `).join('')}
            <div style="display:flex;gap:var(--space-xs);margin-top:var(--space-sm)">
              <textarea id="comment-input" rows="2" placeholder="Opmerking toevoegen..." style="flex:1;font-size:0.85rem;resize:vertical" maxlength="2000"></textarea>
              <button type="button" id="comment-add-btn" class="btn-sm" style="align-self:flex-end" @click=${() => this._addComment()}>Voeg toe</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }
}

if (!customElements.get('kc-task-modal')) {
  if (!customElements.get('kc-task-modal')) {
  customElements.define('kc-task-modal', KcTaskModal);
}
}
