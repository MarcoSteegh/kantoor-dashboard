import { LitElement, html } from 'lit';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface KcButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  href?: string;
  icon?: string;
  iconPosition?: 'start' | 'end';
  type?: 'button' | 'submit' | 'reset';
}

export class KcButton extends LitElement {
  static properties = {
    variant: { type: String, reflect: true },
    size: { type: String, reflect: true },
    disabled: { type: Boolean, reflect: true },
    loading: { type: Boolean, reflect: true },
    fullWidth: { type: Boolean, reflect: true },
    href: { type: String },
    icon: { type: String },
    iconPosition: { type: String, reflect: true },
    type: { type: String, reflect: true },
  };

  declare variant: ButtonVariant;
  declare size: ButtonSize;
  declare disabled: boolean;
  declare loading: boolean;
  declare fullWidth: boolean;
  declare href: string | undefined;
  declare icon: string | undefined;
  declare iconPosition: 'start' | 'end';
  declare type: 'button' | 'submit' | 'reset';

  constructor() {
    super();
    this.variant = 'secondary';
    this.size = 'md';
    this.disabled = false;
    this.loading = false;
    this.fullWidth = false;
    this.type = 'button';
    this.iconPosition = 'start';
  }

  render() {
    const Tag = this.href ? 'a' : 'button';

    return html`
      <${Tag}
        class="kc-button kc-button--${this.variant} kc-button--${this.size} ${this.fullWidth ? 'kc-button--full' : ''} ${this.loading ? 'kc-button--loading' : ''} ${this.disabled ? 'kc-button--disabled' : ''}"
        ?disabled=${this.disabled && Tag === 'button'}
        ?aria-disabled=${this.disabled && Tag === 'a'}
        href=${this.href || undefined}
        type=${this.type}
        @click=${this._onClick}
        aria-busy=${this.loading}
      >
        ${this.icon && this.iconPosition === 'start' && !this.loading
          ? html`<kc-icon name="${this.icon}" size="sm"></kc-icon>`
          : ''}
        ${this.loading
          ? html`<kc-spinner size="sm" color="currentColor"></kc-spinner>`
          : ''}
        <span class="kc-button-label">
          <slot></slot>
        </span>
        ${this.icon && this.iconPosition === 'end' && !this.loading
          ? html`<kc-icon name="${this.icon}" size="sm"></kc-icon>`
          : ''}
      </${Tag}>
    `;
  }

  private _onClick(e: Event) {
    if (this.disabled || this.loading) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    this.dispatchEvent(
      new CustomEvent('kc-click', {
        detail: { originalEvent: e },
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get('kc-button')) {
  customElements.define('kc-button', KcButton);
}