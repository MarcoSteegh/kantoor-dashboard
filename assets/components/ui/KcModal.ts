import { LitElement, html } from 'lit';

export type KcModalSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

export interface KcModalProps {
  open: boolean;
  title?: string;
  size?: KcModalSize;
  closeOnOverlay?: boolean;
  closeOnEscape?: boolean;
  showCloseButton?: boolean;
}

export class KcModal extends LitElement {
  static properties = {
    open: { type: Boolean, reflect: true },
    title: { type: String },
    size: { type: String },
    closeOnOverlay: { type: Boolean },
    closeOnEscape: { type: Boolean },
    showCloseButton: { type: Boolean },
  };

  declare open: boolean;
  declare title: string;
  declare size: KcModalSize | undefined;
  declare closeOnOverlay: boolean;
  declare closeOnEscape: boolean;
  declare showCloseButton: boolean;

  private _focusedElement: HTMLElement | null = null;

  constructor() {
    super();
    this.open = false;
    this.title = '';
    this.size = 'md';
    this.closeOnOverlay = true;
    this.closeOnEscape = true;
    this.showCloseButton = true;
  }

  createRenderRoot(): HTMLElement {
    return this as unknown as HTMLElement;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this._handleKeydown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this._handleKeydown);
  }

  private _handleKeydown(e: KeyboardEvent) {
    if (this.closeOnEscape && this.open && e.key === 'Escape') {
      this.dispatchEvent(new CustomEvent('kc-close', { bubbles: true }));
      this.open = false;
    }
    if (this.open) {
      this._trapFocus(e);
    }
  }

  private _trapFocus(e: KeyboardEvent) {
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
    }
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has('open')) {
      if (this.open) {
        this._focusedElement = document.activeElement as HTMLElement | null;
      } else if (this._focusedElement) {
        this._focusedElement.focus();
        this._focusedElement = null;
      }
    }
  }

  private _handleOverlayClick(e: MouseEvent) {
    if (this.closeOnOverlay && this.open && e.target === e.currentTarget) {
      this.dispatchEvent(new CustomEvent('kc-close', { bubbles: true }));
      this.open = false;
    }
  }

  render() {
    if (!this.open) return null;

    const sizeClass = `kc-modal--${this.size || 'md'}`;
    return html`
      <div class="kc-modal ${sizeClass}" role="dialog" aria-modal="true"
           @click=${this._handleOverlayClick}>
        <div class="kc-modal-backdrop" @click=${() => { if (this.closeOnOverlay) { this.dispatchEvent(new CustomEvent('kc-close', { bubbles: true })); this.open = false; } }}></div>
        <div class="kc-modal-content">
          ${this.showCloseButton ? html`
            <button type="button" class="kc-modal-close" aria-label="Sluiten"
                    @click=${() => { this.dispatchEvent(new CustomEvent('kc-close', { bubbles: true })); this.open = false; }}>
              <kc-icon name="close" size="sm"></kc-icon>
            </button>
          ` : ''}
          ${this.title ? html`<h2 class="kc-modal-title">${this.title}</h2>` : ''}
          <div class="kc-modal-body">
            <slot></slot>
          </div>
          <div class="kc-modal-footer">
            <slot name="footer"></slot>
          </div>
        </div>
      </div>
    `;
  }
}

if (!customElements.get('kc-modal')) {
  customElements.define('kc-modal', KcModal);
}