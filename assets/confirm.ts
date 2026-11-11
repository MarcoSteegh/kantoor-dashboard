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

export async function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const confirm = new KcConfirm();
  confirm.title = options.title || 'Bevestigen';
  document.body.appendChild(confirm);
  _activeConfirm = confirm;
  const result = await confirm.show({
    title: options.title || 'Bevestigen',
    message,
    okText: options.okText || 'Bevestigen',
    cancelText: options.cancelText || 'Annuleren',
    variant: options.variant || 'default',
  });
  // Wacht tot Lit de render-cyclus (open=false) is voltooid vooraleer het
  // element uit de DOM te verwijderen, anders blijft de confirm "hangen" en
  // kan ze meerdere keren verschijnen.
  await confirm.updateComplete;
  confirm.remove();
  _activeConfirm = null;
  return result.confirmed;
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