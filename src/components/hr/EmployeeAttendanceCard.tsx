import { useEffect, useState } from "react";
import { CalendarDays, Clock, Briefcase, CheckCircle2, LogOut, TrendingUp, Hourglass, MapPin, Save, Coffee } from "lucide-react";
import { TodayPunchPanel } from "@/components/hr/TodayPunchPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { MONTHLY_EMERGENCY_HOURS } from "@/lib/hrTimeAllowance";
import { clockOnDay, formatDurationMinutes, parseTimeToMinutes } from "@/lib/attendanceUtils";
import type { EmployeeAttendanceSummary } from "@/lib/attendanceBoard";

export type { EmployeeAttendanceSummary };

function clampPct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(200, Math.round((part / whole) * 100)));
}

function fmtHm(min: number): string {
  return formatDurationMinutes(min);
}

function liveMinutes(checkIn?: string, checkOut?: string, now = new Date(), startedAt?: string): number {
  const startAt = clockOnDay(checkIn || "", now, startedAt);
  if (startAt) {
    const endAt = checkOut ? clockOnDay(checkOut, now) : now;
    if (endAt) {
      let ms = endAt.getTime() - startAt.getTime();
      if (ms < 0) ms += 24 * 60 * 60 * 1000;
      return Math.max(0, Math.round(ms / 60000));
    }
  }
  const start = parseTimeToMinutes(checkIn || "");
  if (start == null) return 0;
  const end = parseTimeToMinutes(checkOut || "");
  let endMin = end;
  if (endMin == null) endMin = now.getHours() * 60 + now.getMinutes();
  if (endMin < start) endMin += 24 * 60;
  return Math.max(0, endMin - start);
}

function Pct({ value, invert }: { value: number; invert?: boolean }) {
  const good = invert ? value <= 10 : value >= 85;
  const mid = invert ? value <= 25 : value >= 60;
  return (
    <span
      className={cn(
        "rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
        good ? "bg-emerald-50 text-emerald-700" : mid ? "bg-sky-50 text-sky-700" : "bg-amber-50 text-amber-700",
      )}
    >
      {value}%
    </span>
  );
}

function MetricTile({
  label,
  value,
  pct,
  invertPct,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  pct: number;
  invertPct?: boolean;
  icon: typeof Clock;
  tone: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border bg-white p-2.5 shadow-sm">
      <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", tone)}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted-foreground leading-tight">{label}</p>
        <div className="flex items-center justify-between gap-1">
          <p className="text-sm font-bold tabular-nums">{value}</p>
          <Pct value={pct} invert={invertPct} />
        </div>
      </div>
    </div>
  );
}

const AR_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0] || "").join("") || "?";
}

export function EmployeeAttendanceCard({
  row,
  monthRef,
  canManage,
  extraDraft,
  noteDraft,
  onExtraChange,
  onNoteChange,
  onSave,
}: {
  row: EmployeeAttendanceSummary;
  monthRef: string;
  canManage?: boolean;
  extraDraft?: string;
  noteDraft?: string;
  onExtraChange?: (v: string) => void;
  onNoteChange?: (v: string) => void;
  onSave?: () => void;
}) {
  const openSession = row.todaySessions?.find((s) => s.checkIn && !s.checkOut);
  const running = Boolean(openSession);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const dayName = AR_DAYS[now.getDay()];
  const dateLabel = `${now.getDate()} ${AR_MONTHS[now.getMonth()]} ${now.getFullYear()}`;
  const todayExpected = Math.max(1, row.shiftHours) * 60;
  const displayTodayMin = running
    ? row.todayNetMin + liveMinutes(openSession?.checkIn, undefined, now, openSession?.checkInAt)
    : row.todayNetMin;
  const todayPct = clampPct(displayTodayMin, todayExpected);
  const delayTodayPct = clampPct(row.todayDelayMin, todayExpected);
  const earlyTodayPct = clampPct(row.todayEarlyMin, todayExpected);
  const weekPct = clampPct(row.weekNetMin, row.weekExpectedMin);
  const monthPct = clampPct(row.monthNetMin, row.monthExpectedMin);
  const delayWeekPct = clampPct(row.weekDelayMin, row.weekExpectedMin);
  const delayMonthPct = clampPct(row.monthDelayMin, row.monthExpectedMin);
  const earlyWeekPct = clampPct(row.weekEarlyMin, row.weekExpectedMin);
  const earlyMonthPct = clampPct(row.monthEarlyMin, row.monthExpectedMin);
  const otWeekPct = clampPct(row.weekOtMin, todayExpected);
  const otMonthPct = clampPct(row.monthOtMin, row.monthExpectedMin);
  const remainPct = clampPct(row.pool.remainingHours, MONTHLY_EMERGENCY_HOURS);
  const [openDetails, setOpenDetails] = useState(false);

  return (
    <div
      className="space-y-3 rounded-3xl border bg-white p-4 shadow-sm cursor-pointer"
      onClick={() => setOpenDetails(true)}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-800">
          {initials(row.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-tight">{row.name}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Briefcase className="h-3.5 w-3.5" />
            {row.department || "—"}
          </p>
        </div>
        {row.todayStatus === "rest" && (
          <span className="inline-flex items-center gap-1 rounded-2xl bg-emerald-50 px-2.5 py-1 text-emerald-800">
            <CalendarDays className="h-4 w-4" />
            <span className="text-xs font-bold">راحة مدفوعة — بدون بصمة</span>
          </span>
        )}
        {row.onBreak && (
          <span className="inline-flex items-center gap-1 rounded-2xl bg-amber-50 px-2.5 py-1 text-amber-800">
            <Coffee className="h-4 w-4" />
            <span className="text-xs font-bold">في راحة</span>
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-1 text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5 text-sky-600" />
          أيام العمل: {row.shiftWindow}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-1 text-muted-foreground">
          <Clock className="h-3.5 w-3.5 text-violet-600" />
          الشيفت: {row.shiftName}
        </span>
        <span className="ms-auto inline-flex items-center gap-1 rounded-2xl bg-emerald-50 px-2.5 py-1 text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          <span className="font-bold">نسبة الحضور {row.attendPct}%</span>
        </span>
      </div>

      <div className="grid gap-3 rounded-2xl bg-sky-50 p-3 sm:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <div className="flex items-center justify-between">
            <p className="text-xs text-sky-800">وقت اليوم</p>
            <Pct value={todayPct} />
          </div>
          <p className="text-2xl font-extrabold tabular-nums text-slate-900">{fmtHm(displayTodayMin)}</p>
          <p className="text-[11px] text-muted-foreground">
            تأخير {fmtHm(row.todayDelayMin)} <Pct value={delayTodayPct} invert /> — انصراف مبكر {fmtHm(row.todayEarlyMin)}{" "}
            <Pct value={earlyTodayPct} invert />
          </p>
          <div className="mt-2">
            <TodayPunchPanel
              checkIn={row.todayCheckIn}
              checkOut={row.todayCheckOut}
              checkInAt={openSession?.checkInAt || row.todaySessions?.[0]?.checkInAt}
              checkOutAt={row.todaySessions?.[row.todaySessions.length - 1]?.checkOutAt}
              location={row.todayLocation}
              checkOutLocation={row.todayCheckOutLocation}
              breaks={row.todayBreaks}
              sessions={row.todaySessions}
              shiftWindow={row.shiftWindow}
            />
          </div>
        </div>
        <div className="flex flex-col items-center justify-center gap-1 border-s border-sky-100 px-3 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-sky-600 text-white">
            <Clock className="h-5 w-5" />
          </div>
          <p className="text-sm font-bold text-sky-900">{dayName}</p>
          <p className="text-[11px] text-muted-foreground">{dateLabel}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <MetricTile
          label="وقت الأسبوع"
          value={fmtHm(row.weekNetMin)}
          pct={weekPct}
          icon={CalendarDays}
          tone="bg-emerald-50 text-emerald-700"
        />
        <MetricTile
          label="وقت الشهر"
          value={fmtHm(row.monthNetMin)}
          pct={monthPct}
          icon={CalendarDays}
          tone="bg-violet-50 text-violet-700"
        />
        <MetricTile
          label="تأخير + مبكر (أسبوع)"
          value={`${fmtHm(row.weekDelayMin)} / ${fmtHm(row.weekEarlyMin)}`}
          pct={Math.max(delayWeekPct, earlyWeekPct)}
          invertPct
          icon={LogOut}
          tone="bg-amber-50 text-amber-700"
        />
        <MetricTile
          label="تأخير + مبكر (شهر)"
          value={`${fmtHm(row.monthDelayMin)} / ${fmtHm(row.monthEarlyMin)}`}
          pct={Math.max(delayMonthPct, earlyMonthPct)}
          invertPct
          icon={LogOut}
          tone="bg-orange-50 text-orange-700"
        />
        <MetricTile
          label="زيادة أسبوع"
          value={fmtHm(row.weekOtMin)}
          pct={otWeekPct}
          icon={TrendingUp}
          tone="bg-sky-50 text-sky-700"
        />
        <MetricTile
          label="زيادة شهر"
          value={fmtHm(row.monthOtMin)}
          pct={otMonthPct}
          icon={TrendingUp}
          tone="bg-rose-50 text-rose-700"
        />
      </div>

      <div className="flex items-center gap-3 rounded-2xl bg-sky-50 p-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-sky-600 text-white">
          <Hourglass className="h-7 w-7" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-sky-900">
              رصيد {MONTHLY_EMERGENCY_HOURS} ساعات طارئة ({monthRef})
            </p>
            <Pct value={remainPct} />
          </div>
          <p className="text-lg font-extrabold tabular-nums">
            متبقي: {row.pool.remainingHours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} س
          </p>
          <p className="text-[11px] text-muted-foreground">
            مستخدم {row.pool.usedHours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} س
            {row.pool.excessHours > 0
              ? ` — زائد يُخصم ${row.pool.excessHours.toLocaleString("ar-EG", { maximumFractionDigits: 2 })} س`
              : ""}
          </p>
        </div>
      </div>

      {canManage && (
        <div className="flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
          <Input
            className="h-10 min-w-[8rem] flex-1"
            placeholder="أضف ملاحظة (اختياري)"
            value={noteDraft ?? ""}
            onChange={(e) => onNoteChange?.(e.target.value)}
          />
          <Input
            className="h-10 w-28"
            inputMode="decimal"
            placeholder="ساعات إضافية"
            value={extraDraft ?? ""}
            onChange={(e) => onExtraChange?.(e.target.value)}
          />
          <Button className="h-10 gap-1 bg-blue-700 hover:bg-blue-800" onClick={onSave}>
            <Save className="h-4 w-4" />
            حفظ الساعات
          </Button>
        </div>
      )}

      {row.notes && row.notes !== "—" && (
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <MapPin className="h-3 w-3" />
          ملاحظة: {row.notes}
        </p>
      )}

      <Dialog open={openDetails} onOpenChange={setOpenDetails}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{row.name} — تفاصيل الحضور</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <div>
              <p className="mb-2 text-xs font-bold text-muted-foreground">شيفت النهاردة · {row.shiftName}</p>
              {(row.todaySessions?.length || 0) === 0 ? (
                <p className="text-muted-foreground">لا يوجد تسجيل حضور اليوم</p>
              ) : (
                <div className="space-y-1">
                  {row.todaySessions.map((s, idx) => (
                    <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                      <span className="text-xs font-semibold">#{idx + 1}</span>
                      <span className="font-mono tabular-nums" dir="ltr">
                        {s.checkIn} — {s.checkOut || "…"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-bold text-muted-foreground">سجل الشهر ({monthRef})</p>
              {(row.monthLog?.length || 0) === 0 ? (
                <p className="text-muted-foreground">لا سجلات هذا الشهر</p>
              ) : (
                <div className="space-y-2">
                  {row.monthLog.map((day) => (
                    <div key={day.date} className="rounded-xl border p-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="font-semibold">{day.date}</span>
                        <span className="text-[11px] text-muted-foreground">{fmtHm(day.netMin)}</span>
                      </div>
                      <p className="font-mono text-xs tabular-nums" dir="ltr">
                        {day.checkIn || "—"} — {day.checkOut || "…"}
                      </p>
                      {day.sessions.length > 1 && (
                        <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                          {day.sessions.map((s, idx) => (
                            <p key={s.id} className="font-mono tabular-nums" dir="ltr">
                              #{idx + 1} {s.checkIn} — {s.checkOut || "…"}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
