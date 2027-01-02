import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_hr_task_notifications_v1";
export const TASK_NOTIFICATIONS_CHANGED_EVENT = "erp-hr-task-notifications-updated";
const MAX_ROWS = 300;

export const TASK_NOTIFY_ADMIN = "admin";

export type TaskNotification = {
  id: string;
  taskId: string;
  taskCode: string;
  /** "admin" أو employeeId */
  to: string;
  title: string;
  body: string;
  at: string;
  readBy: string[];
};

export function loadTaskNotifications(): TaskNotification[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TaskNotification[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveTaskNotifications(rows: TaskNotification[]) {
  void writeBusinessRaw(KEY, JSON.stringify(rows.slice(0, MAX_ROWS)));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TASK_NOTIFICATIONS_CHANGED_EVENT));
}

export function pushTaskNotifications(
  items: Omit<TaskNotification, "id" | "at" | "readBy">[],
  now = new Date(),
) {
  const recipients = items.filter((n) => n.to);
  if (!recipients.length) return;
  const stamp = now.getTime();
  const created = recipients.map((n, i) => ({
    ...n,
    body: n.body.length > 160 ? `${n.body.slice(0, 157)}…` : n.body,
    id: `TN-${stamp}-${i}-${Math.random().toString(36).slice(2, 6)}`,
    at: now.toISOString(),
    readBy: [],
  }));
  saveTaskNotifications([...created, ...loadTaskNotifications()]);
}

export type TaskNotificationViewer = { isAdmin: boolean; employeeId?: string };

function readerKey(viewer: TaskNotificationViewer) {
  return viewer.isAdmin ? TASK_NOTIFY_ADMIN : viewer.employeeId || "";
}

export function taskNotificationsFor(
  viewer: TaskNotificationViewer,
  rows: TaskNotification[] = loadTaskNotifications(),
): (TaskNotification & { read: boolean })[] {
  const reader = readerKey(viewer);
  if (!reader) return [];
  return rows
    .filter((n) => (viewer.isAdmin && n.to === TASK_NOTIFY_ADMIN) || (viewer.employeeId && n.to === viewer.employeeId))
    .map((n) => ({ ...n, read: Array.isArray(n.readBy) && n.readBy.includes(reader) }));
}

export function markTaskNotificationsRead(viewer: TaskNotificationViewer, ids?: string[]) {
  const reader = readerKey(viewer);
  if (!reader) return;
  const mine = new Set(taskNotificationsFor(viewer).map((n) => n.id));
  const target = ids ? new Set(ids.filter((id) => mine.has(id))) : mine;
  let changed = false;
  const next = loadTaskNotifications().map((n) => {
    if (!target.has(n.id) || n.readBy.includes(reader)) return n;
    changed = true;
    return { ...n, readBy: [...n.readBy, reader] };
  });
  if (changed) saveTaskNotifications(next);
}
