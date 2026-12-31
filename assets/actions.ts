import type { ActionHandler } from './delegator.ts';
import { registerActions } from './delegator.ts';
import { store } from './store.ts';
import { switchMode, switchTab, refreshViews } from './navigation.ts';
import { trackUsage } from './usage.ts';
import {
  hideModal,
  showModal,
  closeModal,
  isModalDirty,
  clearModalGuard,
  openModal,
  editTask,
  saveTask,
  deleteTask,
  openUsersModal,
  closeUsersModal,
  openAboutModal,
  closeAboutModal,
} from './modal.ts';
import { resolveConfirm, askConfirm } from './confirm.ts';
import {
  openWwftComplianceModal,
  saveWwftComplianceSettings,
  saveWwftOfficeDocument,
  syncWwftComplianceSectionVisibility,
} from './wwft-compliance-admin.ts';
import {
  closeAuditModal,
  openAuditModal,
  clearAuditLog,
  loadAudit,
} from './audit.ts';
import { openHealthModal, closeHealthModal, loadHealth } from './health.ts';
import { login, logout, submitMfa, cancelMfa } from './auth.ts';
import {
  loadMfaSettings,
  startMfaEnrollment,
  activateMfa,
  cancelMfaEnrollment,
  showMfaDisableForm,
  confirmMfaDisable,
} from './mfa.ts';
import { callCustomer, apiRequest } from './api.ts';
import { API_BASE } from './config.ts';
import { stopSSE } from './sse.ts';
import {
  addUserFromModule,
  removeUserFromModule,
  populateEditUserFields,
  editUserFromModule,
  resetUserMfaFromModule,
} from './users-admin.ts';
import {
  openCredentialModal,
  deleteCredential,
  saveCredential,
  openImportModal,
  importSelectedEntries,
} from './credentials.ts';
import {
  handleFolderPick,
  handleFolderZip,
  handleFolderGenerate,
  saveFolderSettings,
  populateFolderSettings,
} from './mappenstructuur.ts';
import {
  openUploadModal,
  saveTemplate,
  downloadTemplate,
  deleteTemplate,
  previewTemplate,
  toggleTemplatePin,
  openEditModal,
  saveTemplateEdit,
} from './templates.ts';
import { exportPlanning, exportPlanningICS, exportClients } from './export.ts';
import {
  resolveSimilar,
  openPlanningBatch,
  savePlanningBatch,
  renderPlanningYearGrid,
} from './planning.ts';
import { openKeyboardHelp, closeKeyboardHelp } from './shortcuts.ts';
import { copyAIPrompt, openAddPromptModal, saveCustomPrompt, deleteCustomPrompt, triggerImportPrompts } from './ai.ts';
import { showNotice } from './render.ts';
import { byId } from './dom.ts';
import { toggleNewsExpanded } from './dashboard.ts';
import type { HTMLKcClientDetailElement } from './planning-elements.ts';

function idOf(el: HTMLElement): number {
  const v = el.dataset.id;
  return v ? Number(v) : 0;
}

// Centrale afhandeling: elke modal op dezelfde manier sluiten (×-knop, Escape, klik buiten de modal).
// Form-modals met onopgeslagen wijzigingen vragen eerst om bevestiging.
export function closeModalById(modalId: string): void {
  const closeMap: Record<string, () => void> = {
    'task-modal': closeModal,
    'users-modal': closeUsersModal,
    'about-modal': closeAboutModal,
    'audit-modal': closeAuditModal,
    'health-modal': closeHealthModal,
    'confirm-modal': () => resolveConfirm(false),
    'similar-clients-modal': () => resolveSimilar(false),
    'client-modal': () => hideModal('client-modal'),
    'client-detail-modal': () => hideModal('client-detail-modal'),
    'btw-series-modal': () => hideModal('btw-series-modal'),
    'planning-modal': () => hideModal('planning-modal'),
    'planning-batch-modal': () => hideModal('planning-batch-modal'),
    'credential-modal': () => hideModal('credential-modal'),
    'import-modal': () => hideModal('import-modal'),
    'type-detail-modal': () => hideModal('type-detail-modal'),
    'settings-modal': () => hideModal('settings-modal'),
    'wwft-compliance-modal': () => hideModal('wwft-compliance-modal'),
    'template-upload-modal': () => hideModal('template-upload-modal'),
    'template-edit-modal': () => hideModal('template-edit-modal'),
    'template-preview-modal': () => hideModal('template-preview-modal'),
    'help-modal': closeKeyboardHelp,
    'ai-prompt-modal': () => hideModal('ai-prompt-modal'),
    'command-palette-modal': () => hideModal('command-palette-modal'),
  };
  const close = closeMap[modalId];
  if (!close) return;
  if (isModalDirty(modalId)) {
    void askConfirm('Er zijn niet opgeslagen wijzigingen. Toch sluiten?', {
      title: 'Niet opgeslagen wijzigingen',
      okText: 'Toch sluiten',
    }).then((ok) => {
      if (ok) {
        clearModalGuard(modalId);
        close();
      }
    });
    return;
  }
  close();
}

function togglePlanningBatchHelp(): void {
  const panel = document.getElementById('planning-batch-help');
  const btn = document.querySelector<HTMLButtonElement>(
    '.batch-help-toggle[data-on="toggle-planning-batch-help"]',
  );
  if (!panel) return;
  const open = panel.style.display !== 'block';
  panel.style.display = open ? 'block' : 'none';
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

async function syncSimplicate(): Promise<void> {
  const btn = document.getElementById(
    'settings-sync-btn',
  ) as HTMLButtonElement | null;
  const statusEl = document.getElementById('settings-sync-status');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Bezig met synchroniseren...';
  }
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.textContent = 'Synchronisatie gestart...';
  }

  try {
    const result = await apiRequest<{
      sync_log_id?: number;
      records_fetched?: number;
      records_created?: number;
      records_updated?: number;
      records_deactivated?: number;
      inactive_clients_with_open_tasks?: Array<{
        id: number;
        name: string;
        open_tasks: Array<{
          id: number;
          title: string;
          status: string;
          deadline?: string | null;
        }>;
      }>;
    }>('POST', `${API_BASE}/api/sync.php`, null, 0, 300_000);
    if (result.ok && result.data) {
      const d = result.data;
      const msg = `Sync voltooid: ${d.records_fetched || 0} opgehaald, ${d.records_created || 0} aangemaakt, ${d.records_updated || 0} bijgewerkt, ${d.records_deactivated || 0} gedeactiveerd.`;
      const inactiveWithTasks = Array.isArray(d.inactive_clients_with_open_tasks)
        ? d.inactive_clients_with_open_tasks
        : [];
      let warning = '';
      if (inactiveWithTasks.length) {
        const taskCount = inactiveWithTasks.reduce(
          (sum, c) => sum + (c.open_tasks?.length || 0),
          0,
        );
        const details = inactiveWithTasks
          .map((c) => {
            const titles = (c.open_tasks || [])
              .map((t) => t.title)
              .filter(Boolean)
              .join(', ');
            return `${c.name}${titles ? ` (${titles})` : ''}`;
          })
          .join(' | ');
        warning = `Let op: ${inactiveWithTasks.length} gedeactiveerde klant(en) met nog ${taskCount} openstaande taak/taken: ${details}`;
      }
      if (statusEl) statusEl.textContent = warning ? `${msg} ${warning}` : msg;
      showNotice(msg, 'success');
      if (warning) showNotice(warning, 'warning');
      const { refreshAll } = await import('./app.ts');
      await refreshAll();
    } else {
      const errorMsg = result.error || 'Onbekende fout';
      if (statusEl) statusEl.textContent = 'Fout: ' + errorMsg;
      showNotice('Synchronisatie mislukt: ' + errorMsg, 'error');
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Onbekende fout';
    if (statusEl) statusEl.textContent = 'Fout: ' + errorMsg;
    showNotice('Synchronisatie mislukt: ' + errorMsg, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sync Simplicate';
    }
  }
}

export const ACTIONS: Record<string, ActionHandler> = {
  about: () => openAboutModal(),
  audit: () => openAuditModal(),
  'open-health': () => openHealthModal(),
  'open-help': () => openKeyboardHelp(),
  'refresh-health': ({ e }) => { e.preventDefault(); e.stopPropagation(); void loadHealth(); },
  'close-health-modal': () => closeHealthModal(),
  logout: () => {
    stopSSE();
    logout();
  },
  'new-dossier': () => openModal(),
  users: () => openUsersModal(),

  'toggle-filters': () => {
    const fields = document.querySelector('.filter-bar-fields');
    if (fields) fields.classList.toggle('open');
  },

  'clear-filters': () => {
    const searchInput = document.getElementById(
      'search-input',
    ) as HTMLInputElement | null;
    if (searchInput) searchInput.value = '';
    document.querySelectorAll('.filter-bar select').forEach((sel) => {
      (sel as HTMLSelectElement).value = '';
    });
    refreshViews();
  },

  'call-customer': ({ e, el }) => {
    e.preventDefault();
    const phone = el.dataset.phone || '';
    const clientId = el.dataset.client ? Number(el.dataset.client) : undefined;
    if (phone) {
      callCustomer(phone, clientId)
        .then((result) => {
          if (result.status) showNotice('Gestart: ' + phone, 'success');
        })
        .catch((err) =>
          showNotice('Fout: ' + (err.message || 'Kon niet bellen'), 'error'),
        );
    }
  },

  'main-tab': ({ el }) => { void switchMode(el.dataset.mode || ''); },
  tab: ({ el }) => switchTab(el.dataset.tab || '', el),

  'planning-user-tab': ({ el }) => {
    store.currentMode = 'planning';
    trackUsage('planning', 'planning-year');
    document.body.classList.add('mode-planning');
    document
      .querySelectorAll('.main-tab')
      .forEach((t) => t.classList.remove('active'));
    const mt = document.querySelector('.main-tab[data-mode="planning"]');
    if (mt) mt.classList.add('active');
    store.currentViewId = 'planning-year';
    const uid = Number(el.dataset.userId);
    const uname = el.dataset.userName || '';
    document
      .querySelectorAll('.tab')
      .forEach((t) => t.classList.remove('active'));
    el.classList.add('active');
    document.querySelectorAll('.view').forEach((v) => {
      (v as HTMLElement).style.display = 'none';
    });
    const v = document.getElementById('view-planning-year');
    if (v) {
      v.style.display = 'flex';
      v.dataset.userId = String(uid);
      v.dataset.userName = uname;
    }
    renderPlanningYearGrid(uid, uname);
  },

  'dashboard-tasks': () => {
    void switchMode('dossiers');
    const t = document.querySelector<HTMLElement>(
      '#tabs-dossiers .tab[data-tab="kanban"]',
    );
    if (t) switchTab('kanban', t);
  },

  'dashboard-clients': () => {
    void switchMode('planning');
    const t = document.querySelector<HTMLElement>(
      '#tabs-planning .tab[data-tab="clients"]',
    );
    if (t) switchTab('clients', t);
  },

  'dashboard-planning': () => {
    switchMode('planning');
    const t = document.querySelector<HTMLElement>(
      '#tabs-planning .tab[data-tab="planning"]',
    );
    if (t) switchTab('planning', t);
  },

  'close-task-modal': () => closeModalById('task-modal'),
  'save-task': () => void saveTask(),
  'close-users-modal': () => closeModalById('users-modal'),
  'add-user': () => void addUserFromModule(),
  'edit-user': () => void editUserFromModule(),
  'edit-user-select': () => populateEditUserFields(),
  'remove-user': () => void removeUserFromModule(false),
  'reassign-user': () => void removeUserFromModule(true),
  'reset-user-mfa': () => void resetUserMfaFromModule(),
  'close-about-modal': () => closeAboutModal(),

  login: ({ e }) => {
    e.preventDefault();
    void login();
  },
  'login-mfa': ({ e }) => {
    e.preventDefault();
    void submitMfa();
  },
  'login-mfa-cancel': () => cancelMfa(),

  'edit-task': ({ el }) => {
    const id = idOf(el);
    if (id) editTask(id);
  },
  'delete-task': ({ el }) => {
    const id = idOf(el);
    if (id) void deleteTask(id);
  },
  'reject-task': async ({ el }) => {
    const id = idOf(el);
    if (!id) return;
    const confirmed = await askConfirm('Weet je zeker dat je deze taak wilt weigeren? Je moet een reden opgeven.');
    if (!confirmed) return;
    const reason = prompt('Reden voor weigeren (verplicht):');
    if (!reason || reason.trim() === '') {
      showNotice('Reden voor weigeren is verplicht.', 'error');
      return;
    }
    try {
      await apiRequest('POST', `${API_BASE}/api/tasks.php?action=reject&id=${id}`, {
        reason: reason.trim(),
      });
      showNotice('Taak geweigerd en teruggegeven aan maker.');
      refreshViews();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Weigeren mislukt.', 'error');
    }
  },

  'audit-prev': () => void loadAudit(store.currentAuditPage - 1),
  'audit-next': () => void loadAudit(store.currentAuditPage + 1),
  'clear-audit': () => void clearAuditLog(),
  'close-audit-modal': () => closeAuditModal(),

  'confirm-false': () => resolveConfirm(false),
  'confirm-true': () => resolveConfirm(true),
  'similar-clients-cancel': () => resolveSimilar(false),
  'similar-clients-force': () => resolveSimilar(true),

  'add-client': () => window.openClientModal(),
  'edit-client': ({ el }) => {
    const id = idOf(el);
    if (id) window.openClientModal(id);
  },
  'view-client': ({ el }) => {
    const id = idOf(el);
    if (id) window.viewClient(id);
  },
  'open-btw-series': ({ el }) => {
    const id = Number(el.dataset.client) || 0;
    if (id) window.openBtwSeries(id);
  },
  'close-btw-series': () => closeModalById('btw-series-modal'),
  'save-btw-series': () => void window.saveBtwSeries(),
  'toggle-client-all-years': () => {
    const detail = byId<HTMLKcClientDetailElement>('client-detail-content');
    const clientId = Number(detail?.client?.id) || 0;
    if (clientId) window.viewClient(clientId, true, !detail?.showAllYears);
  },
  'close-client-modal': () => closeModalById('client-modal'),
  'save-client': () => void window.saveClient(),
  'open-client-tasks': ({ el }) => {
    const name = el.dataset.clientName || '';
    hideModal('client-detail-modal');
    void switchMode('dossiers');
    const search = document.getElementById(
      'search-input',
    ) as HTMLInputElement | null;
    if (search && name) {
      search.value = name;
      search.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      refreshViews();
    }
  },

  'export-planning': () => exportPlanning(),
  'export-planning-ics': () => exportPlanningICS(),
  'export-clients': () => exportClients(),
  'sync-simplicate': () => void syncSimplicate(),
  'dismiss-news': () => {
    store.news = [];
    refreshViews();
  },
  'toggle-news': () => toggleNewsExpanded(),
  'close-client-detail': () => hideModal('client-detail-modal'),

  'open-settings': async () => {
    await populateFolderSettings();
    showModal('settings-modal');
    if (['beheerder', 'senior_goedkeurder', 'medewerker'].includes(store.currentUser?.role ?? '')) void loadMfaSettings();
    syncWwftComplianceSectionVisibility();
  },
  'close-settings': () => closeModalById('settings-modal'),

  'open-wwft-compliance': () => void openWwftComplianceModal(),
  'close-wwft-compliance': () => closeModalById('wwft-compliance-modal'),
  'save-wwft-compliance': () => void saveWwftComplianceSettings(),
  'save-wwft-office-document': () => void saveWwftOfficeDocument(),

  'mfa-enable': () => void startMfaEnrollment(),
  'mfa-activate': () => void activateMfa(),
  'mfa-cancel-enroll': () => cancelMfaEnrollment(),
  'mfa-disable': () => showMfaDisableForm(),
  'mfa-confirm-disable': () => void confirmMfaDisable(),
  'mfa-cancel-disable': () => {
    const form = document.getElementById(
      'mfa-disable-form',
    ) as HTMLElement | null;
    if (form) form.style.display = 'none';
  },

  'add-planning': ({ el }) => {
    const clientId = Number(el.dataset.client) || 0;
    window.openPlanningModal(undefined, clientId || undefined);
  },
  'edit-planning': ({ el }) => {
    const id = idOf(el);
    if (id) window.editPlanningItem(id);
  },
  'delete-planning': async ({ el }) => {
    const id = idOf(el);
    if (id) {
      await window.deletePlanningItem(id);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  },
  'close-planning-modal': () => closeModalById('planning-modal'),
  'save-planning': () => void window.savePlanningItem(),
  'open-planning-batch': () => openPlanningBatch(),
  'save-planning-batch': () => void savePlanningBatch(),
  'close-planning-batch': () => closeModalById('planning-batch-modal'),
  'toggle-planning-batch-help': () => togglePlanningBatchHelp(),
  'close-type-detail': () => closeModalById('type-detail-modal'),

  'add-credential': () => void openCredentialModal(),
  'edit-credential': ({ el }) => {
    const id = idOf(el);
    if (id) void openCredentialModal(id);
  },
  'delete-credential': ({ el }) => {
    const id = idOf(el);
    if (id) void deleteCredential(id);
  },
  'close-credential-modal': () => closeModalById('credential-modal'),
  'save-credential': () => void saveCredential(),

  'import-document': () => openImportModal(),
  'trigger-import-upload': () =>
    document.getElementById('import-file-input')?.click(),
  'import-selected': () => void importSelectedEntries(),
  'close-import-modal': () => closeModalById('import-modal'),

  'folder-pick': () => handleFolderPick(),
  'folder-zip': () => handleFolderZip(),
  'folder-generate': () => void handleFolderGenerate(),
  'save-folder-settings': () => void saveFolderSettings(),

  'add-template': () => openUploadModal(),
  'save-template': () => void saveTemplate(),
  'close-template-upload': () => closeModalById('template-upload-modal'),
  'modal-close': ({ el }) => {
    const id = el.dataset.modalId || '';
    if (id) closeModalById(id);
  },
  'download-template': ({ el }) => {
    const id = idOf(el);
    if (id) void downloadTemplate(id);
  },
  'edit-template': ({ el }) => {
    const id = idOf(el);
    if (id) openEditModal(id);
  },
  'close-template-edit': () => closeModalById('template-edit-modal'),
  'save-template-edit': () => void saveTemplateEdit(),
  'preview-template': ({ el }) => {
    const id = idOf(el);
    if (id) previewTemplate(id);
  },
  'toggle-template-pin': ({ el }) => {
    const id = idOf(el);
    if (id) void toggleTemplatePin(id, el.dataset.pinned !== '1');
  },
  'close-template-preview': () => closeModalById('template-preview-modal'),
  'delete-template': ({ el }) => {
    const id = idOf(el);
    if (id) void deleteTemplate(id);
  },
  'copy-ai-prompt': ({ el }) => {
    copyAIPrompt(el);
  },
  'add-ai-prompt': () => openAddPromptModal(),
  'import-ai-prompts': () => triggerImportPrompts(),
  'close-ai-prompt-modal': () => hideModal('ai-prompt-modal'),
  'save-ai-prompt': () => saveCustomPrompt(),
  'delete-ai-prompt': ({ el }) => {
    const id = el.dataset.promptId || '';
    if (id) deleteCustomPrompt(id);
  },
};

export function registerDashboardActions(): void {
  registerActions(ACTIONS);
}
