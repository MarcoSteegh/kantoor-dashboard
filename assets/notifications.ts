import { store } from './store.ts';
import { showNotice } from './render.ts';

export function checkDeadlines(): void {
  if (!store.currentUser) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(nextWeek.getDate() + 7);

  const userTasks = store.tasks.filter(t =>
    t.userId === store.currentUser?.id &&
    t.status !== 'Afgerond' &&
    t.deadline
  );

  const overdue = userTasks.filter(t => {
    const d = new Date(t.deadline!);
    return d < today;
  });

  const dueToday = userTasks.filter(t => {
    const d = new Date(t.deadline!);
    return d.getTime() === today.getTime();
  });

  const dueTomorrow = userTasks.filter(t => {
    const d = new Date(t.deadline!);
    return d.getTime() === tomorrow.getTime();
  });

  const dueThisWeek = userTasks.filter(t => {
    const d = new Date(t.deadline!);
    return d > tomorrow && d <= nextWeek;
  });

  if (overdue.length > 0) {
    showNotice(`${overdue.length} taak${overdue.length === 1 ? '' : 'en'} verlopen!`, 'error');
  }
  if (dueToday.length > 0) {
    showNotice(`${dueToday.length} taak${dueToday.length === 1 ? '' : 'en'} deadline vandaag.`, 'info');
  }
  if (dueTomorrow.length > 0) {
    showNotice(`${dueTomorrow.length} taak${dueTomorrow.length === 1 ? '' : 'en'} deadline morgen.`, 'info');
  }
  if (dueThisWeek.length > 0 && dueThisWeek.length <= 5) {
    const names = dueThisWeek.map(t => t.title).slice(0, 3);
    const extra = dueThisWeek.length > 3 ? ` en ${dueThisWeek.length - 3} meer` : '';
    showNotice(`Deze week: ${names.join(', ')}${extra}.`, 'info');
  }
}
