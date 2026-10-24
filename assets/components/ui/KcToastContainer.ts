import { LitElement, html } from 'lit';
import { toastController } from './toast-context.ts';
import type { ToastItem } from './toast-context.ts';

/**
 * KcToastContainer — rendert alle actieve toasts.
 * Plaats dit eenmaal in je root component (bijv. app.ts).
 */
export class KcToastContainer extends LitElement {
  static properties = {
    position: { type: String, reflect: true },
  };

  declare position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

  private unsubscribe: (() => void) | null = null;

  constructor() {
    super();
    this.position = 'bottom-right';
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    this.unsubscribe = toastController.onChange(() => this.requestUpdate());
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  render() {
    const toasts: ToastItem[] = toastController.getItems();
    const positionClass = `kc-toast-container--${this.position}`;

    return html`
      <div class="kc-toast-container ${positionClass}">
        ${toasts.map(
          (t) => html`
            <div
              class="kc-toast kc-toast--${t.type} ${t.persistent ? 'kc-toast--persistent' : ''}"
              role="status"
              aria-live="${t.type === 'error' ? 'assertive' : 'polite'}"
              @click=${(e: Event) => {
                if ((e.target as HTMLElement).closest('.kc-toast-close')) {
                  toastController.dismiss(t.id);
                }
              }}
            >
              <span class="kc-toast-message">${t.message}</span>
              ${t.action
                ? html`<button
                    type="button"
                    class="kc-toast-action"
                    @click=${(e: Event) => {
                      e.stopPropagation();
                      t.action?.onClick();
                      toastController.dismiss(t.id);
                    }}
                  >
                    ${t.action.label}
                  </button>`
                : ''}
              <button
                type="button"
                class="kc-toast-close"
                aria-label="Melding sluiten"
                @click=${() => toastController.dismiss(t.id)}
              >
                ×
              </button>
            </div>
          `
        )}
      </div>
    `;
  }
}

if (!customElements.get('kc-toast-container')) {
  customElements.define('kc-toast-container', KcToastContainer);
}