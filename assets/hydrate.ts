import { parseTaskMeta } from './utils.ts';
import type { RawTask, Task, User } from './store.ts';

export function hydrateTask(rawTask: RawTask, users: User[]): Task {
  const meta = parseTaskMeta(rawTask.notes || '', rawTask.title || '');
  const uid = rawTask.user_id == null ? null : Number(rawTask.user_id);
  return {
    id: Number(rawTask.id),
    title: rawTask.title,
    status: rawTask.status,
    deadline: rawTask.deadline,
    userId: uid,
    notes: rawTask.notes || '',
    meta,
    user: uid != null ? (users.find(u => u.id === uid)?.name || 'Onbekend') : '',
  };
}