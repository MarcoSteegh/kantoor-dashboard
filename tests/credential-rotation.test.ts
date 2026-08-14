// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  debugMode: false,
}));

vi.mock('../assets/store.ts', () => ({
  store: {},
}));

import { formatAgeMonthsNL, renderRotationBadge, renderRotationSummary } from '../assets/credential-rotation.ts';
import type { Credential } from '../assets/store.ts';

function cred(over: Partial<Credential>): Credential {
  return {
    id: 1,
    site_name: 'Belastingdienst',
    username: 'gebruiker',
    category: 'overheid',
    created_at: '2026-01-01 00:00:00',
    updated_at: '2026-01-01 00:00:00',
    password_changed_at: null,
    rotation: {
      password_age_days: 0,
      password_age_months: 0,
      rotation_due: false,
      rotation_due_at: null,
    },
    ...over,
  };
}

describe('formatAgeMonthsNL', () => {
  it('geeft onbekend bij null', () => {
    expect(formatAgeMonthsNL(null)).toBe('onbekend');
  });

  it('gebruikt een komma als decimaalteken', () => {
    expect(formatAgeMonthsNL(6.5)).toBe('6,5 maanden');
  });

  it('hele maanden zonder decimaal', () => {
    expect(formatAgeMonthsNL(3)).toBe('3 maanden');
  });
});

describe('renderRotationBadge', () => {
  it('geeft niets als de inlog nog vers is', () => {
    expect(renderRotationBadge(cred({}))).toBe('');
  });

  it('geeft niets als er geen rotatie-data is', () => {
    const c = cred({ rotation: undefined });
    expect(renderRotationBadge(c)).toBe('');
  });

  it('toont de badge met leeftijd en sinds-datum bij vervallen inlog', () => {
    const c = cred({
      site_name: 'Belastingdienst',
      rotation: {
        password_age_days: 244,
        password_age_months: 8,
        rotation_due: true,
        rotation_due_at: '2026-06-13',
      },
    });
    const html = renderRotationBadge(c);
    expect(html).toContain('Wachtwoord-rotatie');
    expect(html).toContain('8 maanden oud');
    expect(html).toContain('sinds 13-06-2026');
  });

  it('ontsnapt HTML in de maandweergave', () => {
    const c = cred({
      rotation: {
        password_age_days: 1,
        password_age_months: 2,
        rotation_due: true,
        rotation_due_at: '2026-06-13',
      },
    });
    c.rotation!.password_age_months = null;
    const html = renderRotationBadge(c);
    expect(html).toContain('onbekend oud');
  });
});

describe('renderRotationSummary', () => {
  it('geeft niets als niets vervallen is', () => {
    expect(renderRotationSummary([cred({}), cred({ id: 2, site_name: 'X' })])).toBe('');
  });

  it('toont het aantal en de namen bij 1 vervallen inlog', () => {
    const c = cred({ rotation: { ...cred({}).rotation!, rotation_due: true } });
    const html = renderRotationSummary([c, cred({ id: 2, site_name: 'X' })]);
    expect(html).toContain('1 inlog vervallen');
    expect(html).toContain('Belastingdienst');
  });

  it('meervoud en meerdere namen', () => {
    const a = cred({ rotation: { ...cred({}).rotation!, rotation_due: true } });
    const b = cred({ id: 2, site_name: 'Bakker <b>', rotation: { ...cred({}).rotation!, rotation_due: true } });
    const html = renderRotationSummary([a, b]);
    expect(html).toContain('2 inlogs vervallen');
    expect(html).toContain('Belastingdienst');
    expect(html).toContain('Bakker &lt;b&gt;');
  });
});
