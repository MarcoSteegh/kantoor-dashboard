import { LitElement, html } from 'lit';

export interface KcConfirmOptions {
  title?: string;
  message: string;
  okText?: string;
  cancelText?: string;
  variant?: 'default' | 'danger';
}

export interface KcConfirmResult {
  confirmed: boolean;
}

export class KcConfirm extends LitElement {
  static properties = {
    title: { type: String },
    message: { type: String },
    okText: { type: String },
    cancelText: { type: String },
    variant: { type: String },
    open: { type: Boolean, reflect: true },
    closeOnEscape: { type: Boolean },
    closeOnOverlay: { type: Boolean },
  };

  declare title: string;
  declare message: string;
  declare okText: string;
  declare cancelText: string;
  declare variant: 'default' | 'danger';
  declare open: boolean;
  declare closeOnEscape: boolean;
  declare closeOnOverlay: boolean;

  _resolve: ((value: KcConfirmResult) => void) | null = null;
  _focusedElement: HTMLElement | null = null;

  constructor() {
    super();
    this.title = 'Bevestigen';
    this.message = '';
    this.okText = 'Bevestigen';
    this.cancelText = 'Annuleren';
    this.variant = 'default';
    this.open = false;
    this.closeOnEscape = true;
    this.closeOnOverlay = true;
  }

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('keydown', this._handleKeydown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('keydown', this._handleKeydown);
    if (this.open) this.close(false);
  }

  /** Forceert een synchrone render (voor E2E-stabiliteit). */
  flushRender(): void {
    this.performUpdate();
  }

  show(options: KcConfirmOptions): Promise<KcConfirmResult> {
    this.title = options.title || 'Bevestigen';
    this.message = options.message;
    this.okText = options.okText || 'Bevestigen';
    this.cancelText = options.cancelText || 'Annuleren';
    this.variant = options.variant || 'default';
    this._focusedElement = document.activeElement as HTMLElement;
    this.open = true;
    return new Promise<KcConfirmResult>((resolve) => {
      this._resolve = resolve;
    });
  }

  close(confirmed: boolean) {
    this.open = false;
    if (this._resolve) {
      this._resolve({ confirmed });
      this._resolve = null;
    }
    if (this._focusedElement) {
      this._focusedElement.focus();
      this._focusedElement = null;
    }
  }

  private _handleKeydown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    if (e.key === 'Escape' && this.closeOnEscape) {
      e.preventDefault();
      this.close(false);
      return;
    }
    if (e.key === 'Tab') {
      const focusable = this.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!this.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  render() {
    if (!this.open) return null;

    const variantClass = this.variant === 'danger' ? 'kc-confirm--danger' : '';
    return html`
      <div class="kc-modal kc-confirm ${variantClass}"
           role="dialog" aria-modal="true" aria-labelledby="kc-confirm-title">
        <div class="kc-modal-backdrop" @click=${() => { if (this.closeOnOverlay) this.close(false); }}></div>
        <div class="kc-modal-content">
          <h3 id="kc-confirm-title" class="kc-modal-title">${this.title}</h3>
          <div class="kc-modal-body">
            <p>${this.message}</p>
          </div>
          <div class="kc-modal-footer">
            <button type="button" class="kc-modal-cancel" @click=${() => this.close(false)}>
              ${this.cancelText}
            </button>
            <button type="button" class="kc-modal-ok" @click=${() => this.close(true)}>
              ${this.okText}
            </button>
          </div>
        </div>
      </div>
    `;
  }
}

if (!customElements.get('kc-confirm')) {
  customElements.define('kc-confirm', KcConfirm);
}