import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { apiRequest } from './api.ts';

let lastKey = '';
let lastAt = 0;

/**
 * Registreer een modulebezoek (fire-and-forget). Wordt aangeroepen bij
 * tab- en moduswisselingen; faalt geruisloos en telt niet mee voor de
 * per-gebruiker rate limit (serverkant uitgezonderd). Dubbele events
 * binnen 5 seconden voor dezelfde module worden onderdrukt, zodat de
 * initiële switchMode→switchTab-cascade niet dubbel logt.
 */
export function trackUsage(mode: string, viewId?: string): void {
  if (!store.currentUser) return;
  const key = `${mode}:${viewId ?? mode}`;
  const now = Date.now();
  if (key === lastKey && now - lastAt < 5000) return;
  lastKey = key;
  lastAt = now;
  void apiRequest('POST', `${API_BASE}/api/usage.php`, { mode, view_id: viewId ?? mode }, 0).catch(() => {
    // Tracking is best-effort: een mislukte log geen zichtbare fout maken.
  });
}
