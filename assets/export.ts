import { store } from './store.ts';
import { formatDateNL } from './utils.ts';

function downloadCSV(filename: string, csv: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCSV(val: string): string {
  if (val.includes(',') || val.includes('"') || val.includes('\n')) {
    return '"' + val.replace(/"/g, '""') + '"';
  }
  return val;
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
