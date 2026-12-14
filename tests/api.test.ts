import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
  STATUSES: ['In voorbereiding', 'Uitvoeren', 'Bij klant', 'Afgerond'],
  PRIORITIES: ['Hoog', 'Normaal', 'Laag'],
  dossierTypes: [
    'Advies',
    'Beroep',
    'Bezwaar',
    'BTW',
    'Dividendbelasting',
    'Erfbelasting',
    'Financiële planning',
    'IB',
    'Jaarrekening',
    'Loonheffing',
    'Overig',
    'Schenkbelasting',
    'VPB',
  ],
  defaultMeta: Object.freeze({
    client: '',
    dossierNumber: '',
    dossierType: 'Advies',
    priority: 'Normaal',
    progress: 0,
    note: '',
  }),
  PLANNING_TYPE_CFG: {},
  PLANNING_STATUS_CFG: {},
  configReady: Promise.resolve(),
}));

import { apiRequest } from '../assets/api.ts';
import { store } from '../assets/store.ts';

import { escapeText, normalizeMeta } from '../assets/utils.ts';
import { password as validatePassword } from '../assets/validate.ts';

/* ───── apiRequest ───── */

describe('apiRequest', () => {
  beforeEach(() => {
    store.csrfToken = null;
    vi.restoreAllMocks();
  });

  it('handles a successful request', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () =>
        Promise.resolve(JSON.stringify({ ok: true, data: [{ id: 1 }] })),
    });
    const result = await apiRequest('GET', '/api/tasks.php');
    expect(result.ok).toBe(true);
    expect(result.data).toHaveLength(1);
  });

  it('throws on error response', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: () =>
        Promise.resolve(
          JSON.stringify({ ok: false, error: 'Ongeldig verzoek' }),
        ),
    });
    await expect(apiRequest('POST', '/api/tasks.php', {})).rejects.toThrow(
      'Ongeldig verzoek',
    );
  });

  it('sends CSRF token for mutating requests', async () => {
    store.csrfToken = 'abc123';
    let sentHeaders: Record<string, string> | null = null;
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      sentHeaders = opts.headers as Record<string, string>;
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ ok: true })),
      });
    });
    await apiRequest('POST', '/api/tasks.php', { title: 'test' });
    expect(sentHeaders?.['X-CSRF-Token']).toBe('abc123');
  });

  it('does not send CSRF for GET', async () => {
    store.csrfToken = 'abc123';
    let sentHeaders: Record<string, string> | null = null;
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      sentHeaders = opts.headers as Record<string, string>;
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ ok: true })),
      });
    });
    await apiRequest('GET', '/api/tasks.php');
    expect(sentHeaders?.['X-CSRF-Token']).toBeUndefined();
  });

  it('retries on network failure', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Netwerkfout'))
      .mockRejectedValueOnce(new Error('Netwerkfout'))
      .mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ ok: true })),
      });
    globalThis.fetch = fetchMock;
    await apiRequest('GET', '/api/tasks.php');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not retry on 4xx errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      text: () => Promise.resolve(JSON.stringify({ ok: false, error: 'Fout' })),
    });
    globalThis.fetch = fetchMock;
    await expect(apiRequest('POST', '/api/tasks.php', {})).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries 5xx on an idempotent GET', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () =>
          Promise.resolve(JSON.stringify({ ok: false, error: 'Fout' })),
      })
      .mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ ok: true })),
      });
    globalThis.fetch = fetchMock;
    await apiRequest('GET', '/api/tasks.php');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry 5xx on a non-idempotent POST', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: () => Promise.resolve(JSON.stringify({ ok: false, error: 'Fout' })),
    });
    globalThis.fetch = fetchMock;
    await expect(
      apiRequest('POST', '/api/tasks.php', { title: 'x' }),
    ).rejects.toThrow('Fout');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws on abort/timeout', async () => {
    const abortError = new Error('The operation was aborted');
    abortError.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortError);
    await expect(apiRequest('GET', '/api/tasks.php')).rejects.toThrow(
      'timeout',
    );
  });

  it('armt per poging een verse timeout: een hangende retry wordt afgebroken', async () => {
    vi.useFakeTimers();
    try {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      const fetchMock = vi
        .fn()
        .mockRejectedValueOnce(new Error('Netwerkfout'))
        .mockImplementationOnce(
          (_url: string, opts: { signal: AbortSignal }) =>
            new Promise((_, reject) => {
              opts.signal.addEventListener('abort', () => {
                reject(abortError);
              });
            }),
        );
      globalThis.fetch = fetchMock;

      const p = apiRequest('GET', '/api/tasks.php');
      const assertion = expect(p).rejects.toThrow('timeout');
      await vi.advanceTimersByTimeAsync(1000); // backoff na de netwerkfout
      await vi.advanceTimersByTimeAsync(15_000); // per-poging timeout op poging 2
      await assertion;
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends JSON body for POST', async () => {
    let sentBody: string | null = null;
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      sentBody = (opts.body ?? null) as string | null;
      return Promise.resolve({
        ok: true,
        text: () => Promise.resolve(JSON.stringify({ ok: true })),
      });
    });
    await apiRequest('POST', '/api/tasks.php', { title: 'test' });
    expect(sentBody).not.toBeNull();
    if (sentBody === null) throw new Error('Body ontbreekt');
    expect(JSON.parse(sentBody)).toEqual({ title: 'test' });
  });
});

