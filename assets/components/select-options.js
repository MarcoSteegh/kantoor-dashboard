// @ts-nocheck
import { LitElement, html } from 'lit';

class KcSelectOptions extends LitElement {
  static properties = {
    options: { type: Array },
    value: { type: String },
    placeholder: { type: String },
  };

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
      ${this.options.map(o => html`
        <option value="${o.value}" ?selected=${this.value === o.value}>${o.label}</option>
      `)}
    `;
  }
}

customElements.define('kc-select-options', KcSelectOptions);
