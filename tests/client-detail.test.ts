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
import type { Task, Client, PlanningItem } from '../assets/store.ts';

function makeElement(client: Partial<Client> | null = null, planningItems: PlanningItem[] = []) {
  document.body.innerHTML = '';
  const el = new KcClientDetail();
  document.body.appendChild(el);
  el.client = client as Client | null;
  el.planningItems = planningItems;
  el.planningYear = 2026;
  return el;
}

function task(over: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: 'Jaarrekening 2026',
    status: 'Actief',
    deadline: '2026-12-31',
    userId: 1,
    notes: '',
    meta: { client: 'Voorbeeld BV', dossierNumber: 'D-2026-001', dossierType: 'Jaarrekening', priority: 'Normaal', progress: 0, note: '' },
    user: 'Anna',
    ...over,
  };
}

const fullClient = {
  id: 5,
  name: 'Voorbeeld BV',
  client_number: 'K-001',
  email: 'info@voorbeeld.nl',
  phone: '030-1234567',
  street: 'Hoofdstraat',
  house_number: '12',
  addition: 'A',
  postcode: '1234 AB',
  city: 'Utrecht',
  relation_manager: 'Anna',
  accountant: 'Anna Account',
  assistant_accountant: 'Piet Assistant',
  legal_form: 'bv',
  contacts: [{ name: 'Jan', email: 'jan@voorbeeld.nl', phone: '06-12345678', role: 'Directeur' }],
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
    const labels = Array.from(el.querySelectorAll('.p-client-info-label')).map((dt) =>
      (dt.textContent || '').replace(/\s+/g, ' ').trim(),
    );
    expect(labels).toContain('Relatiebeheerder');
    expect(labels).toContain('Assistent');
    expect(text).toContain('Anna Account');
    expect(text).toContain('Piet Assistant');
    expect(text).not.toContain('Medewerker:');
    expect(text).toContain('Rechtsvorm: B.V.');
    expect(el.querySelector('[data-on="add-planning"][data-client="5"]')).toBeTruthy();
    expect(el.querySelector('[data-on="edit-client"][data-id="5"]')).toBeTruthy();
  });

  it('toont call-customer links voor contacten', async () => {
    const el = makeElement(fullClient);
    await el.updateComplete;
    expect(el.querySelector('.p-client-contacts strong')?.textContent).toBe('Jan');
    const calls = el.querySelectorAll('[data-on="call-customer"]');
    expect(calls.length).toBe(2);
    expect(calls[0].getAttribute('data-phone')).toBe('030-1234567');
    expect(calls[1].getAttribute('data-phone')).toBe('06-12345678');
    expect(calls[1].getAttribute('data-client')).toBe('5');
  });

  it('verbergt lege velden zonder streepje of leeg infoblok', async () => {
    const el = makeElement({ id: 1, name: 'Zonder Tel', contacts: [] });
    await el.updateComplete;
    expect(el.textContent).not.toContain('—');
    expect(el.textContent).not.toContain('Telefoon');
    expect(el.querySelector('.p-client-info-card')).toBeNull();
  });

  it('toont alleen gevulde info-items', async () => {
    const el = makeElement({ id: 1, name: 'Alleen Mail', email: 'a@b.nl', contacts: [] });
    await el.updateComplete;
    const labels = Array.from(el.querySelectorAll('.p-client-info-label')).map((dt) =>
      (dt.textContent || '').replace(/\s+/g, ' ').trim(),
    );
    expect(labels).toEqual(['E-mail']);
    expect(el.textContent).not.toContain('Telefoon');
  });

  it('ontsnapt HTML in de contactnaam (geen XSS)', async () => {
    const payload = '<img src=x onerror="window.__xss=1">alert(1)';
    const el = makeElement({ id: 1, name: 'X', contacts: [{ name: payload, email: '', phone: '', role: 'Test' }] });
    await el.updateComplete;
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('[onerror]')).toBeNull();
    expect(el.querySelector('script')).toBeNull();
    expect((window as { __xss?: number }).__xss).toBeUndefined();
    expect(el.textContent).toContain(payload);
  });

  it('behandelt een vijandig telefoonnummer als attribuutwaarde, niet als HTML', async () => {
    const phone = '" autofocus onfocus="alert(1)';
    const el = makeElement({ id: 1, name: 'X', contacts: [{ name: 'Mallory', email: '', phone, role: 'Test' }] });
    await el.updateComplete;
    const call = el.querySelector('[data-on="call-customer"]');
    expect(call).toBeTruthy();
    expect(call?.getAttribute('data-phone')).toBe(phone);
    expect(el.querySelector('[autofocus]')).toBeNull();
    expect(el.querySelector('[onfocus]')).toBeNull();
  });

  it('levert contact-e-mail onschadelijk op als mailto-href', async () => {
    const email = 'x@y.nl"onclick="alert(1)';
    const el = makeElement({ id: 1, name: 'X', contacts: [{ name: 'E', email, phone: '', role: 'Test' }] });
    await el.updateComplete;
    const link = el.querySelector('a[href^="mailto:"]');
    expect(link).toBeTruthy();
    expect(link?.getAttribute('href')).toBe(`mailto:${email}`);
    expect(link?.hasAttribute('onclick')).toBe(false);
  });

  it('rendert meerdere contactpersonen als aparte rijen', async () => {
    const el = makeElement({ id: 1, name: 'X', contacts: [
      { name: 'Jan', email: '', phone: '', role: 'Test' },
      { name: 'Piet', email: '', phone: '', role: 'Test' },
    ] });
    await el.updateComplete;
    expect(el.textContent).toContain('Jan');
    expect(el.textContent).toContain('Piet');
    const rows = el.querySelectorAll('.p-client-contacts .p-client-contact');
    expect(rows.length).toBe(2);
    expect(el.querySelectorAll('.p-client-contacts strong').length).toBe(2);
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

  it('viert 29 februari op 28 februari in een schrikkel-vrij jaar', async () => {
    vi.setSystemTime(new Date('2026-02-28'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-02-29' });
    await el.updateComplete;
    expect(el.textContent).toContain('Vandaag jarig! (wordt 36 jaar)');
  });

  it('viert 29 februari op 29 februari in een schrikkeljaar', async () => {
    vi.setSystemTime(new Date('2028-02-29'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-02-29' });
    await el.updateComplete;
    expect(el.textContent).toContain('Vandaag jarig! (wordt 38 jaar)');
  });

  it('toont pas later de volgende 28-februari-verjaardag ná het schrikkeljaar', async () => {
    vi.setSystemTime(new Date('2028-03-01'));
    const el = makeElement({ id: 1, name: 'X', birthdate: '1990-02-29' });
    await el.updateComplete;
    expect(el.querySelector('.p-birthday')).toBeNull();
  });

  it('rendert planningitems met medewerker, deadline en status', async () => {
    const el = makeElement(fullClient, [
      { id: 9, client_id: 5, type: 'jaarrekening', typeCode: 'JRK', year: 2026, deadline: '2026-12-31', user_id: 1, status: 'open', notes: '' },
    ]);
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('JRK');
    expect(html).toContain('31-12-2026');
    expect(html).toContain('Anna');
    expect(html).toContain('Open');
    expect(el.querySelector('[data-on="edit-planning"][data-id="9"]')).toBeTruthy();
  });

  it('toont het jaartal bij de planning en een lege-melding zonder planningitems', async () => {
    const el = makeElement(fullClient, []);
    await el.updateComplete;
    expect(el.textContent).toContain('Planning 2026');
    expect(el.textContent).toContain('Geen planningitems voor 2026.');
    el.planningYear = 2027;
    await el.updateComplete;
    expect(el.textContent).toContain('Planning 2027');
    expect(el.textContent).toContain('Geen planningitems voor 2027.');
  });

  it('toont een BTW-reeks-actie voor klanten met BTW en verbergt die bij regime geen', async () => {
    const el = makeElement(fullClient, []);
    await el.updateComplete;
    expect(el.querySelector('[data-on="open-btw-series"]')).not.toBeNull();

    const noBtw = makeElement({ ...fullClient, btw_regime: 'none' }, []);
    await noBtw.updateComplete;
    expect(noBtw.querySelector('[data-on="open-btw-series"]')).toBeNull();
  });

  it('toont alle jaren met jaartallen bij de planning en een bijbehorende schakelaar', async () => {
    const el = makeElement(fullClient, [
      { id: 9, client_id: 5, type: 'btw_q4', typeCode: 'BTW Q4', year: 2026, deadline: '2027-01-31', user_id: 1, status: 'open', notes: '' },
      { id: 10, client_id: 5, type: 'btw_q1', typeCode: 'BTW Q1', year: 2027, deadline: '2027-04-30', user_id: 1, status: 'open', notes: '' },
    ]);
    el.showAllYears = true;
    await el.updateComplete;
    expect(el.textContent).toContain('Planning alle jaren');
    expect(el.querySelectorAll('.p-client-planning-year')).toHaveLength(2);
    expect(el.querySelector('[data-on="toggle-client-all-years"]')).not.toBeNull();
    el.planningItems = [];
    await el.updateComplete;
    expect(el.textContent).toContain('Geen planningitems voor alle jaren.');
  });

  it('toont taken van de klant in de Taken-sectie', async () => {
    store.tasks = [
      task({ id: 1, title: 'Jaarrekening 2026', deadline: '2026-12-31', meta: { client: 'Voorbeeld BV', dossierNumber: 'D-2026-001', dossierType: 'Jaarrekening', priority: 'Normaal', progress: 0, note: '' } }),
      task({ id: 2, title: 'BTW-aangifte', deadline: '2026-10-01', user: 'Bram' }),
    ];
    const el = makeElement(fullClient);
    await el.updateComplete;
    const text = el.textContent || '';
    expect(text).toContain('Taken (2)');
    expect(text).toContain('Jaarrekening 2026');
    expect(text).toContain('D-2026-001');
    expect(text).toContain('BTW-aangifte');
    expect(text).toContain('31-12-2026');
    expect(text).toContain('Bram');
    store.tasks = [];
  });

  it('matcht taken op klantnaam ongeacht hoofdletters en tekens', async () => {
    store.tasks = [
      task({ id: 1, title: 'IB-aangifte', meta: { client: 'vÖörbeeld bv', dossierNumber: '', dossierType: 'IB', priority: 'Normaal', progress: 0, note: '' } }),
      task({ id: 2, title: 'VPB-aangifte', meta: { client: 'Andere BV', dossierNumber: '', dossierType: 'VPB', priority: 'Normaal', progress: 0, note: '' } }),
    ];
    const el = makeElement(fullClient);
    await el.updateComplete;
    const text = el.textContent || '';
    expect(text).toContain('IB-aangifte');
    expect(text).not.toContain('VPB-aangifte');
    store.tasks = [];
  });

  it('sorteert taken op deadline, taken zonder datum laatst', async () => {
    store.tasks = [
      task({ id: 1, title: 'Geen datum', deadline: null }),
      task({ id: 2, title: 'Later', deadline: '2026-09-01' }),
      task({ id: 3, title: 'Eerder', deadline: '2026-03-01' }),
    ];
    const el = makeElement(fullClient);
    await el.updateComplete;
    const tds = Array.from(el.querySelectorAll<HTMLTableCellElement>('#client-tasks-table tbody tr td:first-child')).map(td => td.textContent);
    expect(tds).toEqual(['Eerder', 'Later', 'Geen datum']);
    store.tasks = [];
  });

  it('toont lege-melding in de Taken-sectie zonder taken', async () => {
    store.tasks = [];
    const el = makeElement(fullClient);
    await el.updateComplete;
    expect(el.textContent).toContain('Taken (0)');
    expect(el.textContent).toContain('Geen taken voor deze klant.');
  });

  it('biedt een "Naar Taken"-knop met de klantnaam', async () => {
    store.tasks = [];
    const el = makeElement(fullClient);
    await el.updateComplete;
    const btn = el.querySelector('[data-on="open-client-tasks"]');
    expect(btn).toBeTruthy();
    expect(btn?.getAttribute('data-client-name')).toBe('Voorbeeld BV');
  });
});
