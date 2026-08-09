// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ ok: true })),
}));

const storeMocks = vi.hoisted(() => ({
  currentUser: null as { id: number; name: string; role?: string } | null,
}));

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
}));

vi.mock('../assets/store.ts', () => ({
  store: {
    get currentUser(): { id: number; name: string; role?: string } | null {
      return storeMocks.currentUser;
    },
  },
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: apiMocks.apiRequest,
}));

import { trackUsage } from '../assets/usage.ts';

describe('trackUsage', () => {
  beforeEach(() => {
    apiMocks.apiRequest.mockClear();
    storeMocks.currentUser = { id: 1, name: 'Marco' };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('doet niets als er geen gebruiker is ingelogd', () => {
    storeMocks.currentUser = null;
    trackUsage('dashboard');
    expect(apiMocks.apiRequest).not.toHaveBeenCalled();
  });

  it('logt een modulebezoek als POST naar usage.php', () => {
    trackUsage('planning');
    expect(apiMocks.apiRequest).toHaveBeenCalledWith(
      'POST',
      '/kantoor-dashboard/api/usage.php',
      { mode: 'planning', view_id: 'planning' },
      0
    );
  });

  it('logt ook een sub-tab als view_id', () => {
    trackUsage('dossiers', 'calendar');
    expect(apiMocks.apiRequest).toHaveBeenCalledWith(
      'POST',
      '/kantoor-dashboard/api/usage.php',
      { mode: 'dossiers', view_id: 'calendar' },
      0
    );
  });

  it('onderdrukt dubbele events binnen 5 seconden voor dezelfde module', () => {
    vi.useFakeTimers();
    trackUsage('credentials');
    trackUsage('credentials');
    expect(apiMocks.apiRequest).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(6000);
    trackUsage('credentials');
    expect(apiMocks.apiRequest).toHaveBeenCalledTimes(2);
  });

  it('een verschillende view binnen 5 seconden wordt wel gelogd', () => {
    vi.useFakeTimers();
    trackUsage('dossiers', 'kanban');
    trackUsage('dossiers', 'calendar');
    expect(apiMocks.apiRequest).toHaveBeenCalledTimes(2);
  });

  it('slikt API-fouten geruisloos weg', async () => {
    apiMocks.apiRequest.mockRejectedValueOnce(new Error('offline'));
    await expect(Promise.resolve(trackUsage('dashboard'))).resolves.toBeUndefined();
  });
});
