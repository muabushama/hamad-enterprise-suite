import { flushCloudSyncNow, pinLocalSyncKey } from "@/lib/cloudSync";
import {
  attendanceIdEq,
  loadAttendance,
  persistAttendance,
  type AttendanceId,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { endOpenBreak } from "@/lib/attendanceBreaks";
import { hasCheckOut } from "@/lib/attendanceSessions";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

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
    const raw = readBusinessRaw(ATTENDANCE_PRESENCE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AttendancePresence[];
    return Array.isArray(parsed) ? parsed.filter((row) => row && row.employeeId) : [];
  } catch {
    return [];
  }
}

function writePresence(rows: AttendancePresence[]) {
  void writeBusinessRaw(ATTENDANCE_PRESENCE_KEY, JSON.stringify(rows));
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

/**
 * نبضة التطبيق مش دليل إن الموظف ساب الشغل: الموبايل في الجيب بيوقّف الـ JS
 * فكانت الصفحة بتقفل حضور الكل مرة واحدة. الانصراف لازم يبقى بصمة أو GPS.
 */
export function dueOfflineCheckouts(
  _attendance: StoredAttendanceRow[],
  _presence: AttendancePresence[],
  _now = Date.now(),
): AttendancePresence[] {
  return [];
}

export function isInternetAutoCheckout(row: Pick<StoredAttendanceRow, "checkOutLocation" | "notes"> | undefined): boolean {
  if (!row) return false;
  const loc = String(row.checkOutLocation || "");
  const notes = String(row.notes || "");
  return loc.includes(OFFLINE_CHECKOUT_NOTE) || notes.includes(OFFLINE_CHECKOUT_NOTE);
}

function stripInternetAutoNote(notes?: string): string | undefined {
  if (!notes) return undefined;
  const cleaned = notes
    .split("—")
    .map((part) => part.trim())
    .filter((part) => part && part !== OFFLINE_CHECKOUT_NOTE)
    .join(" — ")
    .trim();
  return cleaned || undefined;
}

function sessionRankMs(row: StoredAttendanceRow): number {
  const fromIn = Date.parse(String(row.checkInAt || ""));
  if (Number.isFinite(fromIn)) return fromIn;
  const fromStamp = Number(row.updatedAtMs);
  if (Number.isFinite(fromStamp) && fromStamp > 0) return fromStamp;
  const fromDate = Date.parse(`${row.date}T${row.checkIn || "00:00:00"}`);
  return Number.isFinite(fromDate) ? fromDate : 0;
}

const REOPEN_WINDOW_MS = 18 * 60 * 60 * 1000;

export function shouldReopenInternetAutoCheckout(
  row: StoredAttendanceRow,
  todayIso: string,
  now = Date.now(),
): boolean {
  if (!hasCheckOut(row) || !isInternetAutoCheckout(row)) return false;
  if (row.date === todayIso) return true;
  const outAt = Date.parse(String(row.checkOutAt || ""));
  return Number.isFinite(outAt) && now - outAt <= REOPEN_WINDOW_MS;
}

/** يرجع الانصراف الغلط من انقطاع النت من غير ما يمسح أي سجل حضور. */
export function reopenInternetAutoCheckouts(
  rows: StoredAttendanceRow[],
  todayIso: string,
  now = Date.now(),
): { rows: StoredAttendanceRow[]; reopenedIds: AttendanceId[] } {
  const latest = new Map<string, StoredAttendanceRow>();
  for (const row of rows) {
    if (!row.employeeId) continue;
    const prev = latest.get(row.employeeId);
    if (!prev || sessionRankMs(row) >= sessionRankMs(prev)) latest.set(row.employeeId, row);
  }
  const reopenedIds: AttendanceId[] = [];
  const next = rows.map((row) => {
    if (latest.get(row.employeeId) !== row) return row;
    if (!shouldReopenInternetAutoCheckout(row, todayIso, now)) return row;
    reopenedIds.push(row.id);
    return {
      ...row,
      checkOut: "-",
      checkOutAt: undefined,
      checkOutLocation: undefined,
      status: "pending",
      notes: stripInternetAutoNote(row.notes),
      updatedAtMs: now,
    };
  });
  return { rows: next, reopenedIds };
}

export function repairInternetAutoCheckouts(todayIso: string, now = Date.now()): AttendanceId[] {
  if (typeof localStorage === "undefined") return [];
  const { rows, reopenedIds } = reopenInternetAutoCheckouts(loadAttendance(), todayIso, now);
  if (!reopenedIds.length) return [];
  persistAttendance(rows);
  return reopenedIds;
}
