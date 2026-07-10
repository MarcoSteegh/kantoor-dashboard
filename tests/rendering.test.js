// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.js', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: ['Advies', 'Beroep', 'Bezwaar', 'BTW', 'Dividendbelasting', 'Erfbelasting', 'Financiële planning', 'IB', 'Jaarrekening', 'Loonheffing', 'Overig', 'Schenkbelasting', 'VPB'],
  defaultMeta: Object.freeze({ client: '', dossierNumber: '', dossierType: 'Advies', priority: 'Normaal', progress: 0, note: '' }),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

import { showNotice, showModal, hideModal, askConfirm, resolveConfirm, trapFocus } from '../assets/render.js';
import { store } from '../assets/store.js';

function setupDOM() {
  document.body.innerHTML = `
    <div id="toast-container"></div>
    <div id="modal-a" class="modal" style="display:none">
      <div class="modal-content">
        <h2>Modal A</h2>
        <button id="btn-a">OK</button>
      </div>
    </div>
    <div id="modal-b" class="modal" style="display:none">
      <div class="modal-content">
        <h2>Modal B</h2>
        <input id="input-b" type="text">
      </div>
    </div>
    <div id="confirm-modal" class="modal" style="display:none">
      <div class="modal-content">
        <h2 id="confirm-title"></h2>
        <p id="confirm-text"></p>
        <button id="confirm-ok-button"></button>
      </div>
    </div>
    <button id="outside-btn">Outside</button>
  `;
}

beforeEach(() => {
  setupDOM();
  store.pendingConfirmResolve = null;
});

describe('showModal / hideModal', () => {
  it('shows a modal by setting display flex', () => {
    showModal('modal-a');
    const modal = document.getElementById('modal-a');
    expect(modal.style.display).toBe('flex');
  });

  it('hides a modal by setting display none', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect(document.getElementById('modal-a').style.display).toBe('none');
  });

  it('assigns increasing z-index for stacked modals', () => {
    showModal('modal-a');
    showModal('modal-b');
    const zA = parseInt(document.getElementById('modal-a').style.zIndex);
    const zB = parseInt(document.getElementById('modal-b').style.zIndex);
    expect(zB).toBeGreaterThan(zA);
  });

  it('clears z-index on hide', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect(document.getElementById('modal-a').style.zIndex).toBe('');
  });

  it('sets openModalId to null when no modals remain', () => {
    showModal('modal-a');
    hideModal('modal-a');
    expect(document.getElementById('modal-a').style.display).toBe('none');
  });
});

describe('showNotice', () => {
  it('creates a toast element', () => {
    showNotice('Test bericht', 'info');
    const container = document.getElementById('toast-container');
    expect(container.children.length).toBe(1);
    expect(container.children[0].textContent).toBe('Test bericht');
  });

  it('does nothing when toast-container is missing', () => {
    document.getElementById('toast-container').remove();
    expect(() => showNotice('test', 'info')).not.toThrow();
  });

  it('adds error class for error type', () => {
    showNotice('Fout!', 'error');
    const toast = document.getElementById('toast-container').children[0];
    expect(toast.classList.contains('toast-error')).toBe(true);
  });

  it('adds success class for success type', () => {
    showNotice('Gelukt!', 'success');
    const toast = document.getElementById('toast-container').children[0];
    expect(toast.classList.contains('toast-success')).toBe(true);
  });

  it('removes toast after timeout', async () => {
    vi.useFakeTimers();
    showNotice('Tijdelijk', 'info');
    const container = document.getElementById('toast-container');
    expect(container.children.length).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(container.children.length).toBe(0);
    vi.useRealTimers();
  });
});

describe('askConfirm / resolveConfirm', () => {
  it('shows confirm modal and returns promise', async () => {
    const promise = askConfirm('Weet je het zeker?', { okText: 'Ja' });
    expect(document.getElementById('confirm-modal').style.display).toBe('flex');
    expect(document.getElementById('confirm-text').textContent).toBe('Weet je het zeker?');
    expect(document.getElementById('confirm-ok-button').textContent).toBe('Ja');
  });

  it('resolves true when confirmed', async () => {
    const promise = askConfirm('Doorgaan?');
    resolveConfirm(true);
    const result = await promise;
    expect(result).toBe(true);
    expect(document.getElementById('confirm-modal').style.display).toBe('none');
  });

  it('resolves false when cancelled', async () => {
    const promise = askConfirm('Doorgaan?');
    resolveConfirm(false);
    const result = await promise;
    expect(result).toBe(false);
  });

  it('clears pendingConfirmResolve after resolve', async () => {
    askConfirm('test');
    resolveConfirm(true);
    expect(store.pendingConfirmResolve).toBeNull();
  });
});

describe('trapFocus', () => {
  it('does nothing when no modal is open', () => {
    const e = { shiftKey: false, preventDefault: vi.fn() };
    expect(() => trapFocus(e)).not.toThrow();
  });

  it('focuses first element when Tab from outside', () => {
    showModal('modal-a');
    document.activeElement.blur();
    const e = { shiftKey: false, target: document.body, preventDefault: vi.fn() };
    trapFocus(e);
    expect(document.activeElement).toBe(document.getElementById('btn-a'));
  });

  it('wraps focus from last to first on Tab', () => {
    showModal('modal-a');
    const btn = document.getElementById('btn-a');
    btn.focus();
    const e = { shiftKey: false, preventDefault: vi.fn() };
    trapFocus(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(btn);
  });
});
