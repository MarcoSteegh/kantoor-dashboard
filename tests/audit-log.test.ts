// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { KcAuditLog } from '../assets/components/audit-log.ts';
import type { AuditEntry } from '../assets/store.ts';

function makeElement(overrides: Partial<{ rows: Array<Partial<AuditEntry>>; page: number; total: number; loading: boolean }> = {}) {
  document.body.innerHTML = '';
  const el = new KcAuditLog();
  document.body.appendChild(el);
  el.rows = (overrides.rows ?? []) as AuditEntry[];
  el.page = overrides.page ?? 1;
  el.total = overrides.total ?? 0;
  el.loading = overrides.loading ?? false;
  return el;
}

describe('KcAuditLog', () => {
  it('toont laad-status', async () => {
    const el = makeElement({ loading: true });
    await el.updateComplete;
    expect(el.textContent).toContain('Laden...');
  });

  it('toont lege-melding zonder rijen', async () => {
    const el = makeElement();
    await el.updateComplete;
    expect(el.textContent).toContain('Geen logboekregels.');
  });

  it('rendert rijen met datum, gebruiker en omschrijving', async () => {
    const el = makeElement({
      rows: [{
        created_at: '2026-08-14 10:00:00',
        user_name: 'Anna',
        action: 'update',
        entity_type: 'task',
        entity_id: 7,
        summary: 'Deadline gewijzigd',
        ip_address: '192.168.1.5',
      }],
    });
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('Anna');
    expect(html).toContain('update');
    expect(html).toContain('task');
    expect(html).toContain('>7<');
    expect(html).toContain('Deadline gewijzigd');
    expect(html).toContain('192.168.1.5');
  });

  it('vervangt lokale IP-adressen en toont streepjes voor ontbrekende velden', async () => {
    const el = makeElement({
      rows: [{ created_at: '2026-08-14 10:00:00', user_name: null, action: 'create', entity_type: 'user', entity_id: null, summary: 'Aangemaakt', ip_address: '::1' }],
    });
    await el.updateComplete;
    const html = el.innerHTML;
    expect(html).toContain('lokaal');
    expect(html).not.toContain('::1');
    expect(html).toContain('>-<');
  });

  it('toont paginainformatie en zet knoppen op basis van pagina', async () => {
    const el = makeElement({ page: 2, total: 120, rows: [{}] });
    await el.updateComplete;
    expect(el.textContent).toContain('Pagina 2 van 3 (120 totaal)');
    const prev = el.querySelector('#audit-prev') as HTMLButtonElement;
    const next = el.querySelector('#audit-next') as HTMLButtonElement;
    expect(prev.disabled).toBe(false);
    expect(next.disabled).toBe(false);
  });

  it('schakelt de vorige-knop uit op pagina 1 en volgende op de laatste', async () => {
    const el = makeElement({ page: 1, total: 50, rows: [{}] });
    await el.updateComplete;
    expect((el.querySelector('#audit-prev') as HTMLButtonElement).disabled).toBe(true);
    expect((el.querySelector('#audit-next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('dispatched page-change bij klikken op de knoppen', async () => {
    const el = makeElement({ page: 2, total: 120, rows: [{}] });
    await el.updateComplete;
    const onPage = vi.fn();
    el.addEventListener('page-change', onPage);
    (el.querySelector('#audit-next') as HTMLButtonElement).click();
    expect(onPage).toHaveBeenCalledWith(expect.objectContaining({ detail: { page: 3 } }));
    (el.querySelector('#audit-prev') as HTMLButtonElement).click();
    expect(onPage).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { page: 1 } }));
  });

  it('geeft één pagina bij lege total', async () => {
    const el = makeElement({ page: 1, total: 0, rows: [{}] });
    await el.updateComplete;
    expect(el.textContent).toContain('Pagina 1 van 1 (0 totaal)');
  });
});
