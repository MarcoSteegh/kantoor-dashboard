let currentUser = null;

async function login() {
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
    currentUser = data.user;
    csrfToken = data.user.csrf_token || null;
    document.getElementById('logout-btn').style.display = '';
    hideModal('login-modal');
    await refreshAll();
  } catch (e) {
    errorEl.textContent = e.message;
    errorEl.style.display = 'block';
  }
}

async function logout() {
  const res = await fetch(`${API_BASE}/api/logout.php`, { method: 'POST' });
  const data = await res.json();
  if (!data.ok) return;
  currentUser = null;
  csrfToken = null;
  document.getElementById('logout-btn').style.display = 'none';
  document.getElementById('login-password').value = '';
  document.getElementById('login-error').style.display = 'none';
  showModal('login-modal');
  document.getElementById('login-name').focus();
}

async function checkAuth() {
  if (currentUser) return;
  document.getElementById('loading')?.classList.add('hidden');
  try {
    const res = await fetch(`${API_BASE}/api/me.php`);
    if (!res.ok) { showModal('login-modal'); if (!currentUser) document.getElementById('login-name')?.focus(); return; }
    const data = await res.json();
    if (!data.ok || !data.user) { showModal('login-modal'); if (!currentUser) document.getElementById('login-name')?.focus(); return; }
    currentUser = data.user;
    csrfToken = data.user.csrf_token || null;
    document.getElementById('logout-btn').style.display = '';
    hideModal('login-modal');
    await refreshAll();
  } catch (e) {
    showModal('login-modal');
  }
}
