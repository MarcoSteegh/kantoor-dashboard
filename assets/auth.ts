import { API_BASE } from './config.ts';
import { store, User } from './store.ts';
import { showModal, hideModal } from './modal.ts';
import { showHealthButton } from './health.ts';

interface SessionApiUser {
  id: number;
  name: string;
  role: string;
  csrf_token?: string;
}

let _onLogin: (() => Promise<void>) | null = null;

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

export async function login(): Promise<void> {
  const name = (document.getElementById('login-name') as HTMLInputElement | null)?.value.trim();
  const password = (document.getElementById('login-password') as HTMLInputElement | null)?.value;
  const errorEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn') as HTMLButtonElement | null;
  if (!name || !password) {
    if (errorEl) { errorEl.textContent = 'Vul naam en wachtwoord in.'; errorEl.style.display = 'block'; }
    return;
  }
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/api/login.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password })
    });
    const data = await res.json() as { ok: boolean; error?: string; user?: SessionApiUser };
    if (!data.ok) throw new Error(data.error);
    store.currentUser = data.user ? ({ id: data.user.id, name: data.user.name, role: data.user.role } as User) : null;
    store.csrfToken = data.user?.csrf_token || null;
    showGreeting(data.user!.name);
    hideModal('login-modal');
    if (_onLogin) await _onLogin();
  } catch (e: unknown) {
    if (errorEl) { errorEl.textContent = e instanceof Error ? e.message : String(e); errorEl.style.display = 'block'; }
  } finally {
    if (btn) btn.disabled = false;
  }
}

export async function logout(): Promise<void> {
  const res = await fetch(`${API_BASE}/api/logout.php`, { method: 'POST' });
  const data = await res.json() as { ok: boolean };
  if (!data.ok) return;
  store.currentUser = null;
  store.csrfToken = null;
  hideGreeting();
  showHealthButton();
  const passEl = document.getElementById('login-password') as HTMLInputElement | null;
  if (passEl) passEl.value = '';
  const errorEl = document.getElementById('login-error');
  if (errorEl) errorEl.style.display = 'none';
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
    if (_onLogin) await _onLogin();
  } catch {
    showModal('login-modal');
  }
}