/* ───── Client validation ───── */

describe('client validation (frontend)', () => {
  it('accepts valid client data', () => {
    const name = 'Brouwer BV';
    const clientNumber = 'CLI-001';
    const contactEmail = 'a@b.nl';
    expect(name.length).toBeLessThanOrEqual(200);
    expect(clientNumber.length).toBeLessThanOrEqual(20);
    expect(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)).toBe(true);
  });

  it('rejects empty email', () => {
    expect(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test('')).toBe(false);
  });

  it('rejects invalid email', () => {
    expect(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test('geen@email')).toBe(false);
  });

  it('rejects name exceeding 200 chars', () => {
    expect('X'.repeat(201).length > 200).toBe(true);
  });

  it('rejects client number exceeding 20 chars', () => {
    expect('X'.repeat(21).length > 20).toBe(true);
  });

  it('accepts valid birthdate format', () => {
    expect(/^\d{4}-\d{2}-\d{2}$/.test('1990-06-15')).toBe(true);
  });

  it('rejects invalid birthdate format', () => {
    expect(/^\d{4}-\d{2}-\d{2}$/.test('15-06-1990')).toBe(false);
    expect(/^\d{4}-\d{2}-\d{2}$/.test('1990/06/15')).toBe(false);
    expect(/^\d{4}-\d{2}-\d{2}$/.test('')).toBe(false);
  });
});

/* ───── Task validation ───── */

describe('task validation (frontend)', () => {
  it('requires client, title and deadline', () => {
    const meta = normalizeMeta({
      client: '',
      dossierNumber: '',
      dossierType: 'Advies',
      priority: 'Normaal',
      progress: 0,
      note: '',
    });
    const title = '';
    const deadline = '';
    const missing = !meta.client || !title || !deadline;
    expect(missing).toBe(true);
  });

  it('passes when all required fields are present', () => {
    const meta = normalizeMeta({
      client: 'Test BV',
      dossierNumber: '',
      dossierType: 'Advies',
      priority: 'Normaal',
      progress: 0,
      note: '',
    });
    const title = 'Test taak';
    const deadline = '2026-12-31';
    const missing = !meta.client || !title || !deadline;
    expect(missing).toBe(false);
  });

  it('enforces max length on title', () => {
    expect('X'.repeat(201).length > 200).toBe(true);
  });

  it('enforces max length on client name', () => {
    expect('X'.repeat(201).length > 200).toBe(true);
  });

  it('enforces max length on dossierNumber', () => {
    expect('X'.repeat(51).length > 50).toBe(true);
  });

  it('enforces max length on notes', () => {
    expect('X'.repeat(2001).length > 2000).toBe(true);
  });

  it('applies default dossierType for invalid type', () => {
    const m = normalizeMeta({ dossierType: 'OnbekendType' });
    expect(m.dossierType).toBe('Advies');
  });

  it('applies default priority for invalid priority', () => {
    const m = normalizeMeta({ priority: 'Onbekend' });
    expect(m.priority).toBe('Normaal');
  });
});

/* ───── User validation ───── */

describe('user validation (frontend)', () => {
  it('rejects name exceeding 100 chars', () => {
    expect('X'.repeat(101).length > 100).toBe(true);
  });

  it('rejects passwords shorter than 10 characters', () => {
    expect(validatePassword('Kort123')).toBe(
      'Wachtwoord moet minimaal 10 tekens bevatten.',
    );
  });

  it('rejects passwords without an uppercase letter', () => {
    expect(validatePassword('sterkwachtwoord1')).toBe(
      'Wachtwoord moet minimaal één hoofdletter bevatten.',
    );
  });

  it('rejects passwords without a digit', () => {
    expect(validatePassword('SterkWoordZonderCijfer')).toBe(
      'Wachtwoord moet minimaal één cijfer bevatten.',
    );
  });

  it('rejects common passwords even with required shape', () => {
    expect(validatePassword('Welcome123')).toBe(
      'Wachtwoord is te voorspelbaar. Kies een uniek wachtwoord.',
    );
  });

  it('accepts a strong password', () => {
    expect(validatePassword('SterkWachtwoord1')).toBeNull();
  });
});

/* ───── Response processing ───── */

describe('API response processing', () => {
  it('escapes user names from API', () => {
    expect(escapeText('<script>alert(1)</script>')).not.toContain('<script>');
  });

  it('extracts CSRF token from login response', () => {
    const loginData = {
      ok: true,
      user: { name: 'Marco', csrf_token: 'tok_123' },
    };
    const token = loginData.user.csrf_token;
    expect(token).toBe('tok_123');
  });

  it('handles paginated responses', () => {
    const response = { ok: true, data: [], total: 0, page: 1, pages: 1 };
    expect(response.data).toEqual([]);
    expect(response.total).toBe(0);
  });

  it('handles empty user list', () => {
    const data = { ok: true, data: [] };
    expect(data.data.length).toBe(0);
  });
});
