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
  // Ruim verweesde state op.
  if (_activeConfirm && !_activeConfirm.isConnected) {
    _activeConfirm = null;
    _activePromise = null;
  }
  // Serialiseer confirms.
  if (_activePromise && _activeConfirm?.isConnected) {
    try { await _activePromise; } catch { /* ignore */ }
  }

  // Verwijder eventuele stale kc-confirm elementen.
  document.querySelectorAll('kc-confirm').forEach((el) => el.remove());

  const confirm = new KcConfirm();
  document.body.appendChild(confirm);
  // Zorg dat de bevestiging altijd bovenop gestapelde modals verschijnt.
  const highestModalZ = Math.max(
    0,
    ...Array.from(document.querySelectorAll<HTMLElement>('.modal'))
      .filter((modal) => modal.style.display === 'flex')
      .map((modal) => parseInt(modal.style.zIndex) || 0),
  );
  confirm.style.zIndex = String(Math.max(1001, highestModalZ + 1));
  _activeConfirm = confirm;

  // Laat de component zelf renderen (light DOM via createRenderRoot) en forceer
  // een synchrone render — Lit's async render is onbetrouwbaar in headless browsers.
  const promise = confirm.show({
    title: options.title,
    message,
    okText: options.okText,
    cancelText: options.cancelText,
    variant: options.variant,
  });
  confirm.flushRender();
  _activePromise = promise as unknown as Promise<boolean>;

  const result = await promise;
  confirm.remove();
  if (_activeConfirm === confirm) _activeConfirm = null;
  _activePromise = null;
  return result.confirmed;
}

export function resolveConfirm(value: boolean): void {
  const modal = document.getElementById('confirm-modal') as HTMLElement | null;
  if (modal) {
    if ('open' in modal) (modal as HTMLElement & { open: boolean }).open = false;
    else modal.style.display = 'none';
  }
  if (_activeConfirm) {
    _activeConfirm.close(value);
    _activeConfirm = null;
  }
  if (store.pendingConfirmResolve) {
    store.pendingConfirmResolve(value);
    store.pendingConfirmResolve = null;
  }
}