import { LitElement, html } from 'lit';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface KcSelectProps {
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  emptyOption?: { value: string; label: string };
  error?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  value?: string;
  name?: string;
  fullWidth?: boolean;
}

export class KcSelect extends LitElement {
  static properties = {
    options: { type: Array },
    label: { type: String },
    placeholder: { type: String },
    emptyOption: { type: Object },
    error: { type: String, reflect: true },
    hint: { type: String },
    disabled: { type: Boolean, reflect: true },
    required: { type: Boolean, reflect: true },
    value: { type: String },
    name: { type: String },
    fullWidth: { type: Boolean, reflect: true },
  };

  declare options: SelectOption[];
  declare label: string | undefined;
  declare placeholder: string;
  declare emptyOption: { value: string; label: string } | undefined;
  declare error: string | undefined;
  declare hint: string | undefined;
  declare disabled: boolean;
  declare required: boolean;
  declare value: string;
  declare name: string | undefined;
  declare fullWidth: boolean;

  constructor() {
    super();
    this.options = [];
    this.placeholder = '';
    this.disabled = false;
    this.required = false;
    this.value = '';
    this.fullWidth = false;
  }

  render() {
    return html`
      <div class="kc-form-field kc-form-field--${this.error ? 'error' : 'default'}">
        ${this.label
          ? html`<label class="kc-label" for="kc-select-${this.name || this.label}">
              ${this.label}
              ${this.required ? html`<span class="kc-label-required" aria-hidden="true">*</span>` : ''}
            </label>`
          : ''}
        <select
          id="kc-select-${this.name || this.label || 'unnamed'}"
          class="kc-select ${this.error ? 'kc-select--error' : ''}"
          ?disabled=${this.disabled}
          ?required=${this.required}
          value="${this.value}"
          name="${this.name ?? ''}"
          @change=${this._onChange}
        >
          ${this.emptyOption
            ? html`<option value="${this.emptyOption.value}">${this.emptyOption.label}</option>`
            : ''}
          ${this.options.map(
            (opt) => html`
              <option value="${opt.value}" ?disabled=${opt.disabled}>
                ${opt.label}
              </option>
            `
          )}
        </select>
        ${this.error ? html`<span class="kc-error" aria-live="polite">${this.error}</span>` : ''}
        ${this.hint && !this.error ? html`<span class="kc-hint">${this.hint}</span>` : ''}
      </div>
    `;
  }

  private _onChange(e: Event) {
    const target = e.target as HTMLSelectElement;
    this.value = target.value;
    this.dispatchEvent(
      new CustomEvent('kc-select', {
        detail: { value: target.value },
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get('kc-select')) {
  customElements.define('kc-select', KcSelect);
}