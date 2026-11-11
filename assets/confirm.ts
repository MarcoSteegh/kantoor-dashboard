import { store } from './store.ts';
import { hideModal } from './modal.ts';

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
    // Support both the KcModal custom element and the legacy modal container.
    if ('open' in modal) {
      (modal as HTMLElement & { open: boolean }).open = true;
    } else {
      modal.style.display = 'flex';
    }
  }
  return new Promise(resolve => { store.pendingConfirmResolve = resolve; });
}

export function resolveConfirm(value: boolean): void {
  hideModal('confirm-modal');
  if (store.pendingConfirmResolve) store.pendingConfirmResolve(value);
  store.pendingConfirmResolve = null;
}