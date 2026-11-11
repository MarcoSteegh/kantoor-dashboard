// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: [],
  PRIORITIES: [],
  dossierTypes: [],
  defaultMeta: Object.freeze({}),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

vi.mock('../assets/api.ts', () => ({
  apiRequest: vi.fn(),
}));

import { apiRequest } from '../assets/api.ts';
import { store } from '../assets/store.ts';
import { toastController } from '../assets/components/ui/toast-context.ts';
import { showHealthButton, loadHealth, openHealthModal, closeHealthModal } from '../assets/health.ts';

const mockApiRequest = vi.mocked(apiRequest);

function setupDOM() {
  document.body.innerHTML = `
    <div id="toast-container"></div>
    <button id="health-toggle" style="display:none"></button>
    <div id="health-modal" class="modal" style="display:none">
      <div id="health-content"></div>
    </div>
  `;
}

function healthData(overrides: Record<string, unknown> = {}) {
  return {
    version: '1.13.0',
    php_version: '8.2.12',
    debug: false,
    https: true,
    loopback: false,
    proxy_headers: false,
    proxy_trusted: false,
    db: {
      ok: true,
      schema_version: 31,
      expected_version: 31,
      pending: [],
      up_to_date: true,
    },
    credential_key_set: true,
    errors: { last_24h: 0, last_7d: 0, recent: [] },
    active_sessions: 2,
    last_activity: '2026-08-14 10:00:00',
    usage: {
      days: 7,
      total: 12,
      by_mode: [{ mode: 'dashboard', count: 7 }, { mode: 'templates', count: 5 }],
      by_user: [{ name: 'Anna', count: 12 }],
    },
    requests: {
      days: 1,
      total: 42,
      avg_duration_ms: 1500,
      max_duration_ms: 5230,
      by_endpoint: [
        { endpoint: '/api/me.php', count: 10, avg_duration_ms: 120, max_duration_ms: 300 },
        { endpoint: '/api/health.php', count: 32, avg_duration_ms: 1930, max_duration_ms: 5230 },
      ],
      slowest: [
        { endpoint: '/api/health.php', method: 'GET', status: 200, duration_ms: 5230, user_name: 'admin', created_at: '2026-08-14 09:00:00' },
      ],
    },
    backup: {
      dir: 'D:\\backups\\kantoor',
      exists: true,
      latest: 'kantoor_dashboard_20260814.sql.gz',
      latest_age_hours: 3,
      size: 5242880,
      last_failed: false,
      last_failed_at: null,
      restore: { ran: true, ok: true, last_run: '2026-08-10 06:00:00', detail: null },
    },
    alerts: [],
    notify: {
      webhook: false,
      email: false,
      email_to: '',
      notify_recovery: true,
      last_notify_at: null,
      last_change_at: null,
      active: 0,
    },
    ...overrides,
  };
}

function mockFetchOk(data: unknown) {
  const res = { ok: true, json: async () => ({ ok: true, data }) };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
}

beforeEach(() => {
  setupDOM();
  store.currentUser = null;
  toastController.dismissAll();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('showHealthButton', () => {
  it('verbergt de knop voor medewerkers', () => {
    store.currentUser = { id: 1, name: 'Bram', role: 'medewerker' };
    showHealthButton();
    expect((document.getElementById('health-toggle') as HTMLDivElement).style.display).toBe('none');
  });

  it('toont de knop voor beheerders', () => {
    store.currentUser = { id: 1, name: 'Anna', role: 'beheerder' };
    showHealthButton();
    expect((document.getElementById('health-toggle') as HTMLDivElement).style.display).toBe('');
  });
});

describe('loadHealth', () => {
  it('rendert metriek-tellers en kernkaarten', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('API-verzoeken (24u)');
    expect(html).toContain('>42<');
    expect(html).toContain('Fouten (24u)');
    expect(html).toContain('Actieve sessies');
    expect(html).toContain('Verzoeken (1d)');
    expect(html).toContain('Systeem');
    expect(html).toContain('Gebruik (7d)');
    expect(html).toContain('Back-ups');
    expect(html).toContain('Meldingen');
  });

  it('toont de meldingen-kaart met kanalen en laatste melding', async () => {
    mockFetchOk(healthData({
      notify: {
        webhook: true,
        email: true,
        email_to: 'j.****@voorbeeld.nl',
        mail_delivery: 'mail',
        notify_recovery: false,
        last_notify_at: '2026-08-14 09:00:00',
        last_change_at: '2026-08-14 08:00:00',
        active: 2,
      },
    }));
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('Webhook · E-mail (j.****@voorbeeld.nl · mail())');
    expect(html).toContain('Herstel-meldingen</dt><dd>uit');
    expect(html).toContain('Actieve alerts</dt><dd>2');
    expect(html).toContain('alert-cron.php');
    expect(html).toContain('data-alert-test');
  });

  it('toont SMTP als bezorgmethode wanneer geconfigureerd', async () => {
    mockFetchOk(healthData({
      notify: {
        webhook: false,
        email: true,
        email_to: 'j.****@voorbeeld.nl',
        mail_delivery: 'smtp',
        notify_recovery: true,
        last_notify_at: null,
        last_change_at: null,
        active: 0,
      },
    }));
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('E-mail (j.****@voorbeeld.nl · SMTP)');
  });


it('toont "geen kanaal geconfigureerd" zonder kanalen', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    expect((document.getElementById('health-content') as HTMLElement).textContent).toContain('geen kanaal geconfigureerd');
  });

  it('toont de deadline-mail status in de meldingen-kaart', async () => {
    mockFetchOk(healthData({
      deadline_mail: { enabled: true, users_with_email: 3, sent_today: 2, last_sent: '2026-08-14' },
    }));
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('Deadline-mail</dt><dd>aan (3 medewerker(s) met e-mail; vandaag 2 verstuurd)');
    expect(html).toContain('DEADLINE_EMAIL_ENABLED');
  });

  it('toont deadline-mail als uit wanneer de feature niet aan staat', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('Deadline-mail</dt><dd>uit');
  });

  it('stuurt een testmelding via de knop', async () => {
    mockApiRequest.mockResolvedValue({ ok: true, data: { channels: { webhook: true } } });
    mockFetchOk(healthData({ notify: { webhook: true, email: false, email_to: '', notify_recovery: true, last_notify_at: null, last_change_at: null, active: 0 } }));
    await loadHealth();
    const btn = document.querySelector('[data-alert-test]') as HTMLButtonElement;
    btn.click();
    await vi.waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith(
      'POST',
      '/kantoor-dashboard/api/health-alert-test.php',
    ));
    expect(toastController.getItems().some((t) => t.message.includes('Testmelding verstuurd'))).toBe(true);
  });

  it('toont foutmelding als de testmelding faalt', async () => {
    mockApiRequest.mockRejectedValue(new Error('HTTP 400'));
    mockFetchOk(healthData());
    await loadHealth();
    const btn = document.querySelector('[data-alert-test]') as HTMLButtonElement;
    btn.click();
    await vi.waitFor(() => expect(toastController.getItems().some((t) => t.message.includes('Testmelding mislukt'))).toBe(true));
  });

  it('toont "Geen waarschuwingen." zonder alerts', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    expect((document.getElementById('health-content') as HTMLElement).textContent).toContain('Geen waarschuwingen.');
  });

  it('rendert kritieke en waarschuwingsalerts', async () => {
    mockFetchOk(healthData({
      alerts: [
        { severity: 'critical', code: 'db_down', title: 'Database niet bereikbaar', detail: 'Detail DB' },
        { severity: 'warning', code: 'app_debug', title: 'Debug-modus aan', detail: 'Detail debug' },
      ],
    }));
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('Kritiek');
    expect(html).toContain('Waarschuwing');
    expect(html).toContain('Database niet bereikbaar');
    expect(html).toContain('Debug-modus aan');
  });

  it('formatteert response-tijden en endpointhosten', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('1,5 s');
    expect(html).toContain('5,2 s');
    expect(html).toContain('me.php');
  });

  it('toont back-upinformatie en restore-status', async () => {
    mockFetchOk(healthData());
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('aanwezig');
    expect(html).toContain('3 uur geleden');
    expect(html).toContain('5,0 MB');
    expect(html).toContain('geslaagd');
  });

  it('toont openstaande migraties en debug-waarschuwing', async () => {
    mockFetchOk(healthData({
      db: { ok: true, schema_version: 30, expected_version: 31, pending: [{ version: 31, name: 'test' }], up_to_date: false },
      debug: true,
    }));
    await loadHealth();
    const text = (document.getElementById('health-content') as HTMLElement).textContent;
    expect(text).toContain('Openstaande migraties: v31 test');
    expect(text).toContain('debug-modus staat aan');
  });

  it('toont foutmelding bij falende API-call', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('netwerk')));
    await loadHealth();
    expect((document.getElementById('health-content') as HTMLElement).textContent).toContain('Fout bij laden');
  });

  it('toont foutmelding bij API-error-respons', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, error: 'Ongeldig' }),
    }));
    await loadHealth();
    expect((document.getElementById('health-content') as HTMLElement).textContent).toContain('Ongeldig');
  });

  it('toont lege-tabellen zonder data', async () => {
    mockFetchOk(healthData({
      errors: { last_24h: 0, last_7d: 0, recent: [] },
      usage: { days: 7, total: 0, by_mode: [], by_user: [] },
      requests: { days: 1, total: 0, avg_duration_ms: 0, max_duration_ms: 0, by_endpoint: [], slowest: [] },
    }));
    await loadHealth();
    const text = (document.getElementById('health-content') as HTMLElement).textContent;
    expect(text).toContain('Nog geen bezoeken geregistreerd.');
    expect(text).toContain('Nog geen API-verzoeken geregistreerd.');
    expect(text).toContain('Geen verzoeken om te tonen.');
    expect(text).toContain('Geen fouten vastgelegd.');
  });
});

describe('error-rijen en filter', () => {
  const recent = [
    { id: 1, level: 'error', message: 'DB fout', context: 'api/tasks.php', user_id: 1, ip_address: '127.0.0.1', created_at: '2026-08-14 09:00:00', resolved_at: null, resolved_by: null },
    { id: 2, level: 'error', message: 'Oude fout', context: 'api/health.php', user_id: null, ip_address: '::1', created_at: '2026-08-13 09:00:00', resolved_at: '2026-08-14 08:00:00', resolved_by: 1 },
  ];

  it('rendert openstaande en opgeloste fouten met acties', async () => {
    mockFetchOk(healthData({ errors: { last_24h: 1, last_7d: 2, recent } }));
    await loadHealth();
    const html = (document.getElementById('health-content') as HTMLElement).innerHTML;
    expect(html).toContain('DB fout');
    expect(html).toContain('Oude fout');
    expect(html).toContain('Markeer opgelost');
    expect(html).toContain('Heropen');
  });

  it('filtert op openstaand en opgelost', async () => {
    mockFetchOk(healthData({ errors: { last_24h: 1, last_7d: 2, recent } }));
    await loadHealth();
    const tbody = document.getElementById('health-error-rows') as HTMLElement;
    const filter = document.getElementById('health-error-filter') as HTMLSelectElement;

    filter.value = 'open';
    filter.dispatchEvent(new Event('change'));
    expect(tbody.textContent).toContain('DB fout');
    expect(tbody.textContent).not.toContain('Oude fout');

    filter.value = 'resolved';
    filter.dispatchEvent(new Event('change'));
    expect(tbody.textContent).toContain('Oude fout');
    expect(tbody.textContent).not.toContain('DB fout');

    filter.value = 'all';
    filter.dispatchEvent(new Event('change'));
    expect(tbody.querySelectorAll('tr').length).toBe(2);
  });

  it('toont lege-melding per filter', async () => {
    mockFetchOk(healthData({ errors: { last_24h: 0, last_7d: 0, recent: [] } }));
    await loadHealth();
    const tbody = document.getElementById('health-error-rows') as HTMLElement;
    const filter = document.getElementById('health-error-filter') as HTMLSelectElement;
    filter.value = 'resolved';
    filter.dispatchEvent(new Event('change'));
    expect(tbody.textContent).toContain('Geen opgeloste fouten.');
  });

  it('markeert een fout als opgelost via de knop', async () => {
    mockApiRequest.mockResolvedValue({ ok: true, data: { id: 1, resolved: true } });
    mockFetchOk(healthData({ errors: { last_24h: 1, last_7d: 1, recent } }));
    await loadHealth();

    const btn = document.querySelector('[data-error-action="resolve"]') as HTMLButtonElement;
    btn.click();
    await vi.waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith(
      'POST',
      '/kantoor-dashboard/api/errors.php',
      { id: 1, action: 'resolve' },
    ));
    expect(toastController.getItems().some((t) => t.message.includes('opgelost'))).toBe(true);
  });

  it('toont foutmelding als de resolve-call faalt', async () => {
    mockApiRequest.mockRejectedValue(new Error('netwerk'));
    mockFetchOk(healthData({ errors: { last_24h: 1, last_7d: 1, recent } }));
    await loadHealth();

    const btn = document.querySelector('[data-error-action="resolve"]') as HTMLButtonElement;
    btn.click();
    await vi.waitFor(() => expect(toastController.getItems().some((t) => t.message.includes('Fout bij bijwerken'))).toBe(true));
  });

  it('behoudt de scrollpositie na het herladen (bijv. na "Markeer opgelost")', async () => {
    mockFetchOk(healthData({ errors: { last_24h: 1, last_7d: 1, recent } }));
    await loadHealth();
    const container = document.getElementById('health-content') as HTMLElement;
    container.scrollTop = 250;
    await loadHealth();
    expect(container.scrollTop).toBe(250);
  });
});

describe('modal openen/sluiten', () => {
  it('openHealthModal toont de modal en laadt data', async () => {
    mockFetchOk(healthData());
    openHealthModal();
    expect((document.getElementById('health-modal') as HTMLDivElement).style.display).toBe('flex');
    await vi.waitFor(() => expect((document.getElementById('health-content') as HTMLElement).textContent).toContain('Systeem'));
  });

  it('closeHealthModal verbergt de modal', () => {
    closeHealthModal();
    expect((document.getElementById('health-modal') as HTMLDivElement).style.display).toBe('none');
  });
});

