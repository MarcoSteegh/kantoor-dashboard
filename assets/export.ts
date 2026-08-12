import { store } from './store.ts';
import { formatDateNL } from './utils.ts';
import { buildIcs, icsStatusFor } from './ics.ts';

function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function downloadCSV(filename: string, csv: string): void {
  const bom = '\uFEFF';
  downloadTextFile(filename, bom + csv, 'text/csv;charset=utf-8;');
}

function escapeCSV(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return '"' + val.replace(/"/g, '""') + '"';
  }
  return val;
}

/**
 * Exporteert de planning-deadlines uit de huidige (gefilterde) weergave als
 * een agenda-bestand. Door het medewerker-filter te kiezen krijg je de
 * agenda per medewerker.
 */
export function exportPlanningICS(): void {
  const events = store.planningItems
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
  const items = store.planningItems;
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
  const clients = store.planningClients;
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
