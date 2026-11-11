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
    createdBy: rawTask.created_by == null ? null : Number(rawTask.created_by),
    rejectedAt: rawTask.rejected_at ?? null,
    rejectedBy: rawTask.rejected_by == null ? null : Number(rawTask.rejected_by),
    rejectionReason: rawTask.rejection_reason ?? null,
    originalAssignee: rawTask.original_assignee == null ? null : Number(rawTask.original_assignee),
  };
}