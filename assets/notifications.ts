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

  const fmt = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayS = fmt(today);
  const tomorrowS = fmt(tomorrow);
  const nextWeekS = fmt(nextWeek);

  const userTasks = store.tasks.filter(t =>
    t.userId === store.currentUser?.id &&
    t.status !== 'Afgerond' &&
    t.deadline
  );

  const overdue = userTasks.filter(t => (t.deadline as string) < todayS);
  const dueToday = userTasks.filter(t => t.deadline === todayS);
  const dueTomorrow = userTasks.filter(t => t.deadline === tomorrowS);
  const dueThisWeek = userTasks.filter(t =>
    (t.deadline as string) > tomorrowS && (t.deadline as string) <= nextWeekS
  );

  if (overdue.length > 0) {
    showNotice(`${overdue.length} ${overdue.length === 1 ? 'taak' : 'taken'} verlopen!`, 'error');
  }
  const quick: string[] = [];
  if (dueToday.length > 0) quick.push(`${dueToday.length} vandaag`);
  if (dueTomorrow.length > 0) quick.push(`${dueTomorrow.length} morgen`);
  if (dueThisWeek.length > 0) quick.push(`${dueThisWeek.length} deze week`);
  if (quick.length > 0) {
    showNotice(`Deadlines: ${quick.join(', ')}.`, 'info');
  }
}
