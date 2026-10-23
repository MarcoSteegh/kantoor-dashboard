import { LitElement, html } from 'lit';

export interface KcTextareaProps {
  label?: string;
  placeholder?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  readonly?: boolean;
  rows?: number;
  resize?: 'none' | 'vertical' | 'horizontal' | 'both';
  maxlength?: number;
  minlength?: number;
  value?: string;
  name?: string;
  autocomplete?: string;
  fullWidth?: boolean;
}

export class KcTextarea extends LitElement {
  static properties = {
    label: { type: String },
    placeholder: { type: String },
    error: { type: String, reflect: true },
    hint: { type: String },
    disabled: { type: Boolean, reflect: true },
    required: { type: Boolean, reflect: true },
    readonly: { type: Boolean, reflect: true },
    rows: { type: Number, reflect: true },
    resize: { type: String, reflect: true },
    maxlength: { type: Number, reflect: true },
    minlength: { type: Number, reflect: true },
    value: { type: String },
    name: { type: String },
    autocomplete: { type: String, reflect: true },
    fullWidth: { type: Boolean, reflect: true },
  };

  declare label: string | undefined;
  declare placeholder: string;
  declare error: string | undefined;
  declare hint: string | undefined;
  declare disabled: boolean;
  declare required: boolean;
  declare readonly: boolean;
  declare rows: number;
  declare resize: string;
  declare maxlength: number | undefined;
  declare minlength: number | undefined;
  declare value: string;
  declare name: string | undefined;
  declare autocomplete: string | undefined;
  declare fullWidth: boolean;

  constructor() {
    super();
    this.placeholder = '';
    this.disabled = false;
    this.required = false;
    this.readonly = false;
    this.rows = 3;
    this.resize = 'vertical';
    this.value = '';
    this.fullWidth = false;
  }

  render() {
    return html`
      <div class="kc-form-field kc-form-field--${this.error ? 'error' : 'default'}">
        ${this.label
          ? html`<label class="kc-label" for="kc-textarea-${this.name || this.label}">
              ${this.label}
              ${this.required ? html`<span class="kc-label-required" aria-hidden="true">*</span>` : ''}
            </label>`
          : ''}
        <textarea
          id="kc-textarea-${this.name || this.label || 'unnamed'}"
          class="kc-textarea ${this.error ? 'kc-textarea--error' : ''}"
          placeholder="${this.placeholder}"
          ?disabled=${this.disabled}
          ?required=${this.required}
          ?readonly=${this.readonly}
          rows="${this.rows}"
          resize="${this.resize}"
          ?maxlength=${this.maxlength !== undefined}
          maxlength="${this.maxlength ?? ''}"
          ?minlength=${this.minlength !== undefined}
          minlength="${this.minlength ?? ''}"
          value="${this.value}"
          name="${this.name ?? ''}"
          autocomplete="${this.autocomplete ?? ''}"
          @input=${this._onInput}
          @change=${this._onChange}
          @blur=${this._onBlur}
          @focus=${this._onFocus}
        ></textarea>
        ${this.error ? html`<span class="kc-error" aria-live="polite">${this.error}</span>` : ''}
        ${this.hint && !this.error ? html`<span class="kc-hint">${this.hint}</span>` : ''}
      </div>
    `;
  }

  private _onInput(e: Event) {
    const target = e.target as HTMLTextAreaElement;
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
    const target = e.target as HTMLTextAreaElement;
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
        detail: { value: (e.target as HTMLTextAreaElement).value },
        bubbles: true,
        composed: true,
      })
    );
  }

  private _onFocus(e: FocusEvent) {
    this.dispatchEvent(
      new CustomEvent('kc-focus', {
        detail: { value: (e.target as HTMLTextAreaElement).value },
        bubbles: true,
        composed: true,
      })
    );
  }
}

if (!customElements.get('kc-textarea')) {
  customElements.define('kc-textarea', KcTextarea);
}