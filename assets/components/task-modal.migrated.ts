import { LitElement, html } from 'lit';
import '../components/ui/index.ts';

export class TaskModalMigrated extends LitElement {
  static properties = {
    open: { type: Boolean },
    title: { type: String },
    priority: { type: String },
  };
  declare open: boolean;
  declare title: string;
  declare priority: string;

  render() {
    if (!this.open) return null;
    return html`
      <kc-modal open=${this.open} title=${this.title} size="lg" @kc-close=${() => this.open = false}>
        <div slot="body">
          <kc-input label="Titel" value="" hint="Titel van de taak"></kc-input>
          <kc-select label="Prioriteit" value=${this.priority || ''}>
            <option value="low">Laag</option>
            <option value="medium">Medium</option>
            <option value="high">Hoog</option>
          </kc-select>
          <kc-textarea label="Beschrijving" rows="4"></kc-textarea>
        </div>
        <div slot="footer">
          <kc-button variant="secondary" @click=${() => this.open = false}>Annuleren</kc-button>
          <kc-button variant="primary" @click=${() => this.dispatchEvent(new CustomEvent('save'))}>Opslaan</kc-button>
        </div>
      </kc-modal>
    `;
  }
}

customElements.define('task-modal-migrated', TaskModalMigrated);
