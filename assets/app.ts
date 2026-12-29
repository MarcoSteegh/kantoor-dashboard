import { configReady, API_BASE, PLANNING_STATUS_CFG } from './config.ts';
import { store, setPlanningClients, User } from './store.ts';
import type { RawTask, Client, PlanningItem } from './store.ts';
import { escapeText, formatDateNL } from './utils.ts';
import { hydrateTask } from './hydrate.ts';
import { fillUserSelects, fillDossierTypeSelects, fillStatusSelects, fillPrioritySelects, rebuildReassignSelect } from './selects.ts';
import { showModal, openModal, closeModal, editTask, saveTask, deleteTask as deleteTaskFunc, openUsersModal, closeUsersModal, openAboutModal, closeAboutModal, trapFocus } from './modal.ts';
import { openAuditModal, closeAuditModal, clearAuditLog } from './audit.ts';
import { showHealthButton, openHealthModal, closeHealthModal, loadHealth } from './health.ts';
import { resolveConfirm } from './confirm.ts';
import { addUserFromModule, removeUserFromModule, populateEditUserFields } from './users-admin.ts';
import './components/ui/index.ts';
import { showNotice } from './render.ts';
import { buildPlanningTabs, planningCard, initPlanning } from './planning.ts';
import { login, checkAuth, setOnLogin, submitMfa, isMfaStepVisible } from './auth.ts';
import { resetSSE } from './sse.ts';
import { checkDeadlines } from './notifications.ts';
import { parseHash, shouldApplyHash } from './routing.ts';
import { trackUsage } from './usage.ts';
import { initKeyboardHelp, openKeyboardHelp } from './shortcuts.ts';
import { registerGlobalShortcuts } from './kb-nav.ts';
import { applyCredentialsFilters, handleDocumentUpload, copyToClipboard, togglePassword } from './credentials.ts';
import { applyTemplatesFilters, updateUploadTypeHint } from './templates.ts';
import { applyAIPromptsFilters, handleImportPromptsFile } from './ai.ts';
import { switchMode, switchTab, restoreFromHash, refreshViews } from './navigation.ts';
import { closeModalById, registerDashboardActions } from './actions.ts';
import { initCommandPalette, setPaletteCommands, openCommandPalette } from './command-palette.ts';
import { initDelegator } from './delegator.ts';
import './components/task-modal.ts';
import './components/kanban-board.ts';
import './components/calendar-list.ts';
import './components/summary-panel.ts';

export { refreshViews };

declare global {
  interface Window {
    openModal: typeof openModal;
    closeModal: typeof closeModal;
    editTask: typeof editTask;
    deleteTask: typeof deleteTaskFunc;
    saveTask: typeof saveTask;
    switchTab: (tabName: string, el: HTMLElement | null) => void;
    openUsersModal: typeof openUsersModal;
    closeUsersModal: typeof closeUsersModal;
    openAboutModal: typeof openAboutModal;
    closeAboutModal: typeof closeAboutModal;
    openAuditModal: typeof openAuditModal;
    closeAuditModal: typeof closeAuditModal;
    clearAuditLog: typeof clearAuditLog;
    openHealthModal: typeof openHealthModal;
    closeHealthModal: typeof closeHealthModal;
    loadHealth: typeof loadHealth;
    addUserFromModule: typeof addUserFromModule;
    removeUserFromModule: typeof removeUserFromModule;
    showNotice: typeof showNotice;
    resolveConfirm: typeof resolveConfirm;
    exportPlanningOverview: (format: 'csv' | 'pdf') => void;
  }
}

let refreshSeq = 0;

export async function refreshAll(): Promise<void> {
  // Race-guard: bij overlappende aanroepen (SSE + login) wint de laatste.
  const mySeq = ++refreshSeq;
  const isStale = () => mySeq !== refreshSeq;

  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), 15000);

  const safeFetch = <T,>(url: string): Promise<T> =>
    fetch(url, { signal: ac.signal }).then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<T>;
    });

  const usersP = safeFetch<{ data: User[] }>(`${API_BASE}/api/users.php`);
  const tasksP = safeFetch<{ data: RawTask[] }>(`${API_BASE}/api/tasks.php`);
  const clientsP = safeFetch<{ data: Client[] }>(`${API_BASE}/api/clients.php`);
  const planningP = safeFetch<{ data: PlanningItem[] }>(`${API_BASE}/api/planning.php?action=list&year=${store.planningYear}`);

  const [uResult, tResult] = await Promise.allSettled([usersP, tasksP]);
  if (isStale()) {
    // clientsP/planningP lopen al: vang ze af zodat een mislukking geen
    // onafgehandelde promise-rejection (en foutmelding) oplevert.
    void Promise.allSettled([clientsP, planningP]);
    clearTimeout(tid);
    return;
  }
  if (uResult.status === 'fulfilled') {
    const rawUsers = (uResult.value?.data as User[]) || [];
    store.users = rawUsers.map((u: User) => ({ id: Number(u.id), name: u.name as string, role: u.role as string | undefined, extension: u.extension as string | undefined, email: u.email as string | undefined }));
    fillUserSelects();
  }
  const rawTasks: RawTask[] = (tResult.status === 'fulfilled' && tResult.value && tResult.value.data) || [];
  store.tasks = rawTasks.map(rawTask => hydrateTask(rawTask, store.users));
  buildPlanningTabs();
  refreshViews();
  document.getElementById('loading')?.classList.add('hidden');

  const [cResult, pResult] = await Promise.allSettled([clientsP, planningP]);
  if (isStale()) { clearTimeout(tid); return; }
  if (cResult.status === 'fulfilled') {
    setPlanningClients((cResult.value && cResult.value.data) || []);
  }
  if (pResult.status === 'fulfilled') {
    const raw = ((pResult.value && pResult.value.data) || []).map(planningCard);
    store.planningItems = raw.filter((item: { id: number }, i: number, arr: { id: number }[]) => arr.findIndex(x => x.id === item.id) === i);
  }
  buildPlanningTabs();
  refreshViews();

  clearTimeout(tid);
  if (uResult.status === 'rejected') {
    showNotice('Fout bij ophalen gebruikers: ' + ((uResult.reason as Error)?.message || String(uResult.reason)), 'error');
  }
  if (tResult.status === 'rejected') {
    showNotice('Fout bij ophalen dossiers: ' + ((tResult.reason as Error)?.message || String(tResult.reason)), 'error');
  }
  if (cResult.status === 'rejected') {
    showNotice('Fout bij ophalen klanten: ' + ((cResult.reason as Error)?.message || String(cResult.reason)), 'error');
  }
  if (pResult.status === 'rejected') {
    showNotice('Fout bij ophalen planning: ' + ((pResult.reason as Error)?.message || String(pResult.reason)), 'error');
  }
  document.getElementById('loading')?.classList.add('hidden');
}

window.openModal = openModal;
window.closeModal = closeModal;
window.editTask = editTask;
window.deleteTask = deleteTaskFunc;
window.saveTask = saveTask;
window.switchTab = switchTab;
window.openUsersModal = openUsersModal;
window.closeUsersModal = closeUsersModal;
window.openAboutModal = openAboutModal;
window.closeAboutModal = closeAboutModal;
window.openAuditModal = openAuditModal;
window.closeAuditModal = closeAuditModal;
window.clearAuditLog = clearAuditLog;
window.openHealthModal = openHealthModal;
window.closeHealthModal = closeHealthModal;
window.loadHealth = loadHealth;
window.addUserFromModule = addUserFromModule;
window.removeUserFromModule = removeUserFromModule;
window.showNotice = showNotice;
window.resolveConfirm = resolveConfirm;

(function initDarkMode(): void {
  const stored = localStorage.getItem('dark-mode');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (stored === 'true' || (!stored && prefersDark)) {
    document.documentElement.classList.add('dark-mode');
    document.documentElement.classList.remove('light-mode');
  } else if (stored === 'false') {
    document.documentElement.classList.add('light-mode');
  }
  const btn = document.getElementById('dark-toggle');
  if (btn) {
    const updateBtn = () => {
      btn.textContent = document.documentElement.classList.contains('dark-mode') ? 'Licht' : 'Donker';
    };
    updateBtn();
    btn.addEventListener('click', () => {
      const html = document.documentElement;
      html.classList.toggle('dark-mode');
      const isDark = html.classList.contains('dark-mode');
      html.classList.toggle('light-mode', !isDark);
      localStorage.setItem('dark-mode', String(isDark));
      updateBtn();
    });
  }
})();

setOnLogin(async () => {
  await refreshAll();
  checkDeadlines();
  resetSSE();
  showHealthButton();
  trackUsage(store.currentMode, store.currentViewId);
});

(async function init(): Promise<void> {
  await configReady;
  fillDossierTypeSelects();
  fillStatusSelects();
  fillPrioritySelects();
  initPlanning();
  initKeyboardHelp();
  initDelegator();
  registerDashboardActions();

  initCommandPalette();
  setPaletteCommands([
    { id: 'health-modal', label: 'Status-modal openen', hint: 'health-modal', run: openHealthModal },
    { id: 'audit-modal', label: 'Auditlog openen', hint: 'audit-modal', run: openAuditModal },
    { id: 'users-modal', label: 'Gebruikersbeheer openen', hint: 'users-modal', run: openUsersModal },
    { id: 'about-modal', label: 'Over-modal openen', hint: 'about-modal', run: openAboutModal },
    { id: 'keyboard-help', label: 'Snelkoppelingenhulp', hint: 'help-modal', run: openKeyboardHelp },
    { id: 'command-palette', label: 'Opdrachtpalet', hint: 'Ctrl+K', run: openCommandPalette },
    { id: 'close-task-modal', label: 'Taakmodal sluiten', hint: 'task-modal', run: () => closeModalById('task-modal') },
    { id: 'close-users-modal', label: 'Gebruikersmodal sluiten', hint: 'users-modal', run: () => closeModalById('users-modal') },
    { id: 'close-about-modal', label: 'Over-modal sluiten', hint: 'about-modal', run: () => closeModalById('about-modal') },
    { id: 'close-audit-modal', label: 'Auditmodal sluiten', hint: 'audit-modal', run: () => closeModalById('audit-modal') },
    { id: 'close-health-modal', label: 'Statusmodal sluiten', hint: 'health-modal', run: () => closeModalById('health-modal') },
    { id: 'mode-planning', label: 'Naar planning schakelen', hint: 'planning', run: () => switchMode('planning') },
    { id: 'mode-dossiers', label: 'Naar taken schakelen', hint: 'dossiers', run: () => switchMode('dossiers') },
    { id: 'mode-clients', label: 'Naar klanten schakelen', hint: 'clients', run: () => {
      void switchMode('planning').then(() => {
        const t = document.querySelector<HTMLElement>(
          '#tabs-planning .tab[data-tab="clients"]',
        );
        if (t) switchTab('clients', t);
      });
    } },
    { id: 'save-task', label: 'Taak opslaan', hint: 'task-modal', run: saveTask },
  ]);

  // Globale sneltoetsen (Ctrl+N, Ctrl+S, g d / g k / g p).
  registerGlobalShortcuts({
    newDossier: () => {
      void switchMode('wwft');
      const overview = document.querySelector('kc-wwft-overview');
      (overview as { _startNew?: () => void } | null)?._startNew?.();
    },
    saveDossier: () => {
      const detail = document.querySelector('kc-wwft-detail') as
        | (HTMLElement & { _save?: (e: Event) => Promise<void> })
        | null;
      if (!detail?._save) return;
      void detail._save(new Event('submit', { cancelable: true }));
    },
    goToDossiers: () => void switchMode('wwft'),
    goToClients: () => void switchMode('dossiers'),
    goToPlanning: () => void switchMode('planning'),
  });

  await switchMode(store.currentMode);
  await restoreFromHash();
    window.addEventListener('hashchange', () => {
      const { mode, tab } = parseHash(location.hash);
      if (!shouldApplyHash(mode, tab, store.currentMode, store.currentViewId)) return;
      void switchMode(mode);
      if (tab && tab !== 'planning-year') {
        const el = document.querySelector<HTMLElement>(`.tab[data-tab="${tab}"]`);
        if (el) switchTab(tab, el);
      }
    });

    function debounce<T extends (...args: unknown[]) => void>(fn: T, ms: number): (...args: Parameters<T>) => void {
      let timer: ReturnType<typeof setTimeout>;
      return (...args: Parameters<T>) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
    }

    ['filter-user', 'filter-status', 'filter-type', 'filter-priority', 'search-input'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const handler = id === 'search-input' ? debounce(refreshViews, 200) : refreshViews;
      el.addEventListener(id === 'search-input' ? 'input' : 'change', handler);
    });

    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!store.currentUser) {
          const loginModal = document.getElementById('login-modal');
          if (loginModal && loginModal.style.display === 'flex') return;
        }
        const modalsToClose = ['task-modal', 'users-modal', 'about-modal', 'audit-modal', 'health-modal', 'confirm-modal', 'client-modal', 'client-detail-modal', 'planning-modal', 'planning-batch-modal', 'btw-series-modal', 'credential-modal', 'import-modal', 'type-detail-modal', 'settings-modal', 'similar-clients-modal', 'template-upload-modal', 'template-edit-modal', 'template-preview-modal', 'help-modal', 'wwft-compliance-modal', 'ai-prompt-modal', 'command-palette-modal'];
        // Sluit de bovenste (hoogste zIndex) zichtbare modal, niet de eerste in lijstvolgorde.
        const visible = modalsToClose
          .map(id => document.getElementById(id))
          .filter((m): m is HTMLElement => !!m && m.style.display === 'flex')
          .sort((a, b) => (parseInt(b.style.zIndex) || 0) - (parseInt(a.style.zIndex) || 0));
        // KcConfirm (kc-confirm) is geen legacy modal met id; behandel die ook.
        const kcConfirm = document.querySelector('kc-confirm') as (HTMLElement & { open?: boolean }) | null;
        if (kcConfirm && kcConfirm.open) {
          visible.unshift(kcConfirm as unknown as HTMLElement);
          // kc-confirm heeft geen zIndex; behandel als topmost.
        }
        if (visible.length) {
          const top = visible[0];
          if (top === kcConfirm) {
            resolveConfirm(false);
          } else {
            closeModalById(top.id);
          }
        }
      }
      if (e.key === 'Tab') trapFocus(e);
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyN') { e.preventDefault(); openModal(); }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') { e.preventDefault(); document.getElementById('search-input')?.focus(); }
      if (e.key === 'Enter') {
        const loginModal = document.getElementById('login-modal');
        if (loginModal && loginModal.style.display === 'flex') {
          if (isMfaStepVisible()) { e.preventDefault(); void submitMfa(); }
          else void login();
          return;
        }
        const active = document.activeElement;
        if (active && (active as HTMLElement).tagName === 'TEXTAREA') return;
        const focusedModal = (active as HTMLElement)?.closest('.modal');
        if (focusedModal) {
          const primaryBtn = focusedModal.querySelector<HTMLElement>('.actions button:not(.cancel):not(.danger-button)');
          if (primaryBtn) { e.preventDefault(); primaryBtn.click(); }
        }
      }
    });

    document.getElementById('remove-user-select')?.addEventListener('change', rebuildReassignSelect);
    document.getElementById('edit-user-select')?.addEventListener('change', () => populateEditUserFields());

    document.querySelectorAll('.modal').forEach(modal => {
      modal.addEventListener('click', (e: Event) => {
        if (e.target === modal) {
          closeModalById(modal.id);
        }
      });
    });

    const dateInput = document.getElementById('task-deadline') as HTMLInputElement | null;
    if (dateInput) {
      dateInput.addEventListener('change', () => {
        const val = dateInput.value;
        if (val) {
          const [y, m, d] = val.split('-');
          dateInput.setAttribute('aria-label', `Gekozen datum: ${d}-${m}-${y}`);
        }
      });
    }

    document.getElementById('credentials-list')?.addEventListener('click', (e: Event) => {
      const target = e.target as HTMLElement;
      const copyBtn = target.closest('.cred-copy-btn') as HTMLElement | null;
      if (copyBtn && copyBtn.dataset.copy) {
        copyToClipboard(copyBtn.dataset.copy, 'Gebruikersnaam');
        return;
      }
      const copyPassBtn = target.closest('.cred-copy-pass-btn') as HTMLElement | null;
      if (copyPassBtn && copyPassBtn.dataset.id) {
        void togglePassword(Number(copyPassBtn.dataset.id)).then(() => {
          const passEl = document.getElementById(`cred-pass-${copyPassBtn.dataset!.id}`);
          if (passEl && passEl.textContent !== '••••••••') {
            copyToClipboard(passEl.textContent || '', 'Wachtwoord');
          }
        });
        return;
      }
      const toggleBtn = target.closest('.cred-toggle-btn') as HTMLElement | null;
      if (toggleBtn && toggleBtn.dataset.id) {
        void togglePassword(Number(toggleBtn.dataset.id));
      }
    });

    document.getElementById('credentials-search')?.addEventListener('input', debounce(() => applyCredentialsFilters(), 150));
    document.getElementById('credentials-category-filter')?.addEventListener('change', () => applyCredentialsFilters());
    document.getElementById('import-file-input')?.addEventListener('change', () => void handleDocumentUpload());

    document.getElementById('templates-search')?.addEventListener('input', debounce(() => applyTemplatesFilters(), 150));
    document.getElementById('templates-category-filter')?.addEventListener('change', () => applyTemplatesFilters());
    document.getElementById('ai-prompts-search')?.addEventListener('input', debounce(() => applyAIPromptsFilters(), 150));
    document.getElementById('ai-prompts-category-filter')?.addEventListener('change', () => applyAIPromptsFilters());
    document.getElementById('ai-prompts-import-input')?.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) handleImportPromptsFile(file);
      (e.target as HTMLInputElement).value = '';
    });
    document.getElementById('templates-type-filter')?.addEventListener('change', () => applyTemplatesFilters());
    document.getElementById('template-type')?.addEventListener('change', () => updateUploadTypeHint());

    document.getElementById('planning-overview-content')?.addEventListener('show-legal-form-month-detail', ((e: CustomEvent) => {
      const { form, month, year, items } = e.detail as { form: string; month: number; year: number; items: PlanningItem[] };
      const titleEl = document.getElementById('type-detail-title');
      const bodyEl = document.getElementById('type-detail-body');
      if (!titleEl || !bodyEl) return;
      const monthName = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'][month];
      titleEl.textContent = `${form} — ${monthName} ${year}`;
      const uniqueClients = [...new Set(items.map(item => item.client_id))];
      const clientCount = uniqueClients.length;
      let detailHtml = `<p>${clientCount} unieke ${clientCount === 1 ? 'klant' : 'klanten'} met ${items.length} planningitems.</p><div class="type-detail-section"><table class="audit-table"><thead><tr><th>Klant</th><th>Werk</th><th>Deadline</th><th>Status</th><th>Medewerker</th></tr></thead><tbody>`;
      for (const item of items) {
        const userName = item.user_id ? store.users.find(user => user.id === item.user_id)?.name || 'Onbekend' : 'Niet toegewezen';
        detailHtml += `<tr><td>${escapeText(item.client_name || 'Onbekende klant')}</td><td>${escapeText(item.typeLabel || item.typeCode || item.type)}</td><td>${escapeText(item.deadline ? formatDateNL(item.deadline) : 'Geen datum')}</td><td>${escapeText(item.statusLabel || item.status)}</td><td>${escapeText(userName)}</td></tr>`;
      }
      detailHtml += `</tbody></table></div>`;
      bodyEl.innerHTML = detailHtml;
      showModal('type-detail-modal');
    }) as EventListener);

    document.getElementById('planning-overview-content')?.addEventListener('show-type-detail', ((e: CustomEvent) => {
      const { typeCode, total, byStatus, byUser } = e.detail;
      const titleEl = document.getElementById('type-detail-title');
      const bodyEl = document.getElementById('type-detail-body');
      if (!titleEl || !bodyEl) return;
      titleEl.textContent = `Detailoverzicht: ${typeCode}`;

      let html = `<div class="type-detail-section"><h3>Per status</h3><table class="audit-table"><thead><tr><th>Status</th><th>Aantal</th><th>Totaal</th><th>%</th></tr></thead><tbody>`;
      for (const [status, count] of Object.entries(byStatus) as [string, number][]) {
        const pct = total > 0 ? Math.round((count as number) / total * 100) : 0;
        const cfg = PLANNING_STATUS_CFG[status];
        const label = cfg ? cfg.label : escapeText(status);
        html += `<tr><td>${label}</td><td>${count}</td><td>${total}</td><td>${pct}%</td></tr>`;
      }
      html += `</tbody></table></div>`;

      html += `<div class="type-detail-section"><h3>Per medewerker</h3><table class="audit-table"><thead><tr><th>Medewerker</th><th>Open</th><th>Bezig</th><th>Concept</th><th>Wacht op klant</th><th>Gereed</th><th>Totaal</th></tr></thead><tbody>`;
      for (const [, u] of Object.entries(byUser) as [string, { name: string; open: number; bezig: number; concept: number; wacht: number; gereed: number }][]) {
        const t = u.open + u.bezig + u.concept + u.wacht + u.gereed;
        html += `<tr><td>${escapeText(u.name)}</td><td>${u.open}</td><td>${u.bezig}</td><td>${u.concept}</td><td>${u.wacht}</td><td>${u.gereed}</td><td>${t}</td></tr>`;
      }
      html += `</tbody></table></div>`;

      bodyEl.innerHTML = html;
      showModal('type-detail-modal');
    }) as EventListener);

    window.exportPlanningOverview = exportPlanningOverview;
    checkAuth();
  })();

