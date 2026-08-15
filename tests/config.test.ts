// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

function stubFetch(json: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => json })));
}

describe('config.ts configReady', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="loading"></div>';
    vi.unstubAllGlobals();
  });

  it('laadt de configuratie en stelt alle waarden in', async () => {
    stubFetch({
      ok: true,
      data: {
        version: '1.12.0',
        statuses: ['Nieuw', 'Actief'],
        priorities: ['Laag', 'Normaal', 'Hoog'],
        dossierTypes: ['Advies', 'Jaarrekening'],
        planningTypes: ['jaarrekening', 'ib'],
        planningStatuses: ['open', 'bezig'],
        planningTypeLabels: [{ key: 'jaarrekening', code: 'JRK', label: 'Jaarrekening' }],
        planningStatusLabels: [{ key: 'open', label: 'Open', class: 'p-status-open' }],
        credentialRotationMonths: 12,
      },
    });
    vi.resetModules();
    const cfg = await import('../assets/config.ts');
    await cfg.configReady;

    expect(cfg.APP_VERSION).toBe('1.12.0');
    expect(cfg.STATUSES).toEqual(['Nieuw', 'Actief']);
    expect(cfg.PRIORITIES).toEqual(['Laag', 'Normaal', 'Hoog']);
    expect(cfg.dossierTypes).toEqual(['Advies', 'Jaarrekening']);
    expect(cfg.planningTypes).toEqual(['jaarrekening', 'ib']);
    expect(cfg.planningStatuses).toEqual(['open', 'bezig']);
    expect(cfg.PLANNING_TYPE_CFG).toEqual({ jaarrekening: { code: 'JRK', label: 'Jaarrekening' } });
    expect(cfg.PLANNING_STATUS_CFG).toEqual({ open: { label: 'Open', class: 'p-status-open' } });
    expect(cfg.CREDENTIAL_ROTATION_MONTHS).toBe(12);
    expect(cfg.defaultMeta).toMatchObject({ dossierType: 'Advies', priority: 'Normaal' });
  });

  it('behoudt de standaardwaarden bij een ontbrekende rotatieperiode', async () => {
    stubFetch({
      ok: true,
      data: {
        statuses: [], priorities: [], dossierTypes: [], planningTypes: [], planningStatuses: [],
        planningTypeLabels: [], planningStatusLabels: [],
      },
    });
    vi.resetModules();
    const cfg = await import('../assets/config.ts');
    await cfg.configReady;

    expect(cfg.CREDENTIAL_ROTATION_MONTHS).toBe(6);
  });

  it('toont een foutmelding wanneer de config niet ok is', async () => {
    stubFetch({ ok: false, error: 'Sessie verlopen' });
    vi.resetModules();
    const cfg = await import('../assets/config.ts');
    await cfg.configReady;

    expect(document.getElementById('loading')?.innerHTML).toContain('Sessie verlopen');
    expect(document.getElementById('loading')?.innerHTML).toContain('Kon configuratie niet laden');
  });

  it('toont een foutmelding bij een netwerkfout', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('netwerk'); }));
    vi.resetModules();
    const cfg = await import('../assets/config.ts');
    await cfg.configReady;

    expect(document.getElementById('loading')?.innerHTML).toContain('netwerk');
  });

  it('laat een ontbrekend loading-element ongemoeid', async () => {
    document.body.innerHTML = '';
    stubFetch({ ok: false, error: 'Mislukt' });
    vi.resetModules();
    const cfg = await import('../assets/config.ts');
    await cfg.configReady;

    expect(document.getElementById('loading')).toBeNull();
  });
});

