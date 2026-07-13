import { STATUSES, PRIORITIES, dossierTypes } from './config.ts';
import { getSortedUsers } from './utils.ts';
import type { User } from './store.ts';

type OptionItem = { value: string; label: string };

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function fillSelect(selectId: string, items: OptionItem[], placeholder?: string): void {
  const sel = byId<HTMLSelectElement>(selectId);
  if (!sel) return;
  sel.innerHTML = '';
  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    sel.appendChild(opt);
  }
  items.forEach(({ value, label }) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    sel.appendChild(opt);
  });
}

function fillUserSelectInternal(sel: HTMLSelectElement | null, users: User[], placeholder?: string): void {
  if (!sel) return;
  sel.innerHTML = '';
  if (placeholder) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = placeholder;
    sel.appendChild(opt);
  }
  users.forEach(u => {
    const opt = document.createElement('option');
    opt.value = String(u.id);
    opt.textContent = u.name;
    sel.appendChild(opt);
  });
}

export function fillUserSelects(): void {
  const sortedUsers = getSortedUsers();
  const taskUserSel = byId<HTMLSelectElement>('task-user');
  const filterUserSel = byId<HTMLSelectElement>('filter-user');
  const removeSel = byId<HTMLSelectElement>('remove-user-select');
  const planFilter = byId<HTMLSelectElement>('planning-filter-user');

  const prevTaskVal = taskUserSel?.value;
  const prevFilterVal = filterUserSel?.value;
  const prevRemoveVal = removeSel?.value;

  fillUserSelectInternal(taskUserSel, sortedUsers);
  fillUserSelectInternal(filterUserSel, sortedUsers, 'Alle medewerkers');
  fillUserSelectInternal(removeSel, sortedUsers, 'Kies een medewerker');
  fillUserSelectInternal(planFilter, sortedUsers, 'Alle medewerkers');

  const matches = (sel: HTMLSelectElement | null, val: string | undefined): boolean =>
    !!sel && val !== undefined && [...sel.options].some(o => o.value === val);
  if (taskUserSel) taskUserSel.value = matches(taskUserSel, prevTaskVal) ? prevTaskVal! : String(sortedUsers[0]?.id ?? '');
  if (filterUserSel) filterUserSel.value = matches(filterUserSel, prevFilterVal) ? prevFilterVal! : '';
  if (removeSel) removeSel.value = matches(removeSel, prevRemoveVal) ? prevRemoveVal! : '';
}

export function rebuildReassignSelect(): void {
  const userSel = byId<HTMLSelectElement>('remove-user-select');
  if (!userSel) return;
  const current = userSel.value;
  fillUserSelectInternal(userSel, getSortedUsers(), 'Kies een medewerker');
  userSel.value = current;
}

export function fillDossierTypeSelects(): void {
  const items = dossierTypes.map((t: string) => ({ value: t, label: t }));
  fillSelect('filter-type', items, 'Alle types');
  fillSelect('dossier-type', items);
}

export function fillStatusSelects(): void {
  const items = STATUSES.map((s: string) => ({ value: s, label: s }));
  fillSelect('filter-status', items, 'Alle statussen');
  fillSelect('task-status', items);
}

export function fillPrioritySelects(): void {
  const items = PRIORITIES.map((p: string) => ({ value: p, label: p }));
  fillSelect('filter-priority', items, 'Alle prioriteiten');
  fillSelect('task-priority', items);
}