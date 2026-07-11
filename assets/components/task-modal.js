// @ts-nocheck
import { LitElement, html } from 'lit';
import { store } from '../store.ts';
import { apiRequest } from '../api.ts';
import { API_BASE, STATUSES, PRIORITIES, dossierTypes, defaultMeta, configReady } from '../config.ts';
import { validate, required, maxLength } from '../validate.js';
import { normalizeMeta, encodeTaskNotes } from '../utils.js';
import { showModal } from '../render.js';

export class KcTaskModal extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
  };

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.open = false;
  }

  connectedCallback() {
    super.connectedCallback();
    configReady.then(() => this.requestUpdate());
  }

  updated(changed) {
    if (changed.has('open')) {
      this.style.display = this.open ? 'flex' : 'none';
    }
  }

  _onOverlayClick(e) {
    if (e.target === this) this.close();
  }

  show(task = null) {
    this._populateForm(task);
    this.open = true;
  }

  editTask(id) {
    const task = store.tasks.find(t => t.id === id);
    if (task) this.show(task);
  }

  close() {
    this.open = false;
    store.editingId = null;
  }

  _populateSelects() {
    const map = (id, items) => {
      const sel = this.querySelector(id);
      if (!sel || sel.options.length) return;
      items.forEach(v => { const o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
    };
    map('#dossier-type', dossierTypes);
    map('#task-priority', PRIORITIES);
    map('#task-status', STATUSES);

    const userSel = this.querySelector('#task-user');
    if (userSel && !userSel.options.length) {
      userSel.innerHTML = '<option value="">Niemand</option>';
      store.users.forEach(u => {
        const o = document.createElement('option');
        o.value = String(u.id);
        o.textContent = u.name;
        userSel.appendChild(o);
      });
    }
  }

  _populateForm(task) {
    this._populateSelects();

    const meta = task ? normalizeMeta(task.meta) : normalizeMeta(defaultMeta);
    const titleEl = this.querySelector('#modal-title');

    if (task) {
      store.editingId = task.id;
      titleEl.textContent = 'Dossier bewerken';
      this._val('task-title', task.title);
      this._val('task-status', task.status);
      this._val('task-deadline', task.deadline || '');
      this._val('task-user', String(task.userId || ''));
    } else {
      store.editingId = null;
      titleEl.textContent = 'Nieuw dossier';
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

    const isEdit = store.editingId != null;
    const data = { title, status, deadline, user_id: userId, notes: encodeTaskNotes(meta) };

    try {
      await apiRequest(isEdit ? 'PUT' : 'POST', `${API_BASE}/api/tasks.php${isEdit ? `?id=${store.editingId}` : ''}`, data);
      const { refreshAll } = await import('../app.js');
      await refreshAll();
      this.close();
    } catch (e) {
      window.showNotice(`Fout bij opslaan: ${e.message}`, 'error');
    }
  }

  async deleteTask(id) {
    const ok = await new Promise(resolve => {
      const confirmEl = document.getElementById('confirm-modal');
      if (confirmEl) confirmEl.style.display = 'flex';
      const title = document.getElementById('confirm-title');
      const text = document.getElementById('confirm-text');
      const btn = document.getElementById('confirm-ok-button');
      if (title) title.textContent = 'Bevestigen';
      if (text) text.textContent = 'Weet je zeker dat je dit dossier wilt verwijderen?';
      if (btn) btn.textContent = 'Verwijderen';
      store.pendingConfirmResolve = resolve;
    });
    if (!ok) return;

    try {
      await apiRequest('DELETE', `${API_BASE}/api/tasks.php?id=${id}`);
      const { refreshAll } = await import('../app.js');
      await refreshAll();
      this.close();
    } catch (e) {
      window.showNotice(`Fout bij verwijderen: ${e.message}`, 'error');
    }
  }

  _val(id, value) {
    const el = this.querySelector(`#${id}`);
    if (!el) return value;
    if (value !== undefined) { el.value = value; return; }
    return el.value;
  }

  render() {
    return html`
      <div class="modal-content">
        <h2 id="modal-title">Nieuw dossier</h2>
        <form id="task-form">
          <div class="form-grid">
            <div class="form-group">
              <label>Klant</label>
              <input id="dossier-client" type="text" placeholder="Bijv. Van Dijk BV" maxlength="200">
            </div>
            <div class="form-group">
              <label>Dossiernummer</label>
              <input id="dossier-number" type="text" placeholder="Bijv. VPB-2025-014" maxlength="50">
            </div>
            <div class="form-group">
              <label>Dossiertype</label>
              <select id="dossier-type"></select>
            </div>
            <div class="form-group">
              <label>Prioriteit</label>
              <select id="task-priority"></select>
            </div>
            <div class="form-group full">
              <label>Taak / eerstvolgende actie</label>
              <input id="task-title" type="text" placeholder="Bijv. Concept VPB maken" maxlength="200">
            </div>
            <div class="form-group">
              <label>Status</label>
              <select id="task-status"></select>
            </div>
            <div class="form-group">
              <label>Deadline <span class="date-hint">(yyyy-mm-dd)</span></label>
              <input id="task-deadline" type="date">
            </div>
            <div class="form-group">
              <label>Verantwoordelijke</label>
              <select id="task-user"></select>
            </div>
            <div class="form-group full">
              <label>Notities</label>
              <textarea id="task-notes" rows="3" placeholder="..." maxlength="2000"></textarea>
            </div>
          </div>
          <div class="actions">
            <button type="button" class="cancel" data-on="close-task-modal">Annuleren</button>
            <button type="button" data-on="save-task">Opslaan</button>
          </div>
        </form>
      </div>
    `;
  }
}

customElements.define('kc-task-modal', KcTaskModal);
