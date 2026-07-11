// @ts-nocheck
import { API_BASE } from './config.ts';
import { store } from './store.ts';
import { showModal, hideModal } from './render.js';

let _onLogin = null;

function showGreeting(name) {
  const dropdown = document.getElementById('user-dropdown');
  const trigger = document.getElementById('user-dropdown-trigger');
  if (trigger) trigger.textContent = 'Welkom, ' + name + ' \u25BC';
  if (dropdown) dropdown.style.display = '';
}

function hideGreeting() {
  const dropdown = document.getElementById('user-dropdown');
  const menu = document.getElementById('user-dropdown-menu');
  if (menu) menu.classList.remove('open');
  if (dropdown) dropdown.style.display = 'none';
}

function toggleDropdown(e) {
  e.stopPropagation();
  const menu = document.getElementById('user-dropdown-menu');
  if (menu) menu.classList.toggle('open');
}

function closeDropdown(e) {
  const menu = document.getElementById('user-dropdown-menu');
  const trigger = document.getElementById('user-dropdown-trigger');
  if (menu && !menu.contains(e.target) && e.target !== trigger) {
    menu.classList.remove('open');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const trigger = document.getElementById('user-dropdown-trigger');
  if (trigger) trigger.addEventListener('click', toggleDropdown);
  document.addEventListener('click', closeDropdown);
});

export function setOnLogin(cb) {
  _onLogin = cb;
}

export async function login() {
  const name = document.getElementById('login-name').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  if (!name || !password) {
    errorEl.textContent = 'Vul naam en wachtwoord in.';
    errorEl.style.display = 'block';
    return;
  }
  try {
    const res = await fetch(`${API_BASE}/api/login.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, password })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    store.currentUser = data.user;
    store.csrfToken = data.user.csrf_token || null;
    showGreeting(data.user.name);
    hideModal('login-modal');
    if (_onLogin) await _onLogin();
  } catch (e) {
    errorEl.textContent = e.message;
    errorEl.style.display = 'block';
  }
}

export async function logout() {
  const res = await fetch(`${API_BASE}/api/logout.php`, { method: 'POST' });
  const data = await res.json();
  if (!data.ok) return;
  store.currentUser = null;
  store.csrfToken = null;
  hideGreeting();
  document.getElementById('login-password').value = '';
  document.getElementById('login-error').style.display = 'none';
  showModal('login-modal');
  document.getElementById('login-name').focus();
}

export async function checkAuth() {
  if (store.currentUser) return;
  document.getElementById('loading')?.classList.add('hidden');
  try {
    const res = await fetch(`${API_BASE}/api/me.php`);
    if (!res.ok) { showModal('login-modal'); if (!store.currentUser) document.getElementById('login-name')?.focus(); return; }
    const data = await res.json();
    if (!data.ok || !data.user) { showModal('login-modal'); if (!store.currentUser) document.getElementById('login-name')?.focus(); return; }
    store.currentUser = data.user;
    store.csrfToken = data.user.csrf_token || null;
    showGreeting(data.user.name);
    hideModal('login-modal');
    if (_onLogin) await _onLogin();
  } catch {
    showModal('login-modal');
  }
}