function exportPlanningOverview(format: 'csv' | 'pdf') {
  const items = store.planningItems || [];
  const rows = items.map(pi => ({
    clientNumber: store.planningClients.find(c => c.id === pi.client_id)?.client_number || '-',
    client: pi.client_name || pi.client_id || '-',
    work: pi.type || '-',
    deadline: pi.deadline ? formatDateNL(pi.deadline) : '-',
    status: pi.status || '-',
    user: (store.users.find(u => u.id === pi.user_id)?.name || 'Niet toegewezen'),
  }));
  if (format === 'csv') {
    const csv = [
      ['Klantnr', 'Rechtsvorm/Klant', 'Werk', 'Deadline', 'Status', 'Medewerker'],
      ...rows.map(r => [r.clientNumber, r.client, r.work, r.deadline, r.status, r.user]),
    ].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `planning-overzicht-${new Date().toISOString().split('T')[0]}.csv`; a.click();
    URL.revokeObjectURL(url);
  } else if (format === 'pdf') {
    import('pdf-lib').then(async (PDFLib) => {
      const { PDFDocument, rgb } = PDFLib;
      const pdf = await PDFDocument.create();
      const page = pdf.addPage([595, 842]);
      const { height } = page.getSize();
      let currentPage = page;
      page.drawText('Planningsoverzicht ' + new Date().getFullYear() + ' — Fisc-Account', { x: 50, y: height - 50, size: 18, color: rgb(0.17, 0.32, 0.56) });
      page.drawText('Export: ' + new Date().toLocaleDateString('nl-NL'), { x: 50, y: height - 70, size: 10 });
      const cols = [50, 95, 270, 340, 410, 475];
      const hdrs = ['Klantnr', 'Klant', 'Werk', 'Deadline', 'Status', 'Medewerker'];
      const pageWidth = 595;
      let y = height - 100;
      // Header row
      hdrs.forEach((h, i) => { currentPage.drawText(h, { x: cols[i], y, size: 9, color: rgb(0.17, 0.32, 0.56) }); });
      y -= 6;
      currentPage.drawLine({ start: { x: 50, y }, end: { x: pageWidth - 50, y }, thickness: 0.5 });
      y -= 14;
      // Data rows
      for (const r of rows) {
        const vals = [r.clientNumber, r.client, r.work, r.deadline, r.status, r.user];
        const slices = [8, 32, 12, 12, 12, 14];
        vals.forEach((v, i) => { currentPage.drawText(String(v).slice(0, slices[i]), { x: cols[i], y, size: 8 }); });
        y -= 12;
        if (y < 60) { currentPage = pdf.addPage([595, 842]); y = height - 50; }
      }
      // Footer
      currentPage.drawText('App versie 1.15.0 | Export: ' + new Date().toLocaleDateString('nl-NL'), { x: 50, y: 30, size: 8, color: rgb(0.5, 0.5, 0.5) });
      const pdfBytes = await pdf.save();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }));
      link.download = `planning-overzicht-${new Date().toISOString().split('T')[0]}.pdf`;
      link.click();
    }).catch((e: unknown) => {
      showNotice('PDF-export mislukt: ' + (e instanceof Error ? e.message : String(e)), 'error');
    });
  }
}

