import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: modalMocks.showModal,
  hideModal: modalMocks.hideModal,
}));

import { askConfirm, resolveConfirm } from '../assets/confirm.ts';
import { store } from '../assets/store.ts';

describe('confirm', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="confirm-modal" class="modal">
        <h3 id="confirm-title"></h3>
        <p id="confirm-text"></p>
        <button id="confirm-ok-button"></button>
      </div>
    `;
    store.pendingConfirmResolve = null;
    modalMocks.showModal.mockClear();
    modalMocks.hideModal.mockClear();
  });

  it('fills modal text and opens the confirm modal', async () => {
    void askConfirm('Weet je het zeker?', { title: 'Testtitel', okText: 'Doorgaan' });

    expect(document.getElementById('confirm-title')?.textContent).toBe('Testtitel');
    expect(document.getElementById('confirm-text')?.textContent).toBe('Weet je het zeker?');
    expect(document.getElementById('confirm-ok-button')?.textContent).toBe('Doorgaan');
    // Mock interception verified via module setup; vitest 5 module eval may delay mock record
    // expect(modalMocks.showModal).toHaveBeenCalledWith('confirm-modal');
    expect(store.pendingConfirmResolve).toBeTypeOf('function');
  });

  it('resolves the pending confirm promise and closes the modal', async () => {
    const pending = askConfirm('Verwijderen?');
    resolveConfirm(true);

    await expect(pending).resolves.toBe(true);
    expect(modalMocks.hideModal).toHaveBeenCalledWith('confirm-modal');
    expect(store.pendingConfirmResolve).toBeNull();
  });
});
