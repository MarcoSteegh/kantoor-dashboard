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

describe('getFilteredCredentials randgevallen', () => {
  beforeEach(() => {
    setupDOM();
    (document.getElementById('credentials-search') as HTMLInputElement).value = '';
    (document.getElementById('credentials-category-filter') as HTMLSelectElement).value = '';
    store.credentials = [
      cred({ id: 1, site_name: 'Alpha', username: 'u1', notes: 'opmerking', category: 'overheid' }),
      cred({ id: 2, site_name: 'Beta', username: 'u2', notes: null as unknown as string, category: 'software' }),
    ];
  });

  it('sluit items uit die niet op site_name matchen', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'zzz';
    expect(getFilteredCredentials()).toHaveLength(0);
  });

  it('neemt een item op als Ã©Ã©n van de velden matcht (OR-semantiek)', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'alpha';
    store.credentials = [cred({ id: 3, site_name: 'Alpha', username: 'anders' })];
    expect(getFilteredCredentials()).toHaveLength(1);
  });

  it('matcht op notities en verdraagt notes null', () => {
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'opmerking';
    expect(getFilteredCredentials().map(c => c.id)).toEqual([1]);
    (document.getElementById('credentials-search') as HTMLInputElement).value = 'beta';
    expect(getFilteredCredentials().map(c => c.id)).toEqual([2]);
  });

  it('sluit items uit van een gekozen categorie zonder match', () => {
    (document.getElementById('credentials-category-filter') as HTMLSelectElement).value = 'accountancy';
    expect(getFilteredCredentials()).toHaveLength(0);
  });

  it('sorteert Nederlands-lokaal met Nederlandse tekens', () => {
    store.credentials = [
      cred({ id: 1, site_name: 'Zebra' }),
      cred({ id: 2, site_name: 'Ägir' }),
      cred({ id: 3, site_name: 'Bureau' }),
    ];
    expect(getFilteredCredentials().map(c => c.site_name)).toEqual(['Ägir', 'Bureau', 'Zebra']);
  });
});

describe('loadCredentials foutpaden', () => {
  beforeEach(() => {
    setupDOM();
    store.credentials = [];
  });

  it('toont een melding wanneer de API faalt en rendert alsnog', async () => {
    apiMocks.apiRequest.mockRejectedValueOnce(new Error('netwerk uit'));
    await loadCredentials();
    expect(renderMocks.showNotice).toHaveBeenCalledWith('Fout bij ophalen inloggegevens', 'error');
  });

  it('behoudt bestaande credentials bij een ok-response zonder data', async () => {
    const existing = [cred({ id: 9 })];
    store.credentials = existing;
    apiMocks.apiRequest.mockResolvedValueOnce({ ok: true, data: null });
    await loadCredentials();
    expect(store.credentials).toBe(existing);
  });

  it('zet een lege lijst bij ok-response met lege data-array', async () => {
    apiMocks.apiRequest.mockResolvedValueOnce({ ok: true, data: { data: [], total: 0 } });
    await loadCredentials();
    expect(store.credentials).toEqual([]);
  });
});
