import { store } from './store.ts';
import { KcConfirm } from './components/ui/KcConfirm.ts';

export interface ConfirmOptions {
  title?: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  variant?: 'default' | 'danger';
}

let _activeConfirm: KcConfirm | null = null;
let _activePromise: Promise<boolean> | null = null;

export async function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  // Ruim verweesde state op (bijv. als de DOM is leeggemaakt in tests).
  if (_activeConfirm && !_activeConfirm.isConnected) {
    _activeConfirm = null;
    _activePromise = null;
  }
  // Serialiseer confirms: een tweede askConfirm wacht tot de eerste is afgehandeld,
  // zodat _activeConfirm nooit door een latere call wordt overschreven.
  if (_activePromise && _activeConfirm?.isConnected) {
    try { await _activePromise; } catch { /* ignore */ }
  }
  const confirm = new KcConfirm();
  confirm.title = options.title || 'Bevestigen';
  document.body.appendChild(confirm);
  _activeConfirm = confirm;
  const run = (async (): Promise<boolean> => {
    const result = await confirm.show({
      title: options.title || 'Bevestigen',
      message,
      okText: options.okText || 'Bevestigen',
      cancelText: options.cancelText || 'Annuleren',
      variant: options.variant || 'default',
    });
    await confirm.updateComplete;
    confirm.remove();
    if (_activeConfirm === confirm) _activeConfirm = null;
    return result.confirmed;
  })();
  _activePromise = run;
  try {
    return await run;
  } finally {
    if (_activePromise === run) _activePromise = null;
  }
}

export function resolveConfirm(value: boolean): void {
  // Backward compat: sluit het oude confirm-modal (indien aanwezig).
  const modal = document.getElementById('confirm-modal') as HTMLElement | null;
  if (modal) {
    if ('open' in modal) (modal as HTMLElement & { open: boolean }).open = false;
    else modal.style.display = 'none';
  }
  // Sluit de actieve KcConfirm (indien aanwezig).
  if (_activeConfirm) {
    _activeConfirm.close(value);
    _activeConfirm = null;
  }
  // Backward compat: resolve pending promise (als die er is).
  if (store.pendingConfirmResolve) {
    store.pendingConfirmResolve(value);
    store.pendingConfirmResolve = null;
  }
}