// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const modalMocks = vi.hoisted(() => ({
  showModal: vi.fn(),
  hideModal: vi.fn(),
}));

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/modal.ts', () => ({
  showModal: modalMocks.showModal,
  hideModal: modalMocks.hideModal,
}));

import { checkAuth, login, logout, setOnLogin } from '../assets/auth.ts';
import { store } from '../assets/store.ts';

function setupDOM() {
  document.body.innerHTML = `
    <div id="loading"></div>
    <div id="login-modal" class="modal" style="display:flex"></div>
    <input id="login-name" value="Marco">
    <input id="login-password" value="SterkWachtwoord1">
    <div id="login-error" style="display:none"></div>
    <div id="user-dropdown" style="display:none"></div>
    <button id="user-dropdown-trigger"></button>
    <div id="user-dropdown-menu" class="open"></div>
  `;
}

describe('auth', () => {
  beforeEach(() => {
    setupDOM();
    store.currentUser = null;
    store.csrfToken = null;
    modalMocks.showModal.mockClear();
    modalMocks.hideModal.mockClear();
    vi.unstubAllGlobals();
    setOnLogin(async () => undefined);
  });

  it('shows validation error when login fields are missing', async () => {
    (document.getElementById('login-name') as HTMLInputElement).value = '';

    await login();

    const errorEl = document.getElementById('login-error') as HTMLDivElement;
    expect(errorEl.textContent).toBe('Vul naam en wachtwoord in.');
    expect(errorEl.style.display).toBe('block');
  });

  it('logs in successfully and updates user state', async () => {
    const onLogin = vi.fn(async () => undefined);
    setOnLogin(onLogin);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({
        ok: true,
        user: { id: 1, name: 'Marco', role: 'beheerder', csrf_token: 'csrf-123' },
      }),
    })));

    await login();

    expect(store.currentUser).toMatchObject({ name: 'Marco', role: 'beheerder' });
    expect(store.csrfToken).toBe('csrf-123');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('login-modal');
    expect(document.getElementById('user-dropdown')?.style.display).toBe('');
    expect(document.getElementById('user-dropdown-trigger')?.textContent).toContain('Marco');
    expect(onLogin).toHaveBeenCalled();
  });

  it('logs out successfully and resets auth state', async () => {
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
    store.csrfToken = 'csrf-123';
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true }),
    })));

    await logout();

    expect(store.currentUser).toBeNull();
    expect(store.csrfToken).toBeNull();
    expect((document.getElementById('login-password') as HTMLInputElement).value).toBe('');
    expect(document.getElementById('login-error')?.style.display).toBe('none');
    expect(modalMocks.showModal).toHaveBeenCalledWith('login-modal');
    expect(document.getElementById('user-dropdown')?.style.display).toBe('none');
    expect(document.getElementById('user-dropdown-menu')?.classList.contains('open')).toBe(false);
  });

  it('shows login modal when checkAuth gets a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));

    await checkAuth();

    expect(document.getElementById('loading')?.classList.contains('hidden')).toBe(true);
    expect(modalMocks.showModal).toHaveBeenCalledWith('login-modal');
  });

  it('hydrates current user from /me and hides the login modal', async () => {
    const onLogin = vi.fn(async () => undefined);
    setOnLogin(onLogin);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        user: { id: 1, name: 'Marco', role: 'beheerder', csrf_token: 'csrf-999' },
      }),
    })));

    await checkAuth();

    expect(store.currentUser).toMatchObject({ name: 'Marco', role: 'beheerder' });
    expect(store.csrfToken).toBe('csrf-999');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('login-modal');
    expect(onLogin).toHaveBeenCalled();
  });
});
