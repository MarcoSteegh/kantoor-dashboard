import { LitElement, html } from 'lit';

export class KcSpinner extends LitElement {
  static properties = {
    size: { type: String, reflect: true },
    color: { type: String, reflect: true },
  };

  declare size: 'sm' | 'md' | 'lg';
  declare color: string;

  constructor() {
    super();
    this.size = 'md';
    this.color = 'var(--primary)';
  }

  render() {
    const sizeStyles = {
      sm: 'width: 16px; height: 16px; border-width: 2px;',
      md: 'width: 24px; height: 24px; border-width: 3px;',
      lg: 'width: 32px; height: 32px; border-width: 4px;',
    }[this.size];

    return html`
      <div
        class="kc-spinner kc-spinner--${this.size}"
        role="status"
        aria-label="Laden…"
        style="${sizeStyles} border-color: ${this.color} transparent ${this.color} transparent;"
      ></div>
    `;
  }
}

if (!customElements.get('kc-spinner')) {
  customElements.define('kc-spinner', KcSpinner);
}