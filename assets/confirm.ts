import { store } from './store.ts';
import { showModal, hideModal } from './modal.ts';
import { byId } from './dom.ts';

interface ConfirmOptions {
  title?: string;
  okText?: string;
}

export function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const modal = document.getElementById('confirm-modal') as HTMLElement | null;
  if (modal) {
    const titleEl = modal.querySelector('#confirm-title') || document.createElement('h3');
    if (titleEl) titleEl.textContent = options.title || 'Bevestigen';
    const textEl = modal.querySelector('#confirm-text');
    if (textEl) textEl.textContent = message;
    const okBtn = modal.querySelector('#confirm-ok-button') || document.getElementById('confirm-ok-btn');
    if (okBtn) okBtn.textContent = options.okText || 'Bevestigen';
    // Show via KcModal interface if available
    const kc = modal as any;
    if (kc && kc.open !== undefined) kc.open = true;
    else if (modal.style) modal.style.display = 'flex';
  }
  return new Promise(resolve => { store.pendingConfirmResolve = resolve; });
}

export function resolveConfirm(value: boolean): void {
  hideModal('confirm-modal');
  if (store.pendingConfirmResolve) store.pendingConfirmResolve(value);
  store.pendingConfirmResolve = null;
}