import { API_BASE } from './config.ts';
import { store, User } from './store.ts';
import { showModal, hideModal } from './modal.ts';
import { showHealthButton } from './health.ts';
import QRCode from 'qrcode';

interface SessionApiUser {
  id: number;
  name: string;
  role: string;
  csrf_token?: string;
}

interface LoginResponse {
  ok: boolean;
  error?: string;
  user?: SessionApiUser;
  mfaRequired?: boolean;
  mfaToken?: string;
  enrollRequired?: boolean;
  secret?: string;
  otpauthUri?: string;
  account?: string;
}

let _onLogin: (() => Promise<void>) | null = null;

// MFA-stap (verplicht voor alle rollen)
let _mfaToken = '';
let _mfaEnroll = false;

function showGreeting(name: string): void {
  const dropdown = document.getElementById('user-dropdown');
  const trigger = document.getElementById('user-dropdown-trigger');
  if (trigger) trigger.textContent = 'Welkom, ' + name + ' \u25BC';
  if (dropdown) dropdown.style.display = '';
}

function hideGreeting(): void {
  const dropdown = document.getElementById('user-dropdown');
  const menu = document.getElementById('user-dropdown-menu');
  if (menu) menu.classList.remove('open');
  if (dropdown) dropdown.style.display = 'none';
}

function toggleDropdown(e: Event): void {
  e.stopPropagation();
  const menu = document.getElementById('user-dropdown-menu');
  if (menu) menu.classList.toggle('open');
}

function closeDropdown(e: MouseEvent): void {
  const menu = document.getElementById('user-dropdown-menu');
  const trigger = document.getElementById('user-dropdown-trigger');
  if (menu && !menu.contains(e.target as Node) && e.target !== trigger) {
    menu.classList.remove('open');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const trigger = document.getElementById('user-dropdown-trigger');
  if (trigger) trigger.addEventListener('click', toggleDropdown);
  document.addEventListener('click', closeDropdown);
});

export function setOnLogin(cb: () => Promise<void>): void {
  _onLogin = cb;
}

function setError(el: HTMLElement | null, message: string): void {
  if (!el) return;
  el.textContent = message;
  el.style.display = 'block';
}

async function renderMfaQr(uri: string, secret: string): Promise<void> {
  const enroll = document.getElementById('login-mfa-enroll');
  const canvas = document.getElementById('mfa-qr') as HTMLCanvasElement | null;
  const secretEl = document.getElementById('mfa-secret');
  if (!enroll) return;
  enroll.style.display = 'block';
  if (secretEl) secretEl.textContent = secret;
  if (canvas) {
    try {
      await QRCode.toCanvas(canvas, uri, { width: 220, margin: 1 });
    } catch {
      canvas.style.display = 'none';
    }
  }
}

function showMfaStep(data: LoginResponse): void {
  _mfaToken = data.mfaToken || '';
  _mfaEnroll = !!data.enrollRequired;
  const enroll = document.getElementById('login-mfa-enroll');
  if (enroll) enroll.style.display = 'none';
  const mfaStep = document.getElementById('login-mfa');
  if (mfaStep) mfaStep.style.display = 'block';
  // Verberg de naam/wachtwoord-velden (directe kinderen van het formulier).
  document.querySelectorAll<HTMLElement>('#login-form > .form-group').forEach(el => { el.style.display = 'none'; });
  document.querySelectorAll<HTMLElement>('#login-form > .actions').forEach(el => { el.style.display = 'none'; });

  const codeEl = document.getElementById('login-mfa-code') as HTMLInputElement | null;
  const errEl = document.getElementById('login-mfa-error');
  if (errEl) errEl.style.display = 'none';
  if (codeEl) { codeEl.value = ''; codeEl.focus(); }

  if (_mfaEnroll && data.secret && data.otpauthUri) {
    void renderMfaQr(data.otpauthUri, data.secret);
  }
}

function hideMfaStep(): void {
  const mfaStep = document.getElementById('login-mfa');
  const enroll = document.getElementById('login-mfa-enroll');
  if (mfaStep) mfaStep.style.display = 'none';
  if (enroll) enroll.style.display = 'none';
  document.querySelectorAll<HTMLElement>('#login-form > .form-group').forEach(el => { el.style.display = ''; });
  document.querySelectorAll<HTMLElement>('#login-form > .actions').forEach(el => { el.style.display = ''; });
  _mfaToken = '';
  _mfaEnroll = false;
}

export function isMfaStepVisible(): boolean {
  const mfaStep = document.getElementById('login-mfa');
  return !!mfaStep && mfaStep.style.display === 'block';
}

function applyLoginSuccess(data: LoginResponse): void {
  store.currentUser = data.user ? ({ id: data.user.id, name: data.user.name, role: data.user.role } as User) : null;
  store.csrfToken = data.user?.csrf_token || null;
  showGreeting(data.user!.name);
  // Leeg de velden zodat de browser geen 'Wachtwoord opslaan?'-prompt toont.
  const passEl = document.getElementById('login-password') as HTMLInputElement | null;
  if (passEl) passEl.value = '';
  const nameEl = document.getElementById('login-name') as HTMLInputElement | null;
  if (nameEl) nameEl.value = '';
  hideMfaStep();
  hideModal('login-modal');
  if (_onLogin) void _onLogin();
}

export async function login(): Promise<void> {
  const name = (document.getElementById('login-name') as HTMLInputElement | null)?.value.trim();
  const password = (document.getElementById('login-password') as HTMLInputElement | null)?.value;
  const errorEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn') as HTMLButtonElement | null;
  if (!name || !password) {
    setError(errorEl, 'Vul naam en wachtwoord in.');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/login.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password })
    });
    const data = await res.json() as LoginResponse;
    if (!data.ok) throw new Error(data.error);
    if (data.mfaRequired) {
      if (errorEl) errorEl.style.display = 'none';
      showMfaStep(data);
      return;
    }
    applyLoginSuccess(data);
  } catch (e: unknown) {
    setError(errorEl, e instanceof Error ? e.message : String(e));
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function submitMfa(): Promise<void> {
  const code = (document.getElementById('login-mfa-code') as HTMLInputElement | null)?.value.trim() || '';
  const errorEl = document.getElementById('login-mfa-error');
  const btn = document.getElementById('login-mfa-btn') as HTMLButtonElement | null;
  if (code === '') {
    setError(errorEl, 'Vul de 6-cijferige code in.');
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/login.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mfa', mfaToken: _mfaToken, code })
    });
    const data = await res.json() as LoginResponse;
    if (!data.ok) throw new Error(data.error);
    applyLoginSuccess(data);
  } catch (e: unknown) {
    setError(errorEl, e instanceof Error ? e.message : String(e));
  } finally {
    if (btn) btn.disabled = false;
  }
}

export function cancelMfa(): void {
  hideMfaStep();
  const errEl = document.getElementById('login-mfa-error');
  if (errEl) errEl.style.display = 'none';
  (document.getElementById('login-password') as HTMLInputElement | null)?.focus();
}

export async function logout(): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/logout.php`, { method: 'POST' });
    const data = await res.json() as { ok: boolean };
    if (data.ok === false) return;
  } catch {
    // Server onbereikbaar/niet-JSON: sessie aan de client-kant toch opschonen.
  }
  store.currentUser = null;
  store.csrfToken = null;
  hideGreeting();
  showHealthButton();
  const passEl = document.getElementById('login-password') as HTMLInputElement | null;
  if (passEl) passEl.value = '';
  const errorEl = document.getElementById('login-error');
  if (errorEl) errorEl.style.display = 'none';
  hideMfaStep();
  showModal('login-modal');
  (document.getElementById('login-name') as HTMLInputElement | null)?.focus();
}

export async function checkAuth(): Promise<void> {
  if (store.currentUser) return;
  document.getElementById('loading')?.classList.add('hidden');
  try {
    const res = await fetch(`${API_BASE}/api/me.php`);
    if (!res.ok) { showModal('login-modal'); if (!store.currentUser) (document.getElementById('login-name') as HTMLInputElement | null)?.focus(); return; }
    const data = await res.json() as { ok: boolean; user?: SessionApiUser };
    if (!data.ok || !data.user) { showModal('login-modal'); if (!store.currentUser) (document.getElementById('login-name') as HTMLInputElement | null)?.focus(); return; }
    store.currentUser = { id: data.user.id, name: data.user.name, role: data.user.role } as User;
    store.csrfToken = data.user.csrf_token || null;
    showGreeting(data.user.name);
    hideModal('login-modal');
    if (_onLogin) void _onLogin();
  } catch {
    showModal('login-modal');
  }
}
