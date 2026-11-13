import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { escapeText } from './utils.ts';
import QRCode from 'qrcode';

interface MfaApiResponse {
  ok: boolean;
  error?: string;
  data?: MfaStatus;
}

interface MfaStatus {
  enabled?: boolean;
}

interface MfaGenerateResponse {
  ok: boolean;
  error?: string;
  data?: {
    secret?: string;
    otpauthUri?: string;
    account?: string;
  };
}

let _pendingSecret = '';

async function api<T extends MfaApiResponse | MfaGenerateResponse>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE}/api/mfa.php${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(body && store.csrfToken ? { 'X-CSRF-Token': store.csrfToken } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json() as Promise<T>;
}

function renderEnabled(): void {
  const el = document.getElementById('mfa-settings-status');
  if (!el) return;
  el.innerHTML = `
    <p style="color:var(--success);font-weight:600;margin:0 0 8px">Ingeschakeld</p>
    <button class="cancel" data-on="mfa-disable">Uitschakelen</button>
    <div id="mfa-disable-form" style="display:none;margin-top:8px">
      <div class="form-group"><label for="mfa-disable-code">Vul een code uit je authenticator-app in om 2FA uit te zetten</label>
        <input id="mfa-disable-code" type="text" inputmode="numeric" maxlength="6" placeholder="123456"></div>
      <div id="mfa-disable-error" style="color:var(--error);display:none;margin-bottom:8px"></div>
      <div class="actions">
        <button class="cancel" data-on="mfa-cancel-disable">Annuleren</button>
        <button data-on="mfa-confirm-disable">Bevestig uitschakelen</button>
      </div>
    </div>`;
}

function renderDisabled(): void {
  const el = document.getElementById('mfa-settings-status');
  if (!el) return;
  el.innerHTML = `
    <p style="color:var(--muted);font-size:var(--font-sm);margin:0 0 8px">2FA is nog niet ingeschakeld voor dit account.</p>
    <button data-on="mfa-enable">Inschakelen</button>
    <div id="mfa-enroll-form" style="display:none;margin-top:12px">
      <p style="color:var(--muted);font-size:var(--font-sm);margin:0 0 8px">Scan de QR-code met je authenticator-app of voer de sleutel handmatig in.</p>
      <canvas id="mfa-qr-settings" style="display:block;margin:0 auto 8px"></canvas>
      <div id="mfa-secret-settings" style="text-align:center;font-family:monospace;word-break:break-all;margin:0 0 12px"></div>
      <div class="form-group"><label for="mfa-enroll-code">6-cijferige code</label>
        <input id="mfa-enroll-code" type="text" inputmode="numeric" maxlength="6" placeholder="123456"></div>
      <div id="mfa-enroll-error" style="color:var(--error);display:none;margin-bottom:8px"></div>
      <div class="actions">
        <button class="cancel" data-on="mfa-cancel-enroll">Annuleren</button>
        <button data-on="mfa-activate">Activeren</button>
      </div>
    </div>`;
}

export async function loadMfaSettings(): Promise<void> {
  const el = document.getElementById('mfa-settings-status');
  if (!el) return;
  el.innerHTML = `<div class="loading-state" style="display:flex;justify-content:center;align-items:center;min-height:120px"><kc-spinner size="lg"></kc-spinner></div>`;
  try {
    const data = await api<MfaApiResponse>('');
    if (!data.ok) throw new Error(data.error);
    if (data.data?.enabled) renderEnabled();
    else renderDisabled();
  } catch (e: unknown) {
    el.innerHTML = `<p style="color:var(--error)">${escapeText(e instanceof Error ? e.message : String(e))}</p>`;
  }
}

export async function startMfaEnrollment(): Promise<void> {
  const el = document.getElementById('mfa-settings-status');
  const form = document.getElementById('mfa-enroll-form') as HTMLElement | null;
  if (!el || !form) return;
  const btn = el.querySelector('[data-on="mfa-enable"]') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const data = await api<MfaGenerateResponse>('', { action: 'generate' });
    if (!data.ok) throw new Error(data.error);
    _pendingSecret = data.data?.secret || '';
    form.style.display = 'block';
    const secretEl = document.getElementById('mfa-secret-settings');
    if (secretEl) secretEl.textContent = data.data?.secret || '';
    const canvas = document.getElementById('mfa-qr-settings') as HTMLCanvasElement | null;
    if (canvas && data.data?.otpauthUri) {
      try { await QRCode.toCanvas(canvas, data.data.otpauthUri, { width: 220, margin: 1 }); }
      catch { canvas.style.display = 'none'; }
    }
    const codeEl = document.getElementById('mfa-enroll-code') as HTMLInputElement | null;
    if (codeEl) codeEl.focus();
  } catch (e: unknown) {
    const err = el.querySelector('#mfa-enroll-error') as HTMLElement | null;
    if (err) { err.textContent = e instanceof Error ? e.message : String(e); err.style.display = 'block'; }
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function activateMfa(): Promise<void> {
  const codeEl = document.getElementById('mfa-enroll-code') as HTMLInputElement | null;
  const errEl = document.getElementById('mfa-enroll-error') as HTMLElement | null;
  const code = (codeEl?.value || '').trim();
  if (code === '') { if (errEl) { errEl.textContent = 'Vul de 6-cijferige code in.'; errEl.style.display = 'block'; } return; }
  try {
    const data = await api<MfaApiResponse>('', { action: 'enable', code });
    if (!data.ok) throw new Error(data.error);
    _pendingSecret = '';
    renderEnabled();
  } catch (e: unknown) {
    if (errEl) { errEl.textContent = e instanceof Error ? e.message : String(e); errEl.style.display = 'block'; }
  }
}

export function cancelMfaEnrollment(): void {
  const form = document.getElementById('mfa-enroll-form') as HTMLElement | null;
  if (form) form.style.display = 'none';
  _pendingSecret = '';
  void loadMfaSettings();
}

export function showMfaDisableForm(): void {
  const form = document.getElementById('mfa-disable-form') as HTMLElement | null;
  if (form) form.style.display = 'block';
  (document.getElementById('mfa-disable-code') as HTMLInputElement | null)?.focus();
}

export async function confirmMfaDisable(): Promise<void> {
  const codeEl = document.getElementById('mfa-disable-code') as HTMLInputElement | null;
  const errEl = document.getElementById('mfa-disable-error') as HTMLElement | null;
  const code = (codeEl?.value || '').trim();
  if (code === '') { if (errEl) { errEl.textContent = 'Vul de 6-cijferige code in.'; errEl.style.display = 'block'; } return; }
  try {
    const data = await api<MfaApiResponse>('', { action: 'disable', code });
    if (!data.ok) throw new Error(data.error);
    renderDisabled();
  } catch (e: unknown) {
    if (errEl) { errEl.textContent = e instanceof Error ? e.message : String(e); errEl.style.display = 'block'; }
  }
}
