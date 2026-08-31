// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
}));

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn(),
}));

const renderMocks = vi.hoisted(() => ({
  showNotice: vi.fn(),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: apiMocks.apiRequest,
}));

vi.mock('../assets/render.ts', () => ({
  showNotice: renderMocks.showNotice,
}));

vi.mock('../assets/credential-rotation.ts', () => ({
  renderRotationBadge: () => '',
  renderRotationSummary: () => '',
}));

import { loadCredentials, getFilteredCredentials } from '../assets/credentials.ts';
import { store } from '../assets/store.ts';
import type { Credential } from '../assets/store.ts';

function cred(over: Partial<Credential>): Credential {
  return {
    id: 1,
    site_name: 'naam',
    username: 'gebruiker',
    notes: '',
    category: 'overig',
    created_at: '2026-01-01 00:00:00',
    updated_at: '2026-01-01 00:00:00',
    password_changed_at: null,
    ...over,
  } as Credential;
}

function setupDOM(): void {
  document.body.innerHTML = `
    <input id="credentials-search">
    <select id="credentials-category-filter">
      <option value="">Alle</option>
      <option value="overheid">Overheid</option>
      <option value="accountancy">Accountancy</option>
      <option value="software">Software</option>
    </select>
    <div id="credentials-list"></div>
  `;
}

beforeEach(() => {
  vi.clearAllMocks();
  setupDOM();
  store.credentials = [
    cred({ id: 1, site_name: 'Belastingdienst', username: 'fd-user', notes: 'BTW', category: 'overheid' }),
    cred({ id: 2, site_name: 'QuickBooks', username: 'admin', notes: 'boekhouding', category: 'accountancy' }),
    cred({ id: 3, site_name: 'Google Workspace', username: 'gw-user', notes: 'domein', category: 'software' }),
  ];
});

describe('loadCredentials', () => {
  it('laadt de volle set zonder zoek- of categorie-params', async () => {
    apiMocks.apiRequest.mockResolvedValueOnce({
      ok: true,
      data: { data: [cred({ id: 9, site_name: 'TransIP' })], total: 1 },
    });

    store.credentials = [];
    await loadCredentials();

    expect(apiMocks.apiRequest).toHaveBeenCalledWith(
      'GET',
      '/kantoor-dashboard/api/credentials.php',
    );
    expect(store.credentials.length).toBe(1);
  });
});

describe('getFilteredCredentials', () => {
  it('retourneert alles zonder zoekterm of categorie', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = '';
    (document.getElementById('credentials-category-filter') as HTMLSelectElement).value = '';
    expect(getFilteredCredentials().length).toBe(3);
  });

  it('filtert client-side op naam, gebruikersnaam en notities', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'workspace';
    const byNotes = getFilteredCredentials();
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'admin';
    const byUser = getFilteredCredentials();
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'belasting';
    const byName = getFilteredCredentials();

    expect(byNotes.map(c => c.site_name)).toEqual(['Google Workspace']);
    expect(byUser.map(c => c.site_name)).toEqual(['QuickBooks']);
    expect(byName.map(c => c.site_name)).toEqual(['Belastingdienst']);
  });

  it('filtert client-side op categorie', () => {
    (document.getElementById('credentials-category-filter') as HTMLSelectElement).value = 'software';
    const list = getFilteredCredentials();
    expect(list.map(c => c.site_name)).toEqual(['Google Workspace']);
  });

  it('combineert zoekterm en categorie', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'quick';
    (document.getElementById('credentials-category-filter') as HTMLSelectElement).value = 'software';
    expect(getFilteredCredentials().length).toBe(0);
  });

  it('sorteert op site-naam', () => {
    expect(getFilteredCredentials().map(c => c.site_name)).toEqual([
      'Belastingdienst',
      'Google Workspace',
      'QuickBooks',
    ]);
  });
});
