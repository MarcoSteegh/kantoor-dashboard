import { LitElement, html } from 'lit';

export type PillVariant = 'default' | 'primary' | 'success' | 'warning' | 'error' | 'info';
export type PillSize = 'sm' | 'md';

export interface KcPillProps {
  label: string;
  variant?: PillVariant;
  size?: PillSize;
  removable?: boolean;
  icon?: string;
}

export class KcPill extends LitElement {
  static properties = {
    label: { type: String },
    variant: { type: String, reflect: true },
    size: { type: String, reflect: true },
    removable: { type: Boolean, reflect: true },
    icon: { type: String },
  };

  declare label: string;
  declare variant: PillVariant;
  declare size: PillSize;
  declare removable: boolean;
  declare icon: string;

  constructor() {
    super();
    this.label = '';
    this.variant = 'default';
    this.size = 'md';
    this.removable = false;
    this.icon = '';
  }

  render() {
    return html`
      <span
        class="kc-pill kc-pill--${this.variant} kc-pill--${this.size}"
        role="status"
        aria-label="${this.label}"
      >
        ${this.icon ? html`<kc-icon name="${this.icon}" size="sm"></kc-icon>` : ''}
        <span class="kc-pill-label">${this.label}</span>
        ${this.removable
          ? html`<button
              type="button"
              class="kc-pill-remove"
              @click=${this._onRemove}
              aria-label="Verwijder ${this.label}"
            >
              <kc-icon name="close" size="sm"></kc-icon>
            </button>`
          : ''}
      </span>
    `;
  }

  private _onRemove(e: Event) {
    e.stopPropagation();
    this.dispatchEvent(
      new CustomEvent('kc-remove', {
        detail: { label: this.label },
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get('kc-pill')) {
  customElements.define('kc-pill', KcPill);
}