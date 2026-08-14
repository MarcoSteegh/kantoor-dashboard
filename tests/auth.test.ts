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

import { checkAuth, login, logout, setOnLogin, submitMfa, cancelMfa, isMfaStepVisible } from '../assets/auth.ts';
import { store } from '../assets/store.ts';

function setupDOM() {
  document.body.innerHTML = `
    <div id="loading"></div>
    <div id="login-modal" class="modal" style="display:flex">
      <form id="login-form">
        <div class="form-group"><input id="login-name" value="Marco"></div>
        <div class="form-group"><input id="login-password" value="SterkWachtwoord1"></div>
        <div id="login-error" style="display:none"></div>
        <div class="actions"><button id="login-btn"></button></div>
        <div id="login-mfa" style="display:none">
          <div id="login-mfa-enroll" style="display:none"><canvas id="mfa-qr"></canvas><div id="mfa-secret"></div></div>
          <input id="login-mfa-code">
          <div id="login-mfa-error" style="display:none"></div>
          <button id="login-mfa-btn"></button>
        </div>
      </form>
    </div>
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

  it('shows the 2FA step when login requires MFA', async () => {
    const onLogin = vi.fn(async () => undefined);
    setOnLogin(onLogin);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({
        ok: true,
        mfaRequired: true,
        mfaToken: 'token-abc',
        enrollRequired: false,
      }),
    })));

    await login();

    expect(store.currentUser).toBeNull();
    expect(onLogin).not.toHaveBeenCalled();
    expect(modalMocks.hideModal).not.toHaveBeenCalled();
    expect(isMfaStepVisible()).toBe(true);
    // Naam/wachtwoord zijn verborgen tijdens de 2FA-stap.
    const groups = document.querySelectorAll('#login-form > .form-group');
    groups.forEach(el => expect((el as HTMLElement).style.display).toBe('none'));
  });

  it('completes login via the 2FA step', async () => {
    const onLogin = vi.fn(async () => undefined);
    setOnLogin(onLogin);
    let step = 1;
    vi.stubGlobal('fetch', vi.fn(async () => {
      const body = step === 1
        ? { ok: true, mfaRequired: true, mfaToken: 'token-abc', enrollRequired: true, secret: 'SECRET', otpauthUri: 'otpauth://totp/x' }
        : { ok: true, user: { id: 1, name: 'Marco', role: 'beheerder', csrf_token: 'csrf-456' } };
      step++;
      return { json: async () => body };
    }));

    await login();
    expect(isMfaStepVisible()).toBe(true);

    (document.getElementById('login-mfa-code') as HTMLInputElement).value = '123456';
    await submitMfa();

    expect(store.currentUser).toMatchObject({ name: 'Marco', role: 'beheerder' });
    expect(store.csrfToken).toBe('csrf-456');
    expect(modalMocks.hideModal).toHaveBeenCalledWith('login-modal');
    expect(isMfaStepVisible()).toBe(false);
    expect(onLogin).toHaveBeenCalled();
  });

  it('shows an error when the 2FA code is wrong', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: false, error: 'De opgegeven code is onjuist of verlopen.' }),
    })));

    await login();
    (document.getElementById('login-mfa-code') as HTMLInputElement).value = '000000';
    await submitMfa();

    const errEl = document.getElementById('login-mfa-error') as HTMLDivElement;
    expect(errEl.style.display).toBe('block');
    expect(errEl.textContent).toContain('onjuist');
    expect(store.currentUser).toBeNull();
  });

  it('requires a code before submitting the 2FA step', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, mfaRequired: true, mfaToken: 'token-abc' }),
    })));
    await login();
    (document.getElementById('login-mfa-code') as HTMLInputElement).value = '';
    await submitMfa();

    const errEl = document.getElementById('login-mfa-error') as HTMLDivElement;
    expect(errEl.style.display).toBe('block');
    expect(errEl.textContent).toBe('Vul de 6-cijferige code in.');
  });

  it('cancels the 2FA step and returns to credentials', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: true, mfaRequired: true, mfaToken: 'token-abc' }),
    })));
    await login();
    expect(isMfaStepVisible()).toBe(true);

    cancelMfa();

    expect(isMfaStepVisible()).toBe(false);
    const groups = document.querySelectorAll('#login-form > .form-group');
    groups.forEach(el => expect((el as HTMLElement).style.display).toBe(''));
  });

  it('does nothing when the user is already logged in', async () => {
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await checkAuth();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(modalMocks.showModal).not.toHaveBeenCalled();
  });

  it('shows the login modal when /me returns a non-ok payload', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: false }),
    })));

    await checkAuth();

    expect(modalMocks.showModal).toHaveBeenCalledWith('login-modal');
  });

  it('shows the login modal when checkAuth hits a network error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('netwerk'); }));

    await checkAuth();

    expect(modalMocks.showModal).toHaveBeenCalledWith('login-modal');
  });

  it('keeps the session when the logout response is not ok', async () => {
    store.currentUser = { id: 1, name: 'Marco', role: 'beheerder' };
    vi.stubGlobal('fetch', vi.fn(async () => ({
      json: async () => ({ ok: false }),
    })));

    await logout();

    expect(store.currentUser).not.toBeNull();
    expect(modalMocks.showModal).not.toHaveBeenCalled();
  });

  it('toggles and closes the user dropdown via clicks', () => {
    document.dispatchEvent(new Event('DOMContentLoaded'));
    const trigger = document.getElementById('user-dropdown-trigger') as HTMLButtonElement;
    const menu = document.getElementById('user-dropdown-menu') as HTMLDivElement;

    menu.classList.add('open');
    trigger.click();
    expect(menu.classList.contains('open')).toBe(false);
    trigger.click();
    expect(menu.classList.contains('open')).toBe(true);

    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menu.classList.contains('open')).toBe(false);
  });
});
