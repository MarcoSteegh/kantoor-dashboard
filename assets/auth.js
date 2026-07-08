import { API_BASE } from './config.js';
import { store } from './store.js';
import { showModal, hideModal } from './render.js';

let _onLogin = null;

function showGreeting(name) {
  const el = document.getElementById('user-greeting');
  if (el) { el.textContent = 'Welkom, ' + name; el.style.display = ''; }
}

function hideGreeting() {
  const el = document.getElementById('user-greeting');
  if (el) { el.style.display = 'none'; el.textContent = ''; }
}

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
    document.getElementById('logout-btn').style.display = '';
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
  document.getElementById('logout-btn').style.display = 'none';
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
    document.getElementById('logout-btn').style.display = '';
    hideModal('login-modal');
    if (_onLogin) await _onLogin();
  } catch (e) {
    showModal('login-modal');
  }
}
