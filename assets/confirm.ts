import { store } from './store.ts';
import { showModal, hideModal } from './modal.ts';
import { byId } from './dom.ts';

interface ConfirmOptions {
  title?: string;
  okText?: string;
}

export function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const titleEl = byId<HTMLHeadingElement>('confirm-title');
  if (titleEl) titleEl.textContent = options.title || 'Bevestigen';
  const textEl = byId<HTMLParagraphElement>('confirm-text');
  if (textEl) textEl.textContent = message;
  const okBtn = byId<HTMLButtonElement>('confirm-ok-button');
  if (okBtn) okBtn.textContent = options.okText || 'Bevestigen';
  showModal('confirm-modal');
  return new Promise(resolve => { store.pendingConfirmResolve = resolve; });
}

export function resolveConfirm(value: boolean): void {
  hideModal('confirm-modal');
  if (store.pendingConfirmResolve) store.pendingConfirmResolve(value);
  store.pendingConfirmResolve = null;
}