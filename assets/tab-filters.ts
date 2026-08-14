export interface TabFilters {
  user: string;
  status: string;
  type: string;
  priority: string;
  search: string;
}

const FILTER_IDS = ['filter-user', 'filter-status', 'filter-type', 'filter-priority', 'search-input'] as const;
const DOSS_TABS = new Set(['kanban', 'calendar', 'summary']);

const tabFilters: Record<string, TabFilters> = {};

function readValue(id: string): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  return el ? el.value : '';
}

function setValue(id: string, value: string): void {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  if (el) el.value = value;
}

export function saveTabFilters(tab: string): void {
  if (!DOSS_TABS.has(tab)) return;
  tabFilters[tab] = {
    user: readValue('filter-user'),
    status: readValue('filter-status'),
    type: readValue('filter-type'),
    priority: readValue('filter-priority'),
    search: readValue('search-input'),
  };
}

export function applyTabFilters(tab: string): void {
  if (!DOSS_TABS.has(tab)) return;
  const f = tabFilters[tab];
  if (!f) return;
  setValue('filter-user', f.user);
  setValue('filter-status', f.status);
  setValue('filter-type', f.type);
  setValue('filter-priority', f.priority);
  setValue('search-input', f.search);
}

export function clearTabFilters(): void {
  for (const key of Object.keys(tabFilters)) delete tabFilters[key];
}
