import { flushCloudSyncNow, pinLocalSyncKey } from "@/lib/cloudSync";
import { attendanceIdEq, type AttendanceId, type StoredAttendanceRow } from "@/lib/attendanceStorage";
import { endOpenBreak } from "@/lib/attendanceBreaks";
import { hasCheckOut } from "@/lib/attendanceSessions";

export const ATTENDANCE_PRESENCE_KEY = "erp_attendance_presence_v1";
export const ERP_ATTENDANCE_PRESENCE_EVENT = "erp-attendance-presence-changed";

export const PRESENCE_HEARTBEAT_MS = 15_000;
export const PRESENCE_STALE_MS = 45_000;
export const OFFLINE_AUTO_CHECKOUT_MS = 5 * 60 * 1000;
export const OFFLINE_CHECKOUT_NOTE = "خروج تلقائي بسبب انقطاع الإنترنت";

export type AttendancePresence = {
  id: string;
  employeeId: string;
  name: string;
  sessionId: string;
  workLocationId?: string;
  workLocationName?: string;
  heartbeatAtMs: number;
  updatedAtMs: number;
};

export type PresenceWatch =
  | { state: "online" }
  | { state: "unknown" }
  | { state: "offline-pending"; remainingMs: number; offlineForMs: number }
  | { state: "offline-due"; remainingMs: 0; offlineForMs: number };

export function loadPresence(): AttendancePresence[] {
  try {
    const raw = localStorage.getItem(ATTENDANCE_PRESENCE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AttendancePresence[];
    return Array.isArray(parsed) ? parsed.filter((row) => row && row.employeeId) : [];
  } catch {
    return [];
  }
}

function writePresence(rows: AttendancePresence[]) {
  localStorage.setItem(ATTENDANCE_PRESENCE_KEY, JSON.stringify(rows));
  try {
    window.setTimeout(() => {
      try {
        window.dispatchEvent(new Event(ERP_ATTENDANCE_PRESENCE_EVENT));
      } catch {
        /* ignore */
      }
    }, 0);
  } catch {
    /* ignore */
  }
}

export function persistPresence(rows: AttendancePresence[]) {
  writePresence(rows);
  pinLocalSyncKey(ATTENDANCE_PRESENCE_KEY);
  void flushCloudSyncNow().catch(() => {});
}

export function upsertPresenceHeartbeat(input: {
  employeeId: string;
  name: string;
  sessionId: AttendanceId;
  workLocationId?: string;
  workLocationName?: string;
}) {
  if (!input.employeeId || !input.sessionId) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  const ts = Date.now();
  const row: AttendancePresence = {
    id: input.employeeId,
    employeeId: input.employeeId,
    name: input.name,
    sessionId: String(input.sessionId),
    workLocationId: input.workLocationId,
    workLocationName: input.workLocationName,
    heartbeatAtMs: ts,
    updatedAtMs: ts,
  };
  persistPresence([row, ...loadPresence().filter((item) => item.employeeId !== input.employeeId)]);
}

export function clearPresence(employeeId: string) {
  if (!employeeId) return;
  const current = loadPresence();
  const next = current.filter((row) => row.employeeId !== employeeId);
  if (next.length === current.length) return;
  persistPresence(next);
}

export function presenceWatch(row: AttendancePresence | undefined, now = Date.now()): PresenceWatch {
  const beat = Number(row?.heartbeatAtMs);
  if (!row || !Number.isFinite(beat)) return { state: "unknown" };
  const age = now - beat;
  if (age <= PRESENCE_STALE_MS) return { state: "online" };
  const offlineForMs = age - PRESENCE_STALE_MS;
  const remainingMs = Math.max(0, OFFLINE_AUTO_CHECKOUT_MS - offlineForMs);
  if (remainingMs > 0) return { state: "offline-pending", remainingMs, offlineForMs };
  return { state: "offline-due", remainingMs: 0, offlineForMs };
}

export function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function offlineWarningFor(
  employeeId: string,
  presence: AttendancePresence[],
  now = Date.now(),
): Extract<PresenceWatch, { state: "offline-pending" | "offline-due" }> | null {
  const watch = presenceWatch(
    presence.find((row) => row.employeeId === employeeId),
    now,
  );
  return watch.state === "offline-pending" || watch.state === "offline-due" ? watch : null;
}

export function checkoutTimeLabel(now = new Date()) {
  return now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function applyOfflineInternetCheckout(
  rows: StoredAttendanceRow[],
  sessionId: AttendanceId,
  now = new Date(),
): StoredAttendanceRow[] {
  return rows.map((row) => {
    if (!attendanceIdEq(row.id, sessionId) || hasCheckOut(row)) return row;
    return {
      ...row,
      checkOut: checkoutTimeLabel(now),
      checkOutLocation: OFFLINE_CHECKOUT_NOTE,
      status: "active",
      notes: row.notes && row.notes !== OFFLINE_CHECKOUT_NOTE
        ? `${row.notes} — ${OFFLINE_CHECKOUT_NOTE}`
        : OFFLINE_CHECKOUT_NOTE,
      breaks: endOpenBreak(row.breaks),
    };
  });
}

export function dueOfflineCheckouts(
  attendance: StoredAttendanceRow[],
  presence: AttendancePresence[],
  now = Date.now(),
): AttendancePresence[] {
  return presence.filter((row) => {
    if (!row.workLocationId) return false;
    if (presenceWatch(row, now).state !== "offline-due") return false;
    const session = attendance.find((item) => attendanceIdEq(item.id, row.sessionId));
    return Boolean(session && !hasCheckOut(session) && session.workLocationId);
  });
}
