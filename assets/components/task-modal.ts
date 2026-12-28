import { LitElement, html } from 'lit';
import { store, isClientActive } from '../store.ts';
import type { Task } from '../store.ts';
import { apiRequest } from '../api.ts';
import {
  API_BASE,
  STATUSES,
  PRIORITIES,
  dossierTypes,
  defaultMeta,
  configReady,
} from '../config.ts';
import { askConfirm } from '../confirm.ts';
import { validate, required, maxLength } from '../validate.ts';
import { normalizeMeta, encodeTaskNotes } from '../utils.ts';
import { showModal, clearModalGuard } from '../modal.ts';

export class KcTaskModal extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
  };

  declare open: boolean;

  createRenderRoot() {
    return this;
  }

  constructor() {
    super();
    this.open = false;
  }

  connectedCallback() {
    super.connectedCallback();
    configReady.then(() => this.requestUpdate());
    window.addEventListener(
      'planning-clients-updated',
      this._onPlanningClientsUpdated,
    );
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    window.removeEventListener(
      'planning-clients-updated',
      this._onPlanningClientsUpdated,
    );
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
    this.open = true;
  }

  editTask(id: number) {
    const task = store.tasks.find((t) => t.id === id);
    if (task) this.show(task);
  }

  close() {
    this.open = false;
    store.editingId = null;
  }

  _populateSelects(preserveClient?: string) {
    const map = (id: string, items: string[]) => {
      const sel = this.querySelector(id) as HTMLSelectElement | null;
      if (!sel || sel.options.length) return;
      items.forEach((v: string) => {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = v;
        sel.appendChild(o);
      });
    };
    map('#dossier-type', dossierTypes);
    map('#task-priority', PRIORITIES);
    map('#task-status', STATUSES);

    const userSel = this.querySelector(
      '#task-user',
    ) as HTMLSelectElement | null;
    if (userSel && !userSel.options.length) {
      userSel.innerHTML = '<option value="">Niemand</option>';
      store.users.forEach((u) => {
        const o = document.createElement('option');
        o.value = String(u.id);
        o.textContent = u.name;
        userSel.appendChild(o);
      });
    }

    this._populateClientSelect(preserveClient);
  }

  _populateClientSelect(preserveValue?: string) {
    const clientSel = this.querySelector(
      '#dossier-client',
    ) as HTMLSelectElement | null;
    if (!clientSel) return;
    const currentVal = preserveValue !== undefined ? preserveValue : clientSel.value;
    clientSel.innerHTML = '<option value="">Kies klant...</option>';
    for (const client of store.planningClients) {
      // Nieuwe taken alleen aan actieve klanten koppelen; bij bewerken van
      // een bestaande taak blijft de huidige (mogelijk inactieve) klant staan.
      if (!isClientActive(client) && client.name !== currentVal) continue;
      if (
        client.relation_label &&
        /employee|medewerker/i.test(client.relation_label)
      )
        continue;
      const o = document.createElement('option');
      o.value = client.name;
      o.textContent = client.name;
      clientSel.appendChild(o);
    }
    if (currentVal) clientSel.value = currentVal;
  }

  _populateForm(task: Task | null) {
    const meta = task ? normalizeMeta(task.meta) : normalizeMeta(defaultMeta);
    this._populateSelects(meta.client);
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
      const defaultUser =
        store.users.find((u) => u.name === (store.currentUser?.name || '')) ||
        store.users[0];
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
    const existingMeta =
      store.editingId != null
        ? normalizeMeta(
            store.tasks.find((t) => t.id === store.editingId)?.meta || {},
          )
        : defaultMeta;
    const meta = normalizeMeta({
      client: this._val('dossier-client'),
      dossierNumber: this._val('dossier-number'),
      dossierType: this._val('dossier-type'),
      priority: this._val('task-priority'),
      progress: existingMeta.progress,
      note: this._val('task-notes'),
    });

    if (
      !validate(
        window.showNotice,
        () => required(meta.client, 'Klant'),
        () => required(title, 'Taak'),
        () => required(deadline, 'Deadline'),
        () => maxLength(title, 200, 'Taak'),
        () => maxLength(meta.client, 200, 'Klant'),
        () => maxLength(meta.dossierNumber, 50, 'Dossiernummer'),
        () => maxLength(meta.note, 2000, 'Notitie'),
      )
    )
      return;

    const saveBtn = this.querySelector(
      '[data-on="save-task"]',
    ) as HTMLButtonElement | null;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Opslaan...';
    }

    const isEdit = store.editingId != null;
    const data = {
      title,
      status,
      deadline,
      user_id: userId,
      notes: encodeTaskNotes(meta),
    };

    try {
      await apiRequest(
        isEdit ? 'PUT' : 'POST',
        `${API_BASE}/api/tasks.php${isEdit ? `?id=${store.editingId}` : ''}`,
        data,
      );
      clearModalGuard('task-modal');
      this.close();
      const { refreshAll } = await import('../app.ts');
      void refreshAll();
    } catch (e) {
      window.showNotice(`Fout bij opslaan: ${(e as Error).message}`, 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Opslaan';
      }
    }
  }

  async deleteTask(id: number) {
    const ok = await askConfirm(
      'Weet je zeker dat je dit dossier wilt verwijderen?',
      { okText: 'Verwijderen' },
    );
    if (!ok) return;

    try {
      await apiRequest('DELETE', `${API_BASE}/api/tasks.php?id=${id}`);
      clearModalGuard('task-modal');
      this.close();
      const { refreshAll } = await import('../app.ts');
      void refreshAll();
    } catch (e) {
      window.showNotice(
        `Fout bij verwijderen: ${(e as Error).message}`,
        'error',
      );
    }
  }

  _val(id: string, value?: string): string {
    const el = this.querySelector(`#${id}`) as
      HTMLInputElement | HTMLSelectElement | null;
    if (!el) return value ?? '';
    if (value !== undefined) {
      el.value = value;
      return value;
    }
    return el.value;
  }

  render() {
    return html`
      <div class="modal-content">
        <button
          type="button"
          class="modal-close"
          data-on="modal-close"
          data-modal-id="task-modal"
          aria-label="Sluiten"
        >
          &times;
        </button>
        <h2 id="modal-title">Nieuwe taak</h2>
        <form id="task-form">
          <div class="form-grid">
            <div class="form-group">
              <label for="dossier-client">Klant</label>
              <select id="dossier-client"></select>
            </div>
            <div class="form-group">
              <label for="dossier-number">Dossiernummer</label>
              <input
                id="dossier-number"
                type="text"
                placeholder="Bijv. VPB-2025-014"
                maxlength="50"
              />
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
              <input
                id="task-title"
                type="text"
                placeholder="Bijv. Concept VPB maken"
                maxlength="200"
              />
            </div>
            <div class="form-group">
              <label for="task-status">Status</label>
              <select id="task-status"></select>
            </div>
            <div class="form-group">
              <label for="task-deadline"
                >Deadline <span class="date-hint">(dd-mm-jjj)</span></label
              >
              <input id="task-deadline" type="date" />
            </div>
            <div class="form-group">
              <label for="task-user">Verantwoordelijke</label>
              <select id="task-user"></select>
            </div>
            <div class="form-group full">
              <label for="task-notes">Notities</label>
              <textarea
                id="task-notes"
                rows="3"
                placeholder="..."
                maxlength="2000"
              ></textarea>
            </div>
          </div>
          <div class="actions">
            <button type="button" class="cancel" data-on="close-task-modal">
              Annuleren
            </button>
            <button type="button" data-on="save-task">Opslaan</button>
          </div>
        </form>
      </div>
    `;
  }
}

if (!customElements.get('kc-task-modal')) {
  if (!customElements.get('kc-task-modal')) {
    customElements.define('kc-task-modal', KcTaskModal);
  }
}
