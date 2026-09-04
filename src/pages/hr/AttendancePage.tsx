import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { parseISO, isSameWeek, isSameMonth, isSameDay } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle, Edit, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  dayTimeMetrics,
  formatDurationMinutes,
  formatHoursDecimal,
  DEFAULT_OT_AFTER_HOUR,
} from "@/lib/attendanceUtils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import {
  loadAttendance,
  saveAttendance,
  DEFAULT_ATTENDANCE,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import {
  MONTHLY_EMERGENCY_HOURS,
  saveTimeAllowanceOverride,
  summarizeTimeAllowance,
  leaveHoursInPeriod,
} from "@/lib/hrTimeAllowance";
import { loadLeaves } from "@/lib/leavesStorage";
import {
  loadWorkLocations,
  DEFAULT_WORK_LOCATIONS,
} from "@/lib/workLocationsStorage";
import { validatePunchAtLocation, distanceMeters } from "@/lib/attendanceGeo";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { PerformanceAdjustmentsPanel } from "@/components/hr/PerformanceAdjustmentsPanel";

export default function AttendancePage() {
  const navigate = useNavigate();
  const {
    isEmployeePortal,
    employeeId,
    isAdmin,
    isHrStaff,
    employeeName,
    isAuthenticated,
    displayEmail,
    hrStaffName,
  } = useAuth();
  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const shifts = useMemo(() => loadShifts(DEFAULT_SHIFTS), []);
  const [attendance, setAttendance] = useState<StoredAttendanceRow[]>(() =>
    loadAttendance(DEFAULT_ATTENDANCE)
  );
  const todayIso = new Date().toISOString().slice(0, 10);
  const [weekRef, setWeekRef] = useState(todayIso);
  const [monthRef, setMonthRef] = useState(todayIso.slice(0, 7));
  const [allowanceDraft, setAllowanceDraft] = useState<Record<string, string>>({});
  const [allowanceTick, setAllowanceTick] = useState(0);
  const [deleteAttendanceId, setDeleteAttendanceId] = useState<string | null>(null);
  const canManageAll = (isAdmin || isHrStaff) && !isEmployeePortal;

  useEffect(() => {
    saveAttendance(attendance);
  }, [attendance]);

  const weekDate = parseISO(weekRef);
  const [y, m] = monthRef.split("-").map(Number);
  const monthDate = new Date(y, m - 1, 15);

  const visibleAttendance = useMemo(() => {
    if (!isEmployeePortal || !employeeId) return attendance;
    return attendance.filter((a) => a.employeeId === employeeId);
  }, [attendance, isEmployeePortal, employeeId]);

  const resolveShift = (eid: string, row?: StoredAttendanceRow) => {
    const emp = employees.find((e) => e.id === eid);
    return shifts.find((s) => s.id === (row?.shiftId || emp?.shiftId));
  };

  const metricsFor = (r: StoredAttendanceRow) => {
    const emp = employees.find((e) => e.id === r.employeeId);
    const otAfter = emp?.overtimeAfterHour || DEFAULT_OT_AFTER_HOUR;
    const out = r.checkOut && r.checkOut !== "-" ? r.checkOut : r.checkIn;
    return dayTimeMetrics(r.checkIn, out, resolveShift(r.employeeId, r), otAfter);
  };

  const summaryRows = useMemo(() => {
    const ids = [...new Set(visibleAttendance.map((a) => a.employeeId))].filter(Boolean);
    const leaves = loadLeaves();
    return ids.map((eid) => {
      const emp = employees.find((e) => e.id === eid);
      const rows = visibleAttendance.filter((a) => a.employeeId === eid);
      const name = rows[0]?.name ?? eid;
      const inToday = rows.filter((r) => isSameDay(parseISO(r.date), parseISO(todayIso)));
      const inWeek = rows.filter((r) =>
        isSameWeek(parseISO(r.date), weekDate, { weekStartsOn: 6 })
      );
      const inMonth = rows.filter((r) => isSameMonth(parseISO(r.date), monthDate));

      const acc = { net: 0, delay: 0, early: 0, ot: 0, combined: 0 };
      const sumRows = (list: StoredAttendanceRow[]) => {
        const t = { ...acc };
        for (const r of list) {
          if (r.checkIn && r.checkIn !== "-") {
            const m = metricsFor(r);
            t.net += m.netMin;
            t.delay += m.delayMin;
            t.early += m.earlyMin;
            t.ot += r.checkOut && r.checkOut !== "-" ? m.otMin : 0;
            t.combined += m.combinedShortMin;
          }
        }
        return t;
      };

      const todayT = sumRows(inToday);
      const weekT = sumRows(inWeek);
      const monthT = sumRows(inMonth);
      const usedHours =
        monthT.combined / 60 + leaveHoursInPeriod(leaves, eid, monthRef);
      const pool = summarizeTimeAllowance(eid, monthRef, usedHours);

      const dept = rows[0]?.department ?? "";
      const monthDays = inMonth.length;
      const presentMonth = inMonth.filter(
        (r) => r.status === "active" && r.checkIn !== "-" && r.checkOut !== "-"
      ).length;
      const attendPct =
        monthDays > 0 ? Math.round((presentMonth / monthDays) * 100) : 0;
      const notes = rows
        .map((r) => r.notes?.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join("؛ ");
      const shift = resolveShift(eid);
      return {
        employeeId: eid,
        name,
        department: dept,
        shiftName: shift?.name || rows.find((r) => r.shiftName)?.shiftName || "—",
        shiftHours: emp?.overtimeShiftHours || 11,
        attendPct: `${attendPct}%`,
        notes: notes || "—",
        todayNet: formatDurationMinutes(todayT.net),
        todayDelay: formatDurationMinutes(todayT.delay),
        todayEarly: formatDurationMinutes(todayT.early),
        todayCombined: formatDurationMinutes(todayT.combined),
        weekNet: formatDurationMinutes(weekT.net),
        monthNet: formatDurationMinutes(monthT.net),
        weekDelay: formatDurationMinutes(weekT.delay),
        monthDelay: formatDurationMinutes(monthT.delay),
        weekEarly: formatDurationMinutes(weekT.early),
        monthEarly: formatDurationMinutes(monthT.early),
        weekOt: formatDurationMinutes(weekT.ot),
        monthOt: formatDurationMinutes(monthT.ot),
        pool,
      };
    });
  }, [visibleAttendance, weekDate, monthDate, monthRef, todayIso, employees, shifts, allowanceTick]);

  const selfUserId = employeeId || (isAuthenticated && !isAdmin ? `USR:${displayEmail || "user"}` : "");
  const selfUserName =
    employeeName ||
    hrStaffName ||
    displayEmail ||
    "مستخدم النظام";
  const today = new Date().toISOString().split("T")[0];
  const myToday = attendance.find(
    (r) => r.employeeId === selfUserId && r.date === today
  );
  const getLocation = () =>
    new Promise<string>((resolve) => {
      if (isAdmin) {
        resolve("admin-skip");
        return;
      }
      if (!navigator.geolocation) {
        resolve("location-not-supported");
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve(
            `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`
          ),
        () => resolve("location-denied"),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });


  const nowTime = () =>
    new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });

  const resolveWorkLocation = (empId: string, existingLocId?: string) => {
    const locs = loadWorkLocations(DEFAULT_WORK_LOCATIONS);
    if (existingLocId) {
      const found = locs.find((l) => l.id === existingLocId);
      if (found) return found;
    }
    const emp = employees.find((e) => e.id === empId);
    const pref = emp?.defaultAttendanceLocationId || emp?.primaryWorkLocationId;
    return locs.find((l) => l.id === pref) ?? locs[0];
  };

  const handleSelfCheckIn = async () => {
    if (!selfUserId) return;
    if (myToday?.checkIn && myToday.checkIn !== "-") {
      toast.info("تم تسجيل الحضور مسبقاً اليوم");
      return;
    }
    const emp = employees.find((e) => e.id === selfUserId);
    const workLoc = resolveWorkLocation(selfUserId, myToday?.workLocationId);
    if (workLoc?.singlePunch) {
      const already = attendance.some(
        (r) =>
          r.employeeId === selfUserId &&
          r.workLocationId === workLoc.id &&
          r.checkIn &&
          r.checkIn !== "-"
      );
      if (already) {
        toast.error(`مكان «${workLoc.name}» يسمح بالبصم مرة واحدة فقط لهذا العامل`);
        return;
      }
    }
    const checkIn = nowTime();
    const loc = await getLocation();
    const geo = validatePunchAtLocation(loc, workLoc, { skipGeo: isAdmin });
    if (!geo.ok) {
      toast.error(geo.error);
      return;
    }
    if (myToday) {
      setAttendance((prev) =>
        prev.map((r) =>
          r.id === myToday.id
            ? {
                ...r,
                checkIn,
                checkInLocation: geo.locationStr,
                status: "pending",
                workLocationId: geo.workLocationId,
                workLocationName: geo.workLocationName,
              }
            : r
        )
      );
    } else {
      const nextId = attendance.length
        ? Math.max(...attendance.map((a) => a.id)) + 1
        : 1;
      setAttendance((prev) => [
        {
          id: nextId,
          employeeId: selfUserId,
          name: emp?.name ?? selfUserName ?? selfUserId,
          department: emp?.department ?? "",
          checkIn,
          checkInLocation: geo.locationStr,
          checkOut: "-",
          status: "pending",
          date: today,
          workLocationId: geo.workLocationId,
          workLocationName: geo.workLocationName,
        },
        ...prev,
      ]);
    }
    toast.success("تم تسجيل الحضور");
  };

  const handleSelfCheckOut = async () => {
    if (!selfUserId) return;
    if (!myToday || !myToday.checkIn || myToday.checkIn === "-") {
      toast.error("يجب تسجيل الحضور أولاً");
      return;
    }
    if (myToday.checkOut && myToday.checkOut !== "-") {
      toast.info("تم تسجيل الانصراف مسبقاً اليوم");
      return;
    }
    const workLoc = resolveWorkLocation(selfUserId, myToday.workLocationId);
    if (workLoc?.singlePunch) {
      toast.error(
        `مكان «${workLoc.name}» بصمة لمرة واحدة — لا يُسجَّل انصراف منفصل (الحضور يكفي)`
      );
      return;
    }
    const checkOut = nowTime();
    const loc = await getLocation();
    const geo = validatePunchAtLocation(loc, workLoc, { skipGeo: isAdmin });
    if (!geo.ok) {
      toast.error(geo.error);
      return;
    }
    setAttendance((prev) =>
      prev.map((r) =>
        r.id === myToday.id
          ? {
              ...r,
              checkOut,
              checkOutLocation: geo.locationStr,
              status: "active",
              workLocationId: geo.workLocationId ?? r.workLocationId,
              workLocationName: geo.workLocationName ?? r.workLocationName,
            }
          : r
      )
    );
    toast.success("تم تسجيل الانصراف");
  };

  const autoLeftRef = useRef(false);
  useEffect(() => {
    autoLeftRef.current = false;
    if (isAdmin || !myToday?.checkIn || myToday.checkIn === "-" || (myToday.checkOut && myToday.checkOut !== "-")) return;
    if (!navigator.geolocation) return;
    const workLoc = resolveWorkLocation(selfUserId, myToday.workLocationId);
    if (!workLoc?.lat || !workLoc.lng) return;
    const site = { lat: Number(workLoc.lat), lng: Number(workLoc.lng) };
    const radius = Math.min(100, Math.max(50, workLoc.radiusMeters ?? 100));
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (autoLeftRef.current) return;
        const dist = distanceMeters(pos.coords.latitude, pos.coords.longitude, site.lat, site.lng);
        if (dist <= radius) return;
        autoLeftRef.current = true;
        const loc = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        setAttendance((prev) =>
          prev.map((r) =>
            r.id === myToday.id
              ? {
                  ...r,
                  checkOut: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
                  checkOutLocation: `${loc} (مغادرة تلقائية ~${Math.round(dist)}م)`,
                  status: "active",
                }
              : r
          )
        );
        toast.info(`تم إنهاء الشيفت تلقائياً لخروجك أكثر من ${radius}م من «${workLoc.name}»`);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isAdmin, myToday?.id, myToday?.checkIn, myToday?.checkOut, selfUserId]);

  const summaryTint = [
    "bg-primary/5 border-primary/25",
    "bg-info/5 border-info/25",
    "bg-success/5 border-success/25",
    "bg-warning/5 border-warning/25",
    "bg-purple-500/5 border-purple-500/25",
    "bg-cyan-500/5 border-cyan-500/25",
  ];

  const recordsTint = [
    "bg-primary/5 border-primary/20",
    "bg-info/5 border-info/20",
    "bg-success/5 border-success/20",
    "bg-warning/5 border-warning/20",
    "bg-rose-500/5 border-rose-500/20",
    "bg-violet-500/5 border-violet-500/20",
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="الحضور والانصراف"
        subtitle="المغادرة التلقائية عند 100م — جاهز لربط جهاز بصمة عبر API"
        actionLabel={canManageAll ? "إضافة سجل حضور" : undefined}
        onAction={canManageAll ? () => navigate("/hr/attendance/record/new") : undefined}
        onPrint={() =>
          printTable({
            title: "الحضور والانصراف",
            columns: [
              { key: "name", label: "الاسم" },
              { key: "department", label: "القسم" },
              { key: "date", label: "التاريخ" },
              { key: "checkIn", label: "الحضور" },
              { key: "checkOut", label: "الانصراف" },
              { key: "status", label: "الحالة" },
            ],
            data: visibleAttendance,
          })
        }
      />
      {canManageAll && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/hr/employees/shifts")}>
            الشيفتات
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/hr/locations")}>
            أماكن الحضور
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate("/hr/employees/holidays")}>
            الأعياد والإجازات الرسمية
          </Button>
        </div>
      )}
      {!isAdmin && isAuthenticated && (
        <Card>
          <CardContent className="pt-6 flex flex-wrap gap-3">
            <Button onClick={handleSelfCheckIn}>تسجيل حضور الآن</Button>
            <Button
              variant="outline"
              onClick={handleSelfCheckOut}
            >
              تسجيل انصراف الآن
            </Button>
            <p className="text-xs text-muted-foreground self-center">
              تسجيل اليوم: {today} — حضور: {myToday?.checkIn ?? "-"} — انصراف:{" "}
              {myToday?.checkOut ?? "-"}
            </p>
            <p className="text-xs text-muted-foreground self-center">
              الموقع (حضور): {myToday?.checkInLocation || "-"} — الموقع (انصراف): {myToday?.checkOutLocation || "-"}
            </p>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="حاضرون اليوم"
          value={String(visibleAttendance.filter((a) => a.status === "active").length)}
          icon={UserCheck}
          iconColor="bg-success/10 text-success"
        />
        <StatCard
          title="متأخرون / غير مكتمل"
          value={String(visibleAttendance.filter((a) => a.status === "pending").length)}
          icon={Clock}
          iconColor="bg-warning/10 text-warning"
        />
        <StatCard
          title="غائبون"
          value={String(visibleAttendance.filter((a) => a.status === "inactive").length)}
          icon={AlertTriangle}
          iconColor="bg-destructive/10 text-destructive"
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">ملخص حسب الموظف (كروت)</CardTitle>
          <p className="text-xs text-muted-foreground">
            وقت اليوم يبدأ من الصفر كل يوم ثم يُرحَّل إلى وقت الأسبوع. الإجازة يوم كامل منفصل.
            التأخير والانصراف المبكر جزء من اليوم ويُخصمان من رصيد {MONTHLY_EMERGENCY_HOURS} ساعات طارئة شهرياً.
            الإضافي بعد الساعة {DEFAULT_OT_AFTER_HOUR} على وردية 11 ساعة.
          </p>
          <div className="flex flex-wrap gap-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs">أسبوع يتضمن التاريخ</Label>
              <Input
                type="date"
                value={weekRef}
                onChange={(e) => setWeekRef(e.target.value)}
                className="w-auto"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">الشهر</Label>
              <Input
                type="month"
                value={monthRef}
                onChange={(e) => setMonthRef(e.target.value)}
                className="w-auto"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {summaryRows.map((row, idx) => (
              <Card
                key={`${row.name}-${row.department}`}
                className={`border-2 ${summaryTint[idx % summaryTint.length]}`}
              >
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg">{row.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{row.department || "—"}</p>
                  <p className="text-xs text-muted-foreground">الشيفت: {row.shiftName} — {row.shiftHours} ساعة</p>
                  <p className="text-sm font-medium text-primary mt-1">
                    نسبة الحضور خلال الفترة: {row.attendPct}
                  </p>
                  <p className="text-xs text-muted-foreground">ملاحظة: {row.notes}</p>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md bg-primary/10 p-2 col-span-2">
                      <p className="text-xs text-muted-foreground">وقت اليوم</p>
                      <p className="font-bold">{row.todayNet}</p>
                      <p className="text-[11px] text-muted-foreground">
                        تأخير {row.todayDelay} — انصراف مبكر {row.todayEarly}
                      </p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">وقت الأسبوع</p>
                      <p className="font-bold">{row.weekNet}</p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">وقت الشهر</p>
                      <p className="font-bold">{row.monthNet}</p>
                    </div>
                    <div className="rounded-md bg-warning/10 p-2">
                      <p className="text-xs text-muted-foreground">تأخير + انصراف مبكر (أسبوع)</p>
                      <p className="font-bold">{row.weekDelay} / {row.weekEarly}</p>
                    </div>
                    <div className="rounded-md bg-warning/10 p-2">
                      <p className="text-xs text-muted-foreground">تأخير + انصراف مبكر (شهر)</p>
                      <p className="font-bold">{row.monthDelay} / {row.monthEarly}</p>
                    </div>
                    <div className="rounded-md bg-primary/10 p-2">
                      <p className="text-xs text-muted-foreground">زيادة أسبوع</p>
                      <p className="font-bold">{row.weekOt}</p>
                    </div>
                    <div className="rounded-md bg-primary/10 p-2">
                      <p className="text-xs text-muted-foreground">زيادة شهر</p>
                      <p className="font-bold">{row.monthOt}</p>
                    </div>
                    <div className="rounded-md bg-info/10 p-2 col-span-2">
                      <p className="text-xs text-muted-foreground">
                        رصيد {MONTHLY_EMERGENCY_HOURS} ساعات طارئة ({monthRef})
                      </p>
                      <p className="font-bold">
                        متبقي {formatHoursDecimal(row.pool.remainingHours)} — مستخدم {formatHoursDecimal(row.pool.usedHours)}
                        {row.pool.excessHours > 0
                          ? ` — زائد يُخصم ${formatHoursDecimal(row.pool.excessHours)}`
                          : ""}
                      </p>
                      {canManageAll && (
                        <div className="flex items-center gap-2 mt-2">
                          <Input
                            className="h-10 w-40 min-w-[10rem]"
                            type="text"
                            inputMode="decimal"
                            value={allowanceDraft[row.employeeId] ?? String(row.pool.extraHours || "")}
                            onChange={(e) =>
                              setAllowanceDraft((d) => ({ ...d, [row.employeeId]: e.target.value }))
                            }
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const extra = Number(allowanceDraft[row.employeeId] || "0") || 0;
                              saveTimeAllowanceOverride({
                                employeeId: row.employeeId,
                                periodKey: monthRef,
                                extraHours: extra,
                              });
                              setAllowanceTick((n) => n + 1);
                              toast.success("تم تعديل رصيد الساعات الطارئة");
                              setAllowanceDraft((d) => ({ ...d, [row.employeeId]: String(extra) }));
                            }}
                          >
                            حفظ الساعات
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>

      {canManageAll && <PerformanceAdjustmentsPanel canManage />}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">سجلات الحضور اليومية (كروت)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {visibleAttendance.map((row, idx) => (
              <Card
                key={row.id}
                className={`border ${recordsTint[idx % recordsTint.length]}`}
              >
                <CardContent className="pt-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold">{row.name}</p>
                    <StatusBadge
                      status={
                        row.status === "active"
                          ? "active"
                          : row.status === "pending"
                            ? "pending"
                            : "inactive"
                      }
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">{row.department}</p>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">التقويم</p>
                      <p>{row.date}</p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">الحضور</p>
                      <p className="font-mono">{row.checkIn}</p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">الانصراف</p>
                      <p className="font-mono">{row.checkOut}</p>
                    </div>
                  </div>
                  {(() => {
                    const m = row.checkIn && row.checkIn !== "-" ? metricsFor(row) : null;
                    if (!m) return null;
                    const leaveDay = row.status === "inactive";
                    return (
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-md bg-muted/30 p-2">
                          ساعات اليوم: {formatHoursDecimal(m.hours)} — جزء الوردية:{" "}
                          {(m.portion * 100).toFixed(0)}%
                        </div>
                        <div className="rounded-md bg-muted/30 p-2">
                          {leaveDay
                            ? "إجازة (يوم كامل)"
                            : `تأخير ${formatDurationMinutes(m.delayMin)} — انصراف مبكر ${formatDurationMinutes(m.earlyMin)}`}
                        </div>
                      </div>
                    );
                  })()}
                  <p className="text-[11px] text-muted-foreground">
                    مكان الحضور: {row.workLocationName || "—"} — الشيفت: {row.shiftName || "—"}
                    {row.holidayDouble ? " — أجر مضاعف (عطلة)" : ""}
                  </p>
                  {row.notes ? (
                    <p className="text-[11px] text-foreground">ملاحظة: {row.notes}</p>
                  ) : null}
                  {canManageAll && (
                    <div className="flex gap-1 justify-end">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-info"
                        onClick={() => navigate(`/hr/attendance/record/${row.id}/edit`)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteAttendanceId(row.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>

      <DeleteConfirmDialog
        open={!!deleteAttendanceId}
        onOpenChange={(o) => {
          if (!o) setDeleteAttendanceId(null);
        }}
        title="تأكيد حذف سجل الحضور"
        description={
          deleteAttendanceId
            ? `هل تريد حذف سجل الحضور للموظف «${attendance.find((a) => a.id === deleteAttendanceId)?.name || ""}» بتاريخ ${attendance.find((a) => a.id === deleteAttendanceId)?.date || ""}؟`
            : ""
        }
        onConfirm={() => {
          if (!deleteAttendanceId) return;
          setAttendance((prev) => prev.filter((a) => a.id !== deleteAttendanceId));
          toast.success("تم حذف سجل الحضور");
          setDeleteAttendanceId(null);
        }}
      />
    </div>
  );
}
