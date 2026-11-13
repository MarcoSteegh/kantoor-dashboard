import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { escapeText, formatDateTimeNL } from './utils.ts';
import { showModal, hideModal } from './modal.ts';
import { byId } from './dom.ts';
import { apiRequest } from './api.ts';
import { showNotice } from './render.ts';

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
  resolved_at: string | null;
  resolved_by: number | null;
}

interface UsageSummary {
  days: number;
  total: number;
  by_mode: { mode: string; count: number }[];
  by_user: { name: string; count: number }[];
}

interface RequestEndpointStat {
  endpoint: string;
  count: number;
  avg_duration_ms: number;
  max_duration_ms: number;
}

interface RequestSlowestRow {
  endpoint: string;
  method: string;
  status: number;
  duration_ms: number;
  user_name: string | null;
  created_at: string;
}

interface RequestSummary {
  days: number;
  total: number;
  avg_duration_ms: number;
  max_duration_ms: number;
  by_endpoint: RequestEndpointStat[];
  slowest: RequestSlowestRow[];
}

interface HealthAlert {
  severity: 'warning' | 'critical';
  code: string;
  title: string;
  detail: string;
}

interface HealthNotify {
  webhook: boolean;
  email: boolean;
  email_to: string;
  mail_delivery: string;
  notify_recovery: boolean;
  last_notify_at: string | null;
  last_change_at: string | null;
  active: number;
}

interface HealthDeadlineMail {
  enabled: boolean;
  users_with_email: number;
  sent_today: number;
  last_sent: string | null;
}

interface BackupRestoreStatus {
  ran: boolean;
  ok: boolean | null;
  last_run: string | null;
  detail: string | null;
}

interface BackupStatus {
  dir: string;
  exists: boolean;
  latest: string | null;
  latest_age_hours: number | null;
  size: number | null;
  last_failed: boolean;
  last_failed_at: string | null;
  restore: BackupRestoreStatus;
}

interface HealthData {
  version: string;
  php_version: string;
  debug: boolean;
  https: boolean;
  loopback: boolean;
  proxy_headers: boolean;
  proxy_trusted: boolean;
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
  usage: UsageSummary;
  requests: RequestSummary;
  backup: BackupStatus;
  alerts: HealthAlert[];
  notify: HealthNotify;
  deadline_mail?: HealthDeadlineMail;
}

const MODE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  planning: 'Planning',
  dossiers: 'Taken',
  mappenstructuur: 'Mappenstructuur',
  templates: 'Modellenbank',
  credentials: 'Toegang',
};

/** Toon de Status-knop alleen voor beheerders. */
export function showHealthButton(): void {
  const btn = byId<HTMLButtonElement>('health-toggle');
  if (btn) btn.style.display = store.currentUser?.role === 'beheerder' ? '' : 'none';
}

function badge(ok: boolean, label: string): string {
  const color = ok ? 'var(--success)' : 'var(--error)';
  return `<span class="badge" style="background:${color}">${escapeText(label)}</span>`;
}

function formatDuration(ms: number): string {
  if (ms >= 1000) return (ms / 1000).toFixed(1).replace('.', ',') + ' s';
  return String(ms) + ' ms';
}

function renderAlerts(alerts: HealthAlert[]): string {
  if (!alerts.length) {
    return '<div class="health-alerts"><div class="health-alert ok">Geen waarschuwingen.</div></div>';
  }
  const rows = alerts.map(a => {
    const label = a.severity === 'critical' ? 'Kritiek' : 'Waarschuwing';
    return `<div class="health-alert ${a.severity}" role="alert">
      <div class="health-alert-head"><span class="badge" style="background:${a.severity === 'critical' ? 'var(--error)' : 'var(--warning)'}">${label}</span><strong>${escapeText(a.title)}</strong></div>
      <div class="health-alert-detail">${escapeText(a.detail)}</div>
    </div>`;
  }).join('');
  return `<div class="health-alerts">${rows}</div>`;
}

function formatEndpoint(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : path;
}

function formatAgeHours(hours: number | null): string {
  if (hours === null) return 'onbekend';
  if (hours < 1) return 'minder dan een uur geleden';
  if (hours < 24) return `${Math.round(hours)} uur geleden`;
  return `${Math.round(hours / 24)} dag(en) geleden`;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  return `${Math.round(bytes / 1024)} KB`;
}

function restoreBadge(r: BackupRestoreStatus): string {
  if (!r.ran) return badge(false, 'niet uitgevoerd');
  return r.ok ? badge(true, 'geslaagd') : badge(false, 'mislukt');
}

function restoreDetail(r: BackupRestoreStatus): string {
  if (!r.ran) return 'Plan wekelijks via: pwsh scripts\\test_restore.ps1 -Schedule';
  if (r.ok) return 'laatst geslaagd op ' + escapeText(formatDateTimeNL(r.last_run));
  return escapeText(r.detail ?? 'laatste restore-test is mislukt');
}

let lastErrors: HealthErrorRow[] = [];

function errorRow(e: HealthErrorRow): string {
  const resolved = e.resolved_at !== null;
  const status = resolved
    ? '<span class="badge" style="background:var(--success)">Opgelost</span>'
    : '<span class="badge" style="background:var(--muted)">Open</span>';
  const action = resolved
    ? `<button type="button" class="btn-sm" data-error-action="reopen" data-id="${e.id}" title="Opnieuw openen">Heropen</button>`
    : `<button type="button" class="btn-sm" data-error-action="resolve" data-id="${e.id}">Markeer opgelost</button>`;
  const date = formatDateTimeNL(e.created_at);
  return `<tr data-error-id="${e.id}" data-resolved="${resolved ? '1' : '0'}"${resolved ? ' class="health-resolved"' : ''}>`
    + `<td>${escapeText(date)}</td>`
    + `<td>${escapeText(e.context ?? '-')}</td>`
    + `<td class="health-msg" title="${escapeText(e.message)}">${escapeText(e.message)}</td>`
    + `<td>${status}</td>`
    + `<td>${action}</td>`
    + `</tr>`;
}

function renderErrorRows(): void {
  const tbody = byId<HTMLTableSectionElement>('health-error-rows');
  const filter = byId<HTMLSelectElement>('health-error-filter');
  if (!tbody) return;
  const value = filter ? filter.value : 'all';
  const rows = lastErrors.filter(e =>
    value === 'all' || (value === 'resolved' ? e.resolved_at !== null : e.resolved_at === null)
  );
  if (!rows.length) {
    const label = value === 'all' ? 'Geen fouten vastgelegd.' : (value === 'resolved' ? 'Geen opgeloste fouten.' : 'Geen openstaande fouten.');
    tbody.innerHTML = `<tr><td colspan="5" class="health-empty">${escapeText(label)}</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(errorRow).join('');
}

async function setErrorResolved(id: number, action: 'resolve' | 'reopen'): Promise<void> {
  try {
    const res = await apiRequest<{ id: number; resolved: boolean }>('POST', `${API_BASE}/api/errors.php`, { id, action });
    if (!res.data) throw new Error('Geen antwoord');
    showNotice(action === 'resolve' ? 'Foutmelding als opgelost gemarkeerd.' : 'Foutmelding heropend.', 'success');
    await loadHealth();
  } catch (e: unknown) {
    showNotice('Fout bij bijwerken: ' + (e instanceof Error ? e.message : String(e)), 'error');
  }
}

async function sendTestAlert(btn: HTMLButtonElement): Promise<void> {
  btn.disabled = true;
  try {
    const res = await apiRequest<{ channels: Record<string, boolean> }>('POST', `${API_BASE}/api/health-alert-test.php`);
    if (!res.data) throw new Error('Geen antwoord');
    showNotice('Testmelding verstuurd via: ' + Object.keys(res.data.channels).join(', '), 'success');
    await loadHealth();
  } catch (e: unknown) {
    showNotice('Testmelding mislukt: ' + (e instanceof Error ? e.message : String(e)), 'error');
  } finally {
    btn.disabled = false;
  }
}

function attachErrorHandlers(): void {
  const container = byId<HTMLDivElement>('health-content');
  if (!container) return;
  const filter = byId<HTMLSelectElement>('health-error-filter');
  if (filter) filter.addEventListener('change', renderErrorRows);
  if (container.dataset.errorBound === undefined) {
    container.dataset.errorBound = '1';
    container.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      const btn = target.closest('[data-alert-test]') as HTMLElement | null;
      if (btn) {
        void sendTestAlert(btn as HTMLButtonElement);
        return;
      }
      const rowBtn = target.closest('[data-error-action]') as HTMLElement | null;
      if (!rowBtn) return;
      const id = Number(rowBtn.dataset.id || 0);
      const action = rowBtn.dataset.errorAction as 'resolve' | 'reopen' | undefined;
      if (!id || !action) return;
      (rowBtn as HTMLButtonElement).disabled = true;
      void setErrorResolved(id, action);
    });
  }
}

function renderHealth(h: HealthData): void {
  const container = byId<HTMLDivElement>('health-content');
  if (!container) return;

  lastErrors = h.errors.recent;

  const pendingNames = h.db.pending.map(p => `v${p.version} ${escapeText(p.name)}`).join(', ');
  const pendingWarn = h.db.pending.length
    ? `<div class="field-hint warning health-warn">Openstaande migraties: ${pendingNames}. Voer ze uit via /update.php of de deploy-pipeline.</div>`
    : '';
  const envWarn = h.debug
    ? '<div class="field-hint warning health-warn">Let op: debug-modus staat aan. Schakel APP_DEBUG uit in productie.</div>'
    : '';

  const modeRows = h.usage.by_mode.length
    ? h.usage.by_mode.map(m => `<tr><td>${escapeText(MODE_LABELS[m.mode] ?? m.mode)}</td><td>${m.count}</td></tr>`).join('')
    : '<tr><td colspan="2" class="health-empty">Nog geen bezoeken geregistreerd.</td></tr>';
  const userRows = h.usage.by_user.length
    ? h.usage.by_user.map(u => `<tr><td>${escapeText(u.name)}</td><td>${u.count}</td></tr>`).join('')
    : '<tr><td colspan="2" class="health-empty">Nog geen bezoeken geregistreerd.</td></tr>';

  const endpointRows = h.requests.by_endpoint.length
    ? h.requests.by_endpoint.map(e =>
      `<tr><td class="health-msg" title="${escapeText(e.endpoint)}">${escapeText(formatEndpoint(e.endpoint))}</td>`
      + `<td>${e.count}</td><td>${formatDuration(e.avg_duration_ms)}</td><td>${formatDuration(e.max_duration_ms)}</td></tr>`
    ).join('')
    : '<tr><td colspan="4" class="health-empty">Nog geen API-verzoeken geregistreerd.</td></tr>';
  const slowestRows = h.requests.slowest.length
    ? h.requests.slowest.map(s =>
      `<tr><td class="health-msg" title="${escapeText(s.endpoint)}">${escapeText(formatEndpoint(s.endpoint))}</td>`
      + `<td>${formatDuration(s.duration_ms)}</td><td>${s.status}</td><td>${escapeText(s.user_name ?? '-')}</td></tr>`
    ).join('')
    : '<tr><td colspan="4" class="health-empty">Geen verzoeken om te tonen.</td></tr>';

  const b = h.backup;
  const backupLatest = b.latest
    ? `${escapeText(b.latest)}<br><span style="color:var(--muted)">${formatAgeHours(b.latest_age_hours)} · ${formatBytes(b.size)}</span>`
    : '—';
  const backupFailed = b.last_failed
    ? `<span style="color:var(--error)">${escapeText(formatDateTimeNL(b.last_failed_at))}</span>`
    : 'geen';

  const n: HealthNotify = h.notify ?? {
    webhook: false, email: false, email_to: '', mail_delivery: 'mail', notify_recovery: true,
    last_notify_at: null, last_change_at: null, active: 0,
  };
  const channels = [];
  if (n.webhook) channels.push('Webhook');
  if (n.email) channels.push('E-mail (' + escapeText(n.email_to) + ' · ' + escapeText(n.mail_delivery === 'smtp' ? 'SMTP' : 'mail()') + ')');
  const channelsText = channels.length
    ? channels.join(' · ')
    : '<span style="color:var(--error)">geen kanaal geconfigureerd</span>';
  const lastNotify = n.last_notify_at
    ? escapeText(formatDateTimeNL(n.last_notify_at))
    : 'nog nooit';
  const dm = h.deadline_mail ?? { enabled: false, users_with_email: 0, sent_today: 0, last_sent: null };
  const deadlineMailText = dm.enabled
    ? 'aan (' + dm.users_with_email + ' medewerker(s) met e-mail; vandaag ' + dm.sent_today + ' verstuurd)'
    : 'uit';

  container.innerHTML = `
    ${renderAlerts(h.alerts ?? [])}
    <div class="summary-grid">
      <div class="metric"><span>Fouten (24u)</span><strong>${h.errors.last_24h}</strong></div>
      <div class="metric"><span>Fouten (7d)</span><strong>${h.errors.last_7d}</strong></div>
      <div class="metric"><span>Actieve sessies</span><strong>${h.active_sessions}</strong></div>
      <div class="metric"><span>Modulebezoeken (7d)</span><strong>${h.usage.total}</strong></div>
      <div class="metric"><span>API-verzoeken (24u)</span><strong>${h.requests.total}</strong></div>
    </div>
    <div class="health-grid">
      <div class="dash-card">
        <h3>Systeem</h3>
        <dl class="health-kv">
          <dt>Versie</dt><dd>${escapeText(h.version)} · PHP ${escapeText(h.php_version)}</dd>
          <dt>Database</dt><dd>${badge(h.db.ok, h.db.ok ? 'bereikbaar' : 'niet bereikbaar')}</dd>
          <dt>Migraties</dt><dd>${badge(h.db.up_to_date, h.db.up_to_date ? 'up-to-date' : 'in behandeling')} <span style="color:var(--muted)">${h.db.schema_version}/${h.db.expected_version}</span></dd>
          <dt>Credentials-key</dt><dd>${badge(h.credential_key_set, h.credential_key_set ? 'ingesteld' : 'ontbreekt')}</dd>
          <dt>Laatste activiteit</dt><dd>${escapeText(formatDateTimeNL(h.last_activity ?? null) === 'geen datum' ? 'onbekend' : formatDateTimeNL(h.last_activity ?? null))}</dd>
        </dl>
        ${envWarn}
      </div>
      <div class="dash-card">
        <h3>Gebruik (${h.usage.days}d)</h3>
        <div class="health-usage">
          <table class="audit-table">
            <thead><tr><th>Module</th><th>Bezoeken</th></tr></thead>
            <tbody>${modeRows}</tbody>
          </table>
          <table class="audit-table">
            <thead><tr><th>Medewerker</th><th>Bezoeken</th></tr></thead>
            <tbody>${userRows}</tbody>
          </table>
        </div>
      </div>
      <div class="dash-card health-requests-card">
        <h3>Verzoeken (${h.requests.days}d)</h3>
        <dl class="health-kv">
          <dt>Gemiddeld</dt><dd>${formatDuration(h.requests.avg_duration_ms)}</dd>
          <dt>Traagst</dt><dd>${formatDuration(h.requests.max_duration_ms)}</dd>
        </dl>
        <div class="health-usage">
          <table class="audit-table health-req-table">
            <thead><tr><th>Endpoint</th><th>Verz.</th><th>Gem.</th><th>Max</th></tr></thead>
            <tbody id="health-request-rows">${endpointRows}</tbody>
          </table>
          <table class="audit-table health-req-table">
            <thead><tr><th>Traagste</th><th>Duur</th><th>Status</th><th>Wie</th></tr></thead>
            <tbody>${slowestRows}</tbody>
          </table>
        </div>
      </div>
      <div class="dash-card">
        <h3>Back-ups</h3>
        <dl class="health-kv">
          <dt>Status</dt><dd>${badge(b.exists, b.exists ? 'aanwezig' : 'ontbreekt')}</dd>
          <dt>Laatste back-up</dt><dd>${backupLatest}</dd>
          <dt>Laatste poging mislukt</dt><dd>${backupFailed}</dd>
          <dt>Restore-test</dt><dd>${restoreBadge(b.restore)}<br><span style="color:var(--muted)">${restoreDetail(b.restore)}</span></dd>
        </dl>
      </div>
      <div class="dash-card">
        <h3>Meldingen</h3>
        <dl class="health-kv">
          <dt>Kanalen</dt><dd>${channelsText}</dd>
          <dt>Herstel-meldingen</dt><dd>${n.notify_recovery ? 'aan' : 'uit'}</dd>
          <dt>Actieve alerts</dt><dd>${n.active}</dd>
          <dt>Deadline-mail</dt><dd>${deadlineMailText}</dd>
          <dt>Laatst gemeld</dt><dd>${lastNotify}</dd>
        </dl>
        <p style="margin:8px 0;color:var(--muted);font-size:var(--font-sm)">Geplande controle in Taakplanner: <code>php api/alert-cron.php</code> (elke 10 min). Meldingen gaan alleen bij statusverandering; deadline-mails via <code>DEADLINE_EMAIL_ENABLED</code> in .env, max 1x per dag per medewerker.</p>
        <button type="button" class="btn-sm" data-alert-test>Testmelding sturen</button>
      </div>
    </div>
    ${pendingWarn}
    <div class="health-section-title">
      <h3>Recente fouten</h3>
      <label class="health-filter" for="health-error-filter">Toon
        <select id="health-error-filter">
          <option value="all">Alle</option>
          <option value="open">Openstaand</option>
          <option value="resolved">Opgelost</option>
        </select>
      </label>
    </div>
    <table class="audit-table">
      <thead><tr><th>Datum</th><th>Bron</th><th>Melding</th><th>Status</th><th></th></tr></thead>
      <tbody id="health-error-rows"></tbody>
    </table>`;
  attachErrorHandlers();
  renderErrorRows();
}

export async function loadHealth(): Promise<void> {
  const container = byId<HTMLDivElement>('health-content');
  if (!container) return;
  // Behoud de scrollpositie: het herladen vervangt de hele inhoud, anders
  // springt de modal na elke mutatie (bv. "Markeer opgelost") naar boven.
  const scrollTop = container.scrollTop;
  container.innerHTML = `<div class="loading-state" style="display:flex;justify-content:center;align-items:center;min-height:120px"><kc-spinner size="lg"></kc-spinner></div>`;
  try {
    const res = await fetch(`${API_BASE}/api/health.php`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Ophalen mislukt');
    renderHealth(data.data as HealthData);
    container.scrollTop = scrollTop;
  } catch (e: unknown) {
    container.innerHTML = '<p>Fout bij laden: ' + escapeText(e instanceof Error ? e.message : String(e)) + '</p>';
  }
}

export function openHealthModal(): void {
  showModal('health-modal');
  void loadHealth();
}

export function closeHealthModal(): void { hideModal('health-modal'); }
