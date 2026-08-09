import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { escapeText } from './utils.ts';
import { showModal, hideModal } from './modal.ts';
import { byId } from './dom.ts';

interface HealthPending {
  version: number;
  name: string;
}

interface HealthErrorRow {
  id: number;
  level: string;
  message: string;
  context: string | null;
  user_id: number | null;
  ip_address: string | null;
  created_at: string;
}

interface HealthData {
  version: string;
  php_version: string;
  debug: boolean;
  db: {
    ok: boolean;
    schema_version: number;
    expected_version: number;
    pending: HealthPending[];
    up_to_date: boolean;
  };
  credential_key_set: boolean;
  errors: { last_24h: number; last_7d: number; recent: HealthErrorRow[] };
  active_sessions: number;
  last_activity: string | null;
}

/** Toon de Status-knop alleen voor beheerders. */
export function showHealthButton(): void {
  const btn = byId<HTMLButtonElement>('health-toggle');
  if (btn) btn.style.display = store.currentUser?.role === 'beheerder' ? '' : 'none';
}

function badge(ok: boolean, label: string): string {
  const color = ok ? 'var(--success)' : 'var(--error)';
  return `<span class="badge" style="background:${color}">${escapeText(label)}</span>`;
}

function renderHealth(h: HealthData): void {
  const container = byId<HTMLDivElement>('health-content');
  if (!container) return;

  const pendingNames = h.db.pending.map(p => `v${p.version} ${escapeText(p.name)}`).join(', ');
  const envWarn = h.debug
    ? '<div class="field-hint warning" style="margin-top:6px">Let op: debug-modus staat aan. Schakel APP_DEBUG uit in productie.</div>'
    : '';

  let recentRows = '<tr><td colspan="3" style="color:var(--muted)">Geen fouten vastgelegd.</td></tr>';
  if (h.errors.recent.length) {
    recentRows = h.errors.recent
      .map(e => `<tr><td>${escapeText(String(e.created_at))}</td><td>${escapeText(e.context ?? '-')}</td><td>${escapeText(e.message)}</td></tr>`)
      .join('');
  }

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:var(--space-lg)">
      <div class="dash-card">
        <h3>Status</h3>
        <p style="margin:0">Versie <strong>${escapeText(h.version)}</strong> · PHP ${escapeText(h.php_version)}</p>
        <p style="margin:0">Database: ${badge(h.db.ok, h.db.ok ? 'bereikbaar' : 'niet bereikbaar')}</p>
        <p style="margin:0">Migraties: ${badge(h.db.up_to_date, h.db.up_to_date ? 'up-to-date' : 'in behandeling')} ${h.db.schema_version}/${h.db.expected_version}</p>
        <p style="margin:0">Credentials-key: ${badge(h.credential_key_set, h.credential_key_set ? 'ingesteld' : 'ontbreekt')}</p>
        ${envWarn}
      </div>
      <div class="dash-card">
        <h3>Activiteit</h3>
        <p style="margin:0">Fouten (24u): <strong>${h.errors.last_24h}</strong></p>
        <p style="margin:0">Fouten (7d): <strong>${h.errors.last_7d}</strong></p>
        <p style="margin:0">Actieve sessies: <strong>${h.active_sessions}</strong></p>
        <p style="margin:0">Laatste activiteit: <strong>${escapeText(h.last_activity ?? 'onbekend')}</strong></p>
      </div>
    </div>
    ${h.db.pending.length ? `<div class="field-hint warning" style="margin-top:var(--space-md)">Openstaande migraties: ${pendingNames}. Voer ze uit via /update.php of de deploy-pipeline.</div>` : ''}
    <h3 style="margin:var(--space-xl) 0 var(--space-sm)">Recente fouten</h3>
    <table class="audit-table">
      <thead><tr><th>Datum</th><th>Bron</th><th>Melding</th></tr></thead>
      <tbody>${recentRows}</tbody>
    </table>`;
}

export async function loadHealth(): Promise<void> {
  const container = byId<HTMLDivElement>('health-content');
  if (!container) return;
  container.innerHTML = '<p>Laden...</p>';
  try {
    const res = await fetch(`${API_BASE}/api/health.php`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Ophalen mislukt');
    renderHealth(data.data as HealthData);
  } catch (e: unknown) {
    container.innerHTML = '<p>Fout bij laden: ' + escapeText(e instanceof Error ? e.message : String(e)) + '</p>';
  }
}

export function openHealthModal(): void {
  showModal('health-modal');
  void loadHealth();
}

export function closeHealthModal(): void { hideModal('health-modal'); }
