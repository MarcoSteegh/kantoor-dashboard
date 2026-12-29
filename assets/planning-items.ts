/**
 * Planningsitems: formulier, opslaan, bewerken en verwijderen.
 */
import { API_BASE } from './config.ts';
import { apiRequest } from './api.ts';
import { askConfirm } from './confirm.ts';
import { byId } from './dom.ts';
import { getSortedUsers } from './utils.ts';
import { refreshPlanning } from './planning-views.ts';
import { required, validate } from './validate.ts';
import { showModal, hideModal, clearModalGuard } from './modal.ts';
import { showNotice, apiCall } from './render.ts';
import { store, isClientActive } from './store.ts';
import { viewClient } from './planning-clients.ts';
import type { HTMLKcClientDetailElement } from './planning-elements.ts';
import { defaultPlanningDeadline } from './planning-deadlines.ts';

export function openPlanningModal(planningId?: number, presetClientId?: number) {
  const item = planningId
    ? store.planningItems.find((pi) => pi.id === planningId)
    : null;
  const idEl = byId<HTMLInputElement>('planning-modal-id');
  if (idEl) idEl.value = item ? String(item.id) : '';
  const titleEl = byId<HTMLHeadingElement>('planning-modal-title');
  if (titleEl)
    titleEl.textContent = item ? 'Planningitem bewerken' : 'Nieuw planningitem';

  const clientSel = byId<HTMLSelectElement>('planning-client');
  if (clientSel) {
    clientSel.innerHTML = item ? '' : '<option value="">Kies klant</option>';
    store.planningClients.forEach((c) => {
      // Nieuwe items alleen voor actieve klanten; bij bewerken blijft de
      // bestaande klant (ook als die inmiddels is gedeactiveerd) behouden.
      if (!item && !isClientActive(c)) return;
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = c.name;
      if (item && item.client_id === c.id) opt.selected = true;
      clientSel.appendChild(opt);
    });
    if (item) {
      clientSel.value = String(item.client_id);
      clientSel.disabled = true;
    } else {
      clientSel.disabled = false;
      if (presetClientId) clientSel.value = String(presetClientId);
    }
  }

  const typeEl = byId<HTMLSelectElement>('planning-type');
  if (typeEl) typeEl.value = item ? item.type : 'jaarrekening';
  const yearEl = byId<HTMLSelectElement>('planning-year');
  if (yearEl)
    yearEl.value = item ? String(item.year) : String(store.planningYear);
  const dlEl = byId<HTMLInputElement>('planning-deadline');
  const autoEl = byId<HTMLInputElement>('planning-auto-deadline');
  if (autoEl) autoEl.checked = !item;
  const applyAutoDeadline = () => {
    if (!autoEl?.checked || !typeEl || !yearEl || !dlEl) return;
    dlEl.value = defaultPlanningDeadline(typeEl.value, Number(yearEl.value));
  };
  if (dlEl) {
    dlEl.value = item ? item.deadline : '';
    dlEl.onchange = () => {
      const yr = dlEl.value?.slice(0, 4);
      if (yr && yearEl) yearEl.value = yr;
      // Een handmatig ingevoerde datum schakelt de standaarddeadline uit.
      if (autoEl) autoEl.checked = false;
    };
  }
  if (typeEl) typeEl.onchange = applyAutoDeadline;
  if (yearEl) yearEl.onchange = applyAutoDeadline;
  if (autoEl) autoEl.onchange = () => { if (autoEl.checked) applyAutoDeadline(); };
  applyAutoDeadline();
  const statEl = byId<HTMLSelectElement>('planning-status');
  if (statEl) statEl.value = item ? item.status : 'open';
  const notesEl = byId<HTMLTextAreaElement>('planning-notes');
  if (notesEl) notesEl.value = item?.notes || '';

  const userSel = byId<HTMLSelectElement>('planning-user');
  if (userSel) {
    userSel.innerHTML = '<option value="">Niet toegewezen</option>';
    getSortedUsers().forEach((u) => {
      const opt = document.createElement('option');
      opt.value = String(u.id);
      opt.textContent = u.name;
      if (item && item.user_id === u.id) opt.selected = true;
      userSel.appendChild(opt);
    });
  }

  showModal('planning-modal');
}

export async function savePlanningItem() {
  const id = byId<HTMLInputElement>('planning-modal-id')?.value || '';
  const clientId =
    Number(byId<HTMLSelectElement>('planning-client')?.value) || 0;
  const type = byId<HTMLSelectElement>('planning-type')?.value || '';
  const year =
    Number(byId<HTMLSelectElement>('planning-year')?.value) ||
    store.planningYear;
  const deadline = byId<HTMLInputElement>('planning-deadline')?.value || '';
  const status = byId<HTMLSelectElement>('planning-status')?.value || 'open';
  const userId =
    Number(byId<HTMLSelectElement>('planning-user')?.value) || null;
  const notes = byId<HTMLTextAreaElement>('planning-notes')?.value.trim() || '';

  if (
    !validate(
      showNotice,
      () => required(String(clientId || 0), 'Klant'),
      () => required(deadline, 'Deadline'),
    )
  )
    return;

  await apiCall(
    async () => {
      const body = {
        client_id: clientId,
        type,
        year,
        deadline,
        status,
        user_id: userId,
        notes,
      };
      if (id) {
        await apiRequest('PUT', `${API_BASE}/api/planning.php?id=${id}`, body);
      } else {
        await apiRequest('POST', `${API_BASE}/api/planning.php`, body);
      }
      await refreshPlanning();
      const detailModal = byId<HTMLDivElement>('client-detail-modal');
      if (detailModal && detailModal.style.display === 'flex') {
        const pid = Number(byId<HTMLSelectElement>('planning-client')?.value);
        const showAllYears = Boolean(
          byId<HTMLKcClientDetailElement>('client-detail-content')?.showAllYears,
        );
        if (pid) viewClient(pid, true, showAllYears);
      }
      clearModalGuard('planning-modal');
      hideModal('planning-modal');
    },
    'opslaan',
    'Planningitem opgeslagen.',
  );
}

export function editPlanningItem(id: number) {
  openPlanningModal(id);
}

export async function deletePlanningItem(id: number) {
  const ok = await askConfirm(
    'Weet je zeker dat je dit planningitem wilt verwijderen?',
    { okText: 'Verwijderen' },
  );
  if (!ok) return;
  await apiCall(
    async () => {
      await apiRequest('DELETE', `${API_BASE}/api/planning.php?id=${id}`);
      await refreshPlanning();
      const detailModal = byId<HTMLDivElement>('client-detail-modal');
      if (detailModal && detailModal.style.display === 'flex') {
        const btn = detailModal.querySelector<HTMLButtonElement>(
          '[data-on="add-planning"]',
        );
        const showAllYears = Boolean(
          byId<HTMLKcClientDetailElement>('client-detail-content')?.showAllYears,
        );
        if (btn) viewClient(Number(btn.dataset.client), true, showAllYears);
      }
    },
    'verwijderen',
    'Planningitem verwijderd.',
  );
}
