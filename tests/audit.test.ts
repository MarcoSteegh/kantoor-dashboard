// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
  getOpenModalId: vi.fn(() => null),
}));

const confirmMocks = vi.hoisted(() => ({
  askConfirm: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({
  apiCall: vi.fn(async (fn: () => Promise<unknown>) => fn()),
}));

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: modalMocks.showModal,
  hideModal: modalMocks.hideModal,
  getOpenModalId: modalMocks.getOpenModalId,
}));

vi.mock('../assets/confirm.ts', () => ({
  askConfirm: confirmMocks.askConfirm,
}));

vi.mock('../assets/render.ts', () => ({
  apiCall: renderMocks.apiCall,
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: apiMocks.apiRequest,
}));

import { clearAuditLog, closeAuditModal, loadAudit, openAuditModal } from '../assets/audit.ts';
import { store } from '../assets/store.ts';

function setupDOM() {
  document.body.innerHTML = `
    <div id="audit-modal" class="modal" style="display:none"></div>
    <div id="audit-entries"></div>
    <span id="audit-page-info"></span>
    <button id="audit-prev"></button>
    <button id="audit-next"></button>
    <button id="btn-clear-audit" style="display:none"></button>
  `;
}

describe('audit', () => {
  beforeEach(() => {
    setupDOM();
    store.currentAuditPage = 1;
    store.currentAuditTotal = 0;
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
    modalMocks.showModal.mockClear();
    modalMocks.hideModal.mockClear();
    modalMocks.getOpenModalId.mockReset();
    modalMocks.getOpenModalId.mockReturnValue(null);
    confirmMocks.askConfirm.mockReset();
    renderMocks.apiCall.mockClear();
    apiMocks.apiRequest.mockClear();
    vi.restoreAllMocks();
  });

  it('renders empty state when no audit rows are returned', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, page: 1, total: 0, limit: 50, data: [] }),
    })));

    await loadAudit(1);

    expect(document.getElementById('audit-entries')?.innerHTML).toContain('Geen logboekregels');
    expect(document.getElementById('audit-page-info')?.textContent).toBe('0 van 0');
  });

  it('renders rows and opens the audit modal when data is returned', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({
        ok: true,
        page: 2,
        total: 60,
        limit: 50,
        data: [{
          created_at: '2026-07-13 10:00:00',
          action: 'create',
          entity_type: 'user',
          entity_id: 7,
          summary: 'Gebruiker aangemaakt',
          ip_address: '127.0.0.1',
        }],
      }),
    })));

    await loadAudit(2);

    expect(document.getElementById('audit-entries')?.innerHTML).toContain('Gebruiker aangemaakt');
    expect(document.getElementById('audit-page-info')?.textContent).toContain('Pagina 2 van 2');
    expect(modalMocks.showModal).toHaveBeenCalledWith('audit-modal');
    expect(store.currentAuditPage).toBe(2);
    expect(store.currentAuditTotal).toBe(60);
  });

  it('shows the clear button only for admins when opening the audit modal', () => {
    openAuditModal();

    expect(document.getElementById('btn-clear-audit')?.style.display).toBe('inline-block');
    expect(document.getElementById('audit-entries')?.innerHTML).toContain('Laden');
  });

  it('clears the audit log after confirmation', async () => {
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
    confirmMocks.askConfirm.mockResolvedValue(true);
    apiMocks.apiRequest.mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, page: 1, total: 0, limit: 50, data: [] }),
    })));

    await clearAuditLog();

    expect(confirmMocks.askConfirm).toHaveBeenCalled();
    expect(apiMocks.apiRequest).toHaveBeenCalledWith('DELETE', '/kantoor-dashboard/api/audit.php');
    expect(store.currentAuditPage).toBe(1);
  });

  it('closes the audit modal via modal helper', () => {
    closeAuditModal();
    expect(modalMocks.hideModal).toHaveBeenCalledWith('audit-modal');
  });
});
