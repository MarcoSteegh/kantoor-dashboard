import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { escapeText, formatDateTimeNL } from './utils.ts';
import { apiRequest } from './api.ts';
import { showModal, hideModal, getOpenModalId } from './modal.ts';
import { askConfirm } from './confirm.ts';
import { apiCall } from './render.ts';
import { byId } from './dom.ts';

export async function loadAudit(page: number = 1): Promise<void> {
  const container = byId<HTMLDivElement>('audit-entries');
  if (!container) return;
  container.innerHTML = `<div class="loading-state" style="display:flex;justify-content:center;align-items:center;min-height:120px"><kc-spinner size="lg"></kc-spinner></div>`;

  try {
    const res = await fetch(`${API_BASE}/api/audit.php?page=${page}&limit=50`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Ophalen mislukt');

    store.currentAuditPage = data.page;
    store.currentAuditTotal = data.total;
    const rows = data.data || [];

    if (!rows.length) {
      container.innerHTML = '<p>Geen logboekregels.</p>';
      const infoEl = byId<HTMLSpanElement>('audit-page-info');
      if (infoEl) infoEl.textContent = '0 van 0';
      return;
    }

    const table = document.createElement('table');
    table.className = 'audit-table';
    table.innerHTML = '<thead><tr><th>Datum</th><th>Gebruiker</th><th>Actie</th><th>Type</th><th>ID</th><th>Omschrijving</th><th>IP</th></tr></thead>';
    const tbody = document.createElement('tbody');
    rows.forEach((r: Record<string, unknown>) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeText(formatDateTimeNL(String(r.created_at ?? '')))}</td><td>${escapeText(String(r.user_name ?? '-'))}</td><td>${escapeText(String(r.action))}</td><td>${escapeText(String(r.entity_type))}</td><td>${r.entity_id ?? '-'}</td><td>${escapeText(String(r.summary))}</td><td>${escapeText(r.ip_address === '::1' || r.ip_address === '127.0.0.1' ? 'lokaal' : String(r.ip_address ?? '-'))}</td>`;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    container.replaceChildren(table);

    const totalPages = Math.ceil(data.total / data.limit);
    const infoEl = byId<HTMLSpanElement>('audit-page-info');
    if (infoEl) infoEl.textContent = `Pagina ${data.page} van ${totalPages || 1} (${data.total} totaal)`;
    const prevBtn = byId<HTMLButtonElement>('audit-prev');
    if (prevBtn) prevBtn.disabled = data.page <= 1;
    const nextBtn = byId<HTMLButtonElement>('audit-next');
    if (nextBtn) nextBtn.disabled = data.page >= totalPages;

    if (getOpenModalId() !== 'audit-modal') showModal('audit-modal');
  } catch (e: unknown) {
    container.innerHTML = '<p>Fout bij laden: ' + escapeText(e instanceof Error ? e.message : String(e)) + '</p>';
  }
}

export function openAuditModal(): void {
  store.currentAuditPage = 1;
  const btnClear = byId<HTMLButtonElement>('btn-clear-audit');
  if (btnClear) btnClear.style.display = store.currentUser?.role === 'beheerder' ? 'inline-block' : 'none';
  void loadAudit(1);
}

export async function clearAuditLog(): Promise<void> {
  if (!store.currentUser || store.currentUser.role !== 'beheerder') return;
  const ok = await askConfirm('Weet je zeker dat je het volledige auditlogboek wilt wissen? Dit kan niet ongedaan worden gemaakt.', { okText: 'Wis logboek' });
  if (!ok) return;
  await apiCall(async () => {
    await apiRequest('DELETE', `${API_BASE}/api/audit.php`);
    store.currentAuditPage = 1;
    await loadAudit(1);
  }, 'wissen auditlog', 'Auditlogboek gewist.');
}

export function closeAuditModal(): void { hideModal('audit-modal'); }