import { useEffect, useState } from "react";
import { Coffee, MapPin } from "lucide-react";
import { parseTimeToMinutes } from "@/lib/attendanceUtils";
import { breakDurationMs, formatElapsedMs, isOnBreak } from "@/lib/attendanceBreaks";
import type { AttendanceBreak } from "@/lib/attendanceStorage";
import type { PunchSessionView } from "@/lib/attendanceSessions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

function parseHmOnDay(hm: string, day: Date): Date | null {
  const mins = parseTimeToMinutes(hm);
  if (mins == null) return null;
  const d = new Date(day);
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
  return d;
}

function formatElapsed(checkIn: string, end: Date | string): string {
  const endDate = typeof end === "string" ? parseHmOnDay(end, new Date()) : end;
  const start = parseHmOnDay(checkIn, endDate ?? new Date());
  if (!start || !endDate) return "00:00:00";
  let ms = endDate.getTime() - start.getTime();
  if (ms < 0) ms += 24 * 60 * 60 * 1000;
  const total = Math.floor(ms / 1000);
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function shortLocation(value?: string): string {
  const v = (value || "").trim();
  if (!v || v === "-") return "—";
  if (/^-?\d+\.\d+\s*,\s*-?\d+\.\d+/.test(v)) return "موقع GPS";
  return v;
}

export function TodayPunchPanel({
  checkIn,
  checkOut,
  location,
  checkOutLocation,
  breaks,
  sessions,
  canToggleBreak,
  onToggleBreak,
  className,
}: {
  checkIn?: string;
  checkOut?: string;
  location?: string;
  checkOutLocation?: string;
  breaks?: AttendanceBreak[];
  sessions?: PunchSessionView[];
  canToggleBreak?: boolean;
  onToggleBreak?: () => void;
  className?: string;
}) {
  const hasIn = Boolean(checkIn && checkIn !== "-");
  const hasOut = Boolean(checkOut && checkOut !== "-");
  const running = hasIn && !hasOut;
  const onBreak = running && isOnBreak(breaks);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!running && !onBreak) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [running, onBreak]);

  const elapsed = hasIn ? formatElapsed(checkIn!, hasOut ? checkOut! : now) : "00:00:00";
  const restMs = breakDurationMs(breaks, now);
  const hasRest = restMs > 0 || onBreak;
  const status = !hasIn
    ? "لم يسجّل حضور"
    : onBreak
      ? "في راحة الآن — بدون خصم من المرتب"
      : running
        ? "يعمل الآن"
        : (sessions?.length || 0) > 0
          ? "جاهز لتسجيل حضور جديد"
          : "انتهى الشيفت";

  const outLoc = shortLocation(checkOutLocation);
  const inLoc = shortLocation(location);

  return (
    <div className={cn("rounded-xl border bg-white/80 p-3 space-y-3", className)}>
      <div className="text-center">
        <p className="text-[11px] text-muted-foreground">التايمر</p>
        <p className="font-mono text-3xl font-bold tabular-nums tracking-wide" dir="ltr">
          {elapsed}
        </p>
        <p className={`text-[11px] font-medium ${onBreak ? "text-amber-700" : running ? "text-emerald-600" : "text-muted-foreground"}`}>
          {status}
        </p>
      </div>
      {hasRest && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center">
          <p className="flex items-center justify-center gap-1 text-[11px] font-medium text-amber-800">
            <Coffee className="h-3.5 w-3.5" />
            تايمر الراحة
          </p>
          <p className="font-mono text-2xl font-bold tabular-nums text-amber-900" dir="ltr">
            {formatElapsedMs(restMs)}
          </p>
          <p className="text-[10px] text-amber-700">راحة مدفوعة — لا تُخصم من المرتب</p>
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-white border p-2">
          <p className="text-[10px] text-muted-foreground">دخل الساعة</p>
          <p className="font-mono text-sm font-bold" dir="ltr">
            {hasIn ? checkIn : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-white border p-2">
          <p className="text-[10px] text-muted-foreground">خرج الساعة</p>
          <p className="font-mono text-sm font-bold" dir="ltr">
            {hasOut ? checkOut : "—"}
          </p>
        </div>
        <div className="rounded-lg bg-white border p-2">
          <p className="text-[10px] text-muted-foreground flex items-center justify-center gap-0.5">
            <MapPin className="h-3 w-3" />
            المكان
          </p>
          <p className="text-xs font-semibold truncate" title={location}>
            {inLoc}
          </p>
          {outLoc !== "—" && outLoc !== inLoc && (
            <p className="text-[10px] text-muted-foreground truncate" title={checkOutLocation}>
              انصراف: {outLoc}
            </p>
          )}
        </div>
      </div>
      {canToggleBreak && running && (
        <Button
          type="button"
          className={cn(
            "w-full gap-1",
            onBreak ? "bg-amber-600 hover:bg-amber-700" : "bg-amber-500 hover:bg-amber-600",
          )}
          onClick={onToggleBreak}
        >
          <Coffee className="h-4 w-4" />
          {onBreak ? "إنهاء الراحة" : "راحة"}
        </Button>
      )}
      {(sessions?.length || 0) > 1 && (
        <div className="space-y-1 rounded-xl border bg-white p-2">
          <p className="text-[11px] font-medium text-muted-foreground">حركات اليوم ({sessions!.length})</p>
          {sessions!.map((s, idx) => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-[11px]">
              <span className="font-semibold">#{idx + 1}</span>
              <span className="font-mono tabular-nums" dir="ltr">
                {s.checkIn} — {s.checkOut || "…"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
