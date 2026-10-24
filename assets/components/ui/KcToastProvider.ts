import { LitElement, html } from 'lit';

/**
 * KcToastProvider — rendert de toast container en maakt de ToastController
 * beschikbaar via `useToast()` in alle child componenten.
 *
 * Plaats dit eenmaal in je root component (bijv. app.ts) rondom je content:
 *
 *   <kc-toast-provider>
 *     <router-outlet></router-outlet>
 *   </kc-toast-provider>
 *
 * Gebruik in child componenten:
 *   import { useToast } from './components/ui/toast-context.ts';
 *   const toast = useToast();
 *   toast.show({ message: 'Opgeslagen', type: 'success' });
 */
export class KcToastProvider extends LitElement {
  render() {
    return html`
      <kc-toast-container position="bottom-right"></kc-toast-container>
      <slot></slot>
    `;
  }
}

if (!customElements.get('kc-toast-provider')) {
  customElements.define('kc-toast-provider', KcToastProvider);
}