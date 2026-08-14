// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../assets/config.ts', () => ({
  API_BASE: '/kantoor-dashboard',
  PLANNING_TYPE_CFG: {
    jaarrekening: { code: 'JRK', label: 'Jaarrekening' },
  },
  PLANNING_STATUS_CFG: {
    open: { label: 'Open', class: 'p-status-open' },
    gereed: { label: 'Gereed', class: 'p-status-gereed' },
  },
}));

import { KcClientDetail } from '../assets/components/client-detail.ts';
import { store } from '../assets/store.ts';

function makeElement(client: any, planningItems: any[] = []) {
  document.body.innerHTML = '';
  const el = new KcClientDetail();
  document.body.appendChild(el);
  el.client = client;
  el.planningItems = planningItems;
  return el;
}

const fullClient = {
  id: 5,
  name: 'Voorbeeld BV',
  client_number: 'K-001',
  email: 'info@voorbeeld.nl',
  phone: '030-1234567',
  street: 'Hoofdstraat',
  house_number: 12,
  addition: 'A',
  postcode: '1234 AB',
  city: 'Utrecht',
  relation_manager: 'Anna',
  legal_form: 'bv',
  contacts: [{ name: 'Jan', email: 'jan@voorbeeld.nl', phone: '06-12345678' }],
};

beforeEach(() => {
  store.users = [{ id: 1, name: 'Anna' }];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('KcClientDetail', () => {
  it('toont kc-not-found zonder client', async () => {
    const el = makeElement(null);
    await el.updateComplete;
    expect(el.querySelector('kc-not-found')).toBeTruthy();
  });

  it('rendert klantgegevens inclusief klantnummer en rechtsvorm', async () => {
    const el = makeElement(fullClient);
    await el.updateComplete;
    const html = el.innerHTML;
    const text = el.textContent;
    expect(text).toContain('Voorbeeld BV');
    expect(text).toContain('Klantnummer: #K-001');
    expect(html).toContain('info@voorbeeld.nl');
    expect(html).toContain('030-1234567');
    expect(text).toContain('Hoofdstraat 12 A');
    expect(text).toContain('1234 AB Utrecht');
    expect(text).toContain('Medewerker: Anna');
    expect(text).toContain('Rechtsvorm: B.V.');
    expect(el.querySelector('[data-on="add-planning"][data-client="5"]')).toBeTruthy();
    expect(el.querySelector('[data-on="edit-client"][data-id="5"]')).toBeTruthy();
  });

  it('toont call-customer links voor contacten', async () => {
    const el = makeElement(fullClient);
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('<strong>Jan</strong>');
    const calls = el.querySelectorAll('[data-on="call-customer"]');
    expect(calls.length).toBe(2);
    expect(calls[0].getAttribute('data-phone')).toBe('030-1234567');
    expect(calls[1].getAttribute('data-phone')).toBe('06-12345678');
    expect(calls[1].getAttribute('data-client')).toBe('5');
  });

  it('toont streepje als er geen telefoon is', async () => {
    const el = makeElement({ id: 1, name: 'Zonder Tel', contacts: [] });
    await el.updateComplete;
    expect(el.textContent).toContain('—');
  });

  it('verbergt lege adres- en contactblokken', async () => {
    const el = makeElement({ id: 1, name: 'Minimaal' });
    await el.updateComplete;
    expect(el.innerHTML).not.toContain('Hoofdstraat');
  });

  it('toont "Vandaag jarig!" op de verjaardag', async () => {
    vi.setSystemTime(new Date('2026-08-14'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-08-14' });
    await el.updateComplete;
    expect(el.textContent).toContain('Vandaag jarig! (wordt 36 jaar)');
  });

  it('toont komende verjaardag binnen 14 dagen', async () => {
    vi.setSystemTime(new Date('2026-08-14'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-08-20' });
    await el.updateComplete;
    expect(el.textContent).toContain('Jarig over 6 dagen (wordt 36 jaar)');
  });

  it('toont "dag" enkelvoud bij 1 dag', async () => {
    vi.setSystemTime(new Date('2026-08-14'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-08-15' });
    await el.updateComplete;
    expect(el.textContent).toContain('Jarig over 1 dag');
  });

  it('toont geen verjaardagsblok ver voor de datum', async () => {
    vi.setSystemTime(new Date('2026-08-14'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-09-01' });
    await el.updateComplete;
    expect(el.querySelector('.p-birthday')).toBeNull();
  });

  it('rendert planningitems met medewerker, deadline en status', async () => {
    const el = makeElement(fullClient, [
      { id: 9, type: 'jaarrekening', typeCode: 'JRK', deadline: '2026-12-31', user_id: 1, status: 'open' },
    ]);
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('JRK');
    expect(html).toContain('31-12-2026');
    expect(html).toContain('Anna');
    expect(html).toContain('Open');
    expect(el.querySelector('[data-on="edit-planning"][data-id="9"]')).toBeTruthy();
  });

  it('toont lege-melding zonder planningitems', async () => {
    const el = makeElement(fullClient, []);
    await el.updateComplete;
    expect(el.textContent).toContain('Geen planningitems voor dit jaar.');
  });

  it('toont foutmelding bij renderfout', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const el = makeElement({ id: 1, name: 'Kapot', contacts: [null] });
    await el.updateComplete;
    expect(el.textContent).toContain('Fout bij laden klantgegevens.');
    spy.mockRestore();
  });
});
