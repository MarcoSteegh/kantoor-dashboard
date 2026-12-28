import { store } from './store.ts';
import { formatDateNL } from './utils.ts';
import { buildIcs, icsStatusFor } from './ics.ts';
import type { PlanningItem } from './store.ts';

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Niet direct intrekken: sommige browsers breken de download dan af.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCSV(filename: string, csv: string): void {
  const bom = '\uFEFF';
  downloadTextFile(filename, bom + csv, 'text/csv;charset=utf-8;');
}

function escapeCSV(val: string): string {
  let out = val;
  // CSV-injectie (OWASP): formules aan het celbegin neutraliseren met een apostrof.
  if (/^[=+\-@\t\r]/.test(out)) out = "'" + out;
  // RFC 4180: cellen met komma, aanhalingsteken, LF of CR moeten geciteerd worden.
  if (out.includes(',') || out.includes('"') || out.includes('\n') || out.includes('\r')) {
    return '"' + out.replace(/"/g, '""') + '"';
  }
  return out;
}

interface PlanningListFilter {
  userId: number;
  statusFilter: string;
  clientId: number;
  clientType: string;
  search: string;
}

/**
 * Haalt de actieve planning-filters op. Bron van de waarheid is het levende
 * <kc-planning-list>-component (zoals gesorteerd/gefilterd in beeld);
 * valt terug op de filter-selects als het component niet aanwezig is.
 */
function currentPlanningFilter(): PlanningListFilter {
  const list = document.querySelector<HTMLElement & Partial<PlanningListFilter>>('kc-planning-list');
  if (list) {
    return {
      userId: typeof list.userId === 'number' ? list.userId : 0,
      statusFilter: typeof list.statusFilter === 'string' ? list.statusFilter : '',
      clientId: typeof list.clientId === 'number' ? list.clientId : 0,
      clientType: typeof list.clientType === 'string' ? list.clientType : '',
      search: typeof list.search === 'string' ? list.search : '',
    };
  }
  const uid = (document.getElementById('planning-filter-user') as HTMLSelectElement | null)?.value;
  const status = (document.getElementById('planning-filter-status') as HTMLSelectElement | null)?.value;
  const cid = (document.getElementById('planning-filter-client') as HTMLSelectElement | null)?.value;
  const ctype = (document.getElementById('planning-filter-client-type') as HTMLSelectElement | null)?.value;
  const txt = (document.getElementById('planning-search') as HTMLInputElement | null)?.value;
  return {
    userId: Number(uid) || 0,
    statusFilter: status || '',
    clientId: Number(cid) || 0,
    clientType: ctype || '',
    search: txt || '',
  };
}

/** Dezelfde filterlogica als <kc-planning-list> (assets/components/planning-list.ts). */
function filteredPlanningItems(): PlanningItem[] {
  const f = currentPlanningFilter();
  const search = f.search.toLowerCase().trim();
  return store.planningItems.filter(pi => {
    if (f.userId && pi.user_id !== f.userId) return false;
    if (f.statusFilter && pi.status !== f.statusFilter) return false;
    if (f.clientId && pi.client_id !== f.clientId) return false;
    if (f.clientType) {
      const client = store.planningClients.find(c => c.id === pi.client_id);
      if (!client || client.type !== f.clientType) return false;
    }
    if (search) {
      const clientName = (pi.client_name || '').toLowerCase();
      const notes = (pi.notes || '').toLowerCase();
      const typeCode = (pi.typeCode || '').toLowerCase();
      if (!clientName.includes(search) && !notes.includes(search) && !typeCode.includes(search)) return false;
    }
    return true;
  });
}

/**
 * Exporteert de planning-deadlines uit de huidige (gefilterde) weergave als
 * een agenda-bestand. Door het medewerker-filter te kiezen krijg je de
 * agenda per medewerker.
 */
export function exportPlanningICS(): void {
  const events = filteredPlanningItems()
    .filter(pi => pi.deadline)
    .map(pi => ({
      uid: `planning-${pi.id}@fisc-account.nl`,
      date: pi.deadline,
      summary: [pi.typeLabel || pi.typeCode || pi.type, pi.client_name].filter(Boolean).join(' – '),
      description: pi.notes || '',
      status: icsStatusFor(pi.status),
    }));
  const year = store.planningYear || new Date().getFullYear();
  const calendar = buildIcs(events, `Planning Fisc-Account ${year}`, new Date());
  downloadTextFile(`agenda-planning-${year}.ics`, calendar, 'text/calendar;charset=utf-8;');
}

export function exportPlanning(): void {
  const items = filteredPlanningItems();
  const headers = ['Klant', 'Type', 'Deadline', 'Status', 'Medewerker', 'Notities'];
  const rows = items.map(pi => {
    const user = store.users.find(u => u.id === pi.user_id);
    return [
      pi.client_name || '',
      pi.typeCode || '',
      formatDateNL(pi.deadline),
      pi.statusLabel || pi.status,
      user?.name || '',
      pi.notes || '',
    ].map(escapeCSV).join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  downloadCSV(`planning-${new Date().getFullYear()}.csv`, csv);
}

export function exportClients(): void {
  const clients = store.planningClients.filter((c) => c.is_active !== 0);
  const headers = ['Naam', 'Klantnummer', 'Type', 'E-mail', 'Telefoon', 'Adres', 'Postcode', 'Plaats'];
  const rows = clients.map(c => {
    return [
      c.name || '',
      c.client_number || '',
      c.type === 'organization' ? 'Organisatie' : 'Persoon',
      c.email || '',
      c.phone || '',
      [c.street || '', c.house_number || '', c.addition || ''].filter(Boolean).join(' '),
      c.postcode || '',
      c.city || '',
    ].map(escapeCSV).join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  downloadCSV(`klanten-${new Date().toISOString().split('T')[0]}.csv`, csv);
}
