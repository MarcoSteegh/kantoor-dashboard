// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  KcClientsList,
  getRecentIds,
} from '../assets/components/clients-list.ts';
import type { Client } from '../assets/store.ts';

function client(overrides: Partial<Client> = {}): Client {
  return {
    id: overrides.id ?? 1,
    name: overrides.name ?? 'Test BV',
    client_number: overrides.client_number,
    legal_form: overrides.legal_form,
    type: overrides.type,
    email: overrides.email,
    phone: overrides.phone,
    contacts: overrides.contacts ?? [],
    ...overrides,
  };
}

function makeList() {
  document.body.innerHTML = '';
  const el = new KcClientsList();
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('renderClientCard', () => {
  it('toont naam en klantnummer', async () => {
    const el = makeList();
    el.clients = [client({ legal_form: 'bv', client_number: 'K-9' })];
    await el.updateComplete;
    const text = el.textContent;
    expect(text).toContain('Test BV');
    expect(text).not.toContain('B.V.');
    expect(text).toContain('#K-9');
    expect(
      el.querySelector('[data-on="view-client"][data-id="1"]'),
    ).toBeTruthy();
    expect(
      el.querySelector('[data-on="edit-client"][data-id="1"]'),
    ).toBeTruthy();
  });

  it('toont geen rechtsvorm-markering voor organisaties zonder rechtsvorm', async () => {
    const el = makeList();
    el.clients = [client({ legal_form: undefined, type: 'organization' })];
    await el.updateComplete;
    expect(el.textContent).not.toContain('rechtsvorm onbekend');
  });

  it('rendert contactgegevens met mail- en bel-links', async () => {
    const el = makeList();
    el.clients = [
      client({
        contacts: [
          { name: 'Jan', email: 'jan@x.nl', phone: '06-1', role: 'directeur' },
        ],
      }),
    ];
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('>Jan</span>');
    expect(html).toContain('mailto:jan@x.nl');
    expect(el.querySelector('[data-phone="06-1"]')).toBeTruthy();
  });

  it('escapt kwaadaardige contact-data (geen HTML/attribuut-injectie)', async () => {
    const el = makeList();
    el.clients = [
      client({
        name: 'Test BV',
        contacts: [
          {
            name: '<img src=x onerror="alert(1)">',
            email: 'jan" onmouseover="alert(2)@x.nl',
            phone: '06-1',
            role: 'directeur',
          },
        ],
      }),
    ];
    await el.updateComplete;
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[onmouseover]')).toBeNull();
    expect(el.textContent).toContain('<img src=x onerror="alert(1)">');
    expect(el.textContent).toContain('jan" onmouseover="alert(2)@x.nl');
  });
});

describe('getRecentIds', () => {
  it('leest de recente klant-ids uit localStorage', () => {
    localStorage.setItem('recentClientIds', '[3,1]');
    expect(getRecentIds()).toEqual([3, 1]);
    expect(getRecentIds() instanceof Array).toBe(true);
  });
});

describe('KcClientsList', () => {
  it('toont een lege-melding zonder klanten', async () => {
    const el = makeList();
    await el.updateComplete;
    expect(el.textContent).toContain('Geen klanten gevonden.');
  });

  it('filtreert op zoekterm in naam en klantnummer', async () => {
    const el = makeList();
    el.clients = [
      client({ id: 1, name: 'Alpha BV' }),
      client({ id: 2, name: 'Beta BV', client_number: 'X-77' }),
      client({ id: 3, name: 'Gamma BV' }),
    ];
    el.search = 'x-77';
    await el.updateComplete;
    expect(el.textContent).toContain('Beta BV');
    expect(el.textContent).not.toContain('Alpha BV');
  });

  it('filtreert op type', async () => {
    const el = makeList();
    el.clients = [
      client({ id: 1, name: 'A', type: 'organization' }),
      client({ id: 2, name: 'B', type: 'person' }),
    ];
    el.typeFilter = 'person';
    await el.updateComplete;
    expect(el.textContent).toContain('B');
    expect(el.textContent).not.toContain('A');
  });

  it('verbergt gedeactiveerde klanten', async () => {
    const el = makeList();
    el.clients = [
      client({ id: 1, name: 'Actief BV', is_active: 1 }),
      client({ id: 2, name: 'Inactief BV', is_active: 0 }),
    ];
    await el.updateComplete;
    expect(el.textContent).toContain('Actief BV');
    expect(el.textContent).not.toContain('Inactief BV');
  });

  it('sorteert klanten alfabetisch', async () => {
    const el = makeList();
    el.clients = [
      client({ id: 1, name: 'Beta' }),
      client({ id: 2, name: 'alpha' }),
    ];
    await el.updateComplete;
    const names = Array.from(el.querySelectorAll('.p-client-card')).map(
      (c) => (c.querySelector('strong') as HTMLElement).textContent,
    );
    expect(names).toEqual(['alpha', 'Beta']);
  });

  it('toont een laad-melding als er meer dan 50 klanten zijn', async () => {
    const el = makeList();
    el.clients = Array.from({ length: 60 }, (_, i) =>
      client({ id: i + 1, name: `Klant ${i}` }),
    );
    await el.updateComplete;
    expect(el.querySelectorAll('.p-client-card').length).toBe(50);
    expect(el.textContent).toContain('10 van 60 klanten');
  });

  it('laadt meer klanten bij scrollen', async () => {
    const scroll = document.createElement('div');
    scroll.className = 'view-scroll';
    document.body.appendChild(scroll);
    const el = new KcClientsList();
    scroll.appendChild(el);
    el.clients = Array.from({ length: 60 }, (_, i) =>
      client({ id: i + 1, name: `Klant ${i}` }),
    );
    await el.updateComplete;
    expect(el.querySelectorAll('.p-client-card').length).toBe(50);

    Object.defineProperty(scroll, 'scrollHeight', {
      value: 2000,
      configurable: true,
    });
    Object.defineProperty(scroll, 'clientHeight', {
      value: 500,
      configurable: true,
    });
    Object.defineProperty(scroll, 'scrollTop', {
      value: 1300,
      configurable: true,
    });
    scroll.dispatchEvent(new Event('scroll'));
    await el.updateComplete;
    expect(el.querySelectorAll('.p-client-card').length).toBe(60);
  });

  it('toont een foutmelding bij een renderfout', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = makeList();
    el.clients = [
      client({
        contacts: [
          null as unknown as {
            name: string;
            email: string;
            phone: string;
            role: string;
          },
        ],
      }),
    ];
    await el.updateComplete;
    expect(el.textContent).toContain('Fout bij laden klanten.');
    spy.mockRestore();
  });
});
