/**
 * Toast Context — Simpele module-level singleton voor type-safe toast toegang.
 * Gebruik: provideToast(host) in de root component, useToast() in child componenten.
 * Geen Lit Context API nodig (niet beschikbaar in Lit 3.x).
 */

export type ToastType = 'info' | 'success' | 'error' | 'warning';

export interface ToastOptions {
  message: string;
  type?: ToastType;
  duration?: number;
  action?: { label: string; onClick: () => void };
  persistent?: boolean;
}

export interface ToastItem extends ToastOptions {
  id: string;
}

/**
 * ToastController — beheert de lijst van actieve toasts.
 */
export class ToastController {
  private toasts: ToastItem[] = [];
  private idCounter = 0;
  private listeners: Array<() => void> = [];

  show(options: ToastOptions): string {
    const id = `toast-${++this.idCounter}`;
    const toast: ToastItem = {
      type: 'info',
      duration: options.type === 'error' ? 5000 : 3000,
      persistent: false,
      ...options,
      id,
    };
    this.toasts = [...this.toasts, toast];
    this._notify();
    return id;
  }

  dismiss(id: string): void {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    this._notify();
  }

  dismissAll(): void {
    this.toasts = [];
    this._notify();
  }

  getItems(): ToastItem[] {
    return [...this.toasts];
  }

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private _notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

/**
 * Module-level singleton instance.
 */
export const toastController = new ToastController();

/**
 * Helper om de ToastController op te halen.
 * Gebruik: const toast = useToast();
 */
export function useToast(): ToastController {
  return toastController;
}

/**
 * Alias voor provideToast (compat met eerdere API).
 */
export function provideToast(): ToastController {
  return toastController;
}