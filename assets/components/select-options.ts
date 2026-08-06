import { LitElement, html } from 'lit';

class KcSelectOptions extends LitElement {
  static properties = {
    options: { type: Array },
    value: { type: String },
    placeholder: { type: String },
  };

  declare options: Array<{ value: string; label: string }>;
  declare value: string;
  declare placeholder: string;

  createRenderRoot() { return this; }

  constructor() {
    super();
    this.options = [];
    this.value = '';
    this.placeholder = '';
  }

  render() {
    return html`
      ${this.placeholder ? html`<option value="">${this.placeholder}</option>` : ''}
      ${this.options.map((o: { value: string; label: string }) => html`
        <option value="${o.value}" ?selected=${this.value === o.value}>${o.label}</option>
      `)}
    `;
  }
}

if (!customElements.get('kc-select-options')) {
  customElements.define('kc-select-options', KcSelectOptions);
}
