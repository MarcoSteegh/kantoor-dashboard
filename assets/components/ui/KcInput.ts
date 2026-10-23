import { LitElement, html } from 'lit';

export type InputType = 'text' | 'email' | 'password' | 'number' | 'date' | 'search' | 'tel' | 'url';

export interface KcInputProps {
  type?: InputType;
  label?: string;
  placeholder?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  readonly?: boolean;
  maxlength?: number;
  minlength?: number;
  pattern?: string;
  inputmode?: 'text' | 'numeric' | 'decimal' | 'email' | 'tel' | 'search';
  value?: string;
  name?: string;
  autocomplete?: string;
  fullWidth?: boolean;
}

export class KcInput extends LitElement {
  static properties = {
    type: { type: String, reflect: true },
    label: { type: String },
    placeholder: { type: String },
    error: { type: String, reflect: true },
    hint: { type: String },
    disabled: { type: Boolean, reflect: true },
    required: { type: Boolean, reflect: true },
    readonly: { type: Boolean, reflect: true },
    maxlength: { type: Number, reflect: true },
    minlength: { type: Number, reflect: true },
    pattern: { type: String },
    inputmode: { type: String, reflect: true },
    value: { type: String },
    name: { type: String },
    autocomplete: { type: String, reflect: true },
    fullWidth: { type: Boolean, reflect: true },
  };

  declare type: InputType;
  declare label: string | undefined;
  declare placeholder: string;
  declare error: string | undefined;
  declare hint: string | undefined;
  declare disabled: boolean;
  declare required: boolean;
  declare readonly: boolean;
  declare maxlength: number | undefined;
  declare minlength: number | undefined;
  declare pattern: string | undefined;
  declare inputmode: string | undefined;
  declare value: string;
  declare name: string | undefined;
  declare autocomplete: string | undefined;
  declare fullWidth: boolean;

  constructor() {
    super();
    this.type = 'text';
    this.placeholder = '';
    this.disabled = false;
    this.required = false;
    this.readonly = false;
    this.value = '';
    this.fullWidth = false;
  }

  render() {
    return html`
      <div class="kc-form-field kc-form-field--${this.error ? 'error' : 'default'}">
        ${this.label
          ? html`<label class="kc-label" for="kc-input-${this.name || this.label}">
              ${this.label}
              ${this.required ? html`<span class="kc-label-required" aria-hidden="true">*</span>` : ''}
            </label>`
          : ''}
        <input
          id="kc-input-${this.name || this.label || 'unnamed'}"
          class="kc-input kc-input--${this.type} ${this.error ? 'kc-input--error' : ''}"
          type="${this.type}"
          placeholder="${this.placeholder}"
          ?disabled=${this.disabled}
          ?required=${this.required}
          ?readonly=${this.readonly}
          ?maxlength=${this.maxlength !== undefined}
          maxlength="${this.maxlength ?? ''}"
          ?minlength=${this.minlength !== undefined}
          minlength="${this.minlength ?? ''}"
          pattern="${this.pattern ?? ''}"
          inputmode="${this.inputmode ?? ''}"
          value="${this.value}"
          name="${this.name ?? ''}"
          autocomplete="${this.autocomplete ?? ''}"
          ?fullwidth=${this.fullWidth}
          @input=${this._onInput}
          @change=${this._onChange}
          @blur=${this._onBlur}
          @focus=${this._onFocus}
        />
        ${this.error ? html`<span class="kc-error" aria-live="polite">${this.error}</span>` : ''}
        ${this.hint && !this.error ? html`<span class="kc-hint">${this.hint}</span>` : ''}
      </div>
    `;
  }

  private _onInput(e: Event) {
    const target = e.target as HTMLInputElement;
    this.value = target.value;
    this.dispatchEvent(
      new CustomEvent('kc-input', {
        detail: { value: target.value },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _onChange(e: Event) {
    const target = e.target as HTMLInputElement;
    this.dispatchEvent(
      new CustomEvent('kc-change', {
        detail: { value: target.value },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _onBlur(e: FocusEvent) {
    this.dispatchEvent(
      new CustomEvent('kc-blur', {
        detail: { value: (e.target as HTMLInputElement).value },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _onFocus(e: FocusEvent) {
    this.dispatchEvent(
      new CustomEvent('kc-focus', {
        detail: { value: (e.target as HTMLInputElement).value },
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get('kc-input')) {
  customElements.define('kc-input', KcInput);
}