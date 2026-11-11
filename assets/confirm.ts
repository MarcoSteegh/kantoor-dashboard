import { KcConfirm } from './components/ui/KcConfirm.ts';

export interface ConfirmOptions {
  title?: string;
  message?: string;
  okText?: string;
  cancelText?: string;
  variant?: 'default' | 'danger';
}

export async function askConfirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
  const confirm = new KcConfirm();
  confirm.title = options.title || 'Bevestigen';
  document.body.appendChild(confirm);
  const result = await confirm.show({
    title: options.title || 'Bevestigen',
    message,
    okText: options.okText || 'Bevestigen',
    cancelText: options.cancelText || 'Annuleren',
    variant: options.variant || 'default',
  });
  confirm.remove();
  return result.confirmed;
}

export function resolveConfirm(value: boolean): void {
  // Backward compat: sluit het oude confirm-modal (indien aanwezig).
  const modal = document.getElementById('confirm-modal') as HTMLElement | null;
  if (modal) {
    if ('open' in modal) (modal as HTMLElement & { open: boolean }).open = false;
    else modal.style.display = 'none';
  }
  // No-op voor KcConfirm (promise wordt intern afgehandeld).
}