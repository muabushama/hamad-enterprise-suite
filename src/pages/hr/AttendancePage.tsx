import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { parseISO } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle, Edit, Trash2, MapPin, CalendarDays, Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { formatDurationMinutes, formatHoursDecimal } from "@/lib/attendanceUtils";
import { useAuth } from "@/hooks/useAuth";
import {
  loadAttendance,
  saveAttendance,
  DEFAULT_ATTENDANCE,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { loadEmployees, DEFAULT_EMPLOYEES, employeeWorkLocationIds } from "@/lib/employeesStorage";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import {
  MONTHLY_EMERGENCY_HOURS,
  saveTimeAllowanceOverride,
} from "@/lib/hrTimeAllowance";
import {
  loadWorkLocations,
  DEFAULT_WORK_LOCATIONS,
} from "@/lib/workLocationsStorage";
import { validatePunchAtAnyLocation, distanceMeters } from "@/lib/attendanceGeo";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { PerformanceAdjustmentsPanel } from "@/components/hr/PerformanceAdjustmentsPanel";
import { EmployeeAttendanceCard } from "@/components/hr/EmployeeAttendanceCard";
import { TodayPunchPanel } from "@/components/hr/TodayPunchPanel";
import {
  attendanceMetricsFor,
  buildAttendanceSummaries,
  todayAttendanceCounts,
} from "@/lib/attendanceBoard";
import { endOpenBreak, isOnBreak, startBreak, breakDurationMs, formatElapsedMs } from "@/lib/attendanceBreaks";
import {
  hasCheckIn,
  hasCheckOut,
  nextAttendanceId,
  openSessionOf,
  sessionsOnDate,
  toPunchSessionViews,
} from "@/lib/attendanceSessions";

/** مدة الخروج المتواصل قبل إنهاء الوردية تلقائياً — تمتص انحراف الـ GPS المؤقت. */
const AUTO_CHECKOUT_GRACE_MS = 3 * 60 * 1000;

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
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [allowanceTick, setAllowanceTick] = useState(0);
  const [deleteAttendanceId, setDeleteAttendanceId] = useState<number | null>(null);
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

  const summaryRows = useMemo(
    () =>
      buildAttendanceSummaries({
        employees,
        shifts,
        attendance: visibleAttendance,
        weekDate,
        monthDate,
        monthRef,
        todayIso,
        employeeIds: isEmployeePortal && employeeId ? [employeeId] : undefined,
      }),
    [visibleAttendance, weekDate, monthDate, monthRef, todayIso, employees, shifts, allowanceTick, isEmployeePortal, employeeId],
  );
  const todayCounts = todayAttendanceCounts(summaryRows);
  const presentPct = todayCounts.workforce ? Math.round((todayCounts.presentCount / todayCounts.workforce) * 100) : 0;
  const latePct = todayCounts.workforce ? Math.round((todayCounts.lateCount / todayCounts.workforce) * 100) : 0;
  const absentPct = todayCounts.workforce ? Math.round((todayCounts.absentCount / todayCounts.workforce) * 100) : 0;

  const selfUserId = employeeId || (isAuthenticated && !isAdmin ? `USR:${displayEmail || "user"}` : "");
  const selfUserName =
    employeeName ||
    hrStaffName ||
    displayEmail ||
    "مستخدم النظام";
  const today = new Date().toISOString().split("T")[0];
  const myTodaySessions = sessionsOnDate(attendance, selfUserId, today);
  const myToday = openSessionOf(myTodaySessions) ?? myTodaySessions[myTodaySessions.length - 1];
  const myOpen = openSessionOf(myTodaySessions);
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

  const resolveEmployeeLocations = (empId: string, existingLocId?: string) => {
    const locs = loadWorkLocations(DEFAULT_WORK_LOCATIONS);
    const emp = employees.find((e) => e.id === empId);
    const assigned = employeeWorkLocationIds(emp)
      .map((id) => locs.find((l) => l.id === id))
      .filter((l): l is NonNullable<typeof l> => !!l);
    if (existingLocId) {
      const current = locs.find((l) => l.id === existingLocId);
      if (current && !assigned.some((l) => l.id === current.id)) assigned.unshift(current);
    }
    if (assigned.length) return assigned;
    const pref = emp?.defaultAttendanceLocationId || emp?.primaryWorkLocationId;
    const one = locs.find((l) => l.id === pref);
    return one ? [one] : locs.slice(0, 1);
  };

  const handleSelfCheckIn = async () => {
    if (!selfUserId) return;
    if (myOpen) {
      toast.info("سجّل الانصراف للحركة الحالية قبل حضور جديد");
      return;
    }
    const emp = employees.find((e) => e.id === selfUserId);
    const workLocs = resolveEmployeeLocations(selfUserId);
    const checkIn = nowTime();
    const loc = await getLocation();
    const geo = validatePunchAtAnyLocation(loc, workLocs, { skipGeo: isAdmin });
    if (geo.ok) {
      const matched = workLocs.find((l) => l.id === geo.workLocationId);
      if (matched?.singlePunch) {
        const already = attendance.some(
          (r) =>
            r.employeeId === selfUserId &&
            r.workLocationId === matched.id &&
            hasCheckIn(r)
        );
        if (already) {
          toast.error(`مكان «${matched.name}» يسمح بالبصم مرة واحدة فقط لهذا العامل`);
          return;
        }
      }
    }
    if (!geo.ok) {
      toast.error(geo.error);
      return;
    }
    const placeholder = myTodaySessions.find((r) => !hasCheckIn(r));
    if (placeholder) {
      setAttendance((prev) =>
        prev.map((r) =>
          r.id === placeholder.id
            ? {
                ...r,
                checkIn,
                checkInLocation: geo.locationStr,
                checkOut: "-",
                status: "pending",
                workLocationId: geo.workLocationId,
                workLocationName: geo.workLocationName,
              }
            : r
        )
      );
    } else {
      setAttendance((prev) => [
        {
          id: nextAttendanceId(prev),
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
    toast.success(myTodaySessions.some(hasCheckIn) ? "تم تسجيل حضور جديد" : "تم تسجيل الحضور");
  };

  const handleSelfCheckOut = async () => {
    if (!selfUserId) return;
    if (!myOpen) {
      toast.error("سجّل الحضور أولاً");
      return;
    }
    const workLocs = resolveEmployeeLocations(selfUserId, myOpen.workLocationId);
    const sessionLoc = workLocs.find((l) => l.id === myOpen.workLocationId) ?? workLocs[0];
    if (sessionLoc?.singlePunch) {
      toast.error(
        `مكان «${sessionLoc.name}» بصمة لمرة واحدة — لا يُسجَّل انصراف منفصل (الحضور يكفي)`
      );
      return;
    }
    const checkOut = nowTime();
    const loc = await getLocation();
    const geo = validatePunchAtAnyLocation(loc, workLocs, { skipGeo: isAdmin });
    if (!geo.ok) {
      toast.error(geo.error);
      return;
    }
    setAttendance((prev) =>
      prev.map((r) =>
        r.id === myOpen.id
          ? {
              ...r,
              checkOut,
              checkOutLocation: geo.locationStr,
              status: "active",
              workLocationId: geo.workLocationId ?? r.workLocationId,
              workLocationName: geo.workLocationName ?? r.workLocationName,
              breaks: endOpenBreak(r.breaks),
            }
          : r
      )
    );
    toast.success("تم تسجيل الانصراف — تقدر تسجّل حضور تاني في نفس اليوم");
  };

  const handleToggleBreak = () => {
    if (!myOpen) {
      toast.error("سجّل الحضور أولاً عشان تبدأ الراحة");
      return;
    }
    const currentlyOn = isOnBreak(myOpen.breaks);
    setAttendance((prev) =>
      prev.map((r) =>
        r.id === myOpen.id
          ? { ...r, breaks: currentlyOn ? endOpenBreak(r.breaks) : startBreak(r.breaks) }
          : r,
      ),
    );
    toast.success(currentlyOn ? "تم إنهاء الراحة" : "بدأت الراحة — بدون خصم من المرتب");
  };

  const autoLeftRef = useRef(false);
  const outsideSinceRef = useRef<number | null>(null);
  useEffect(() => {
    autoLeftRef.current = false;
    outsideSinceRef.current = null;
    if (isAdmin || !myOpen) return;
    if (!navigator.geolocation) return;
    const sites = resolveEmployeeLocations(selfUserId, myOpen.workLocationId)
      .map((l) => {
        const lat = Number(l.lat);
        const lng = Number(l.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { name: l.name, lat, lng, radius: Math.min(100, Math.max(50, l.radiusMeters ?? 100)) };
      })
      .filter((s): s is NonNullable<typeof s> => !!s);
    if (!sites.length) return;
    const maxRadius = Math.max(...sites.map((s) => s.radius));
    const openId = myOpen.id;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (autoLeftRef.current) return;

        // قراءة GPS واحدة تنحرف عشرات الأمتار داخل المباني، وكانت تُنهي وردية
        // موظف موجود فعلاً. نتجاهل القراءات غير الدقيقة ونشترط خروجاً مستمراً.
        const accuracy = pos.coords.accuracy ?? 0;
        if (accuracy > maxRadius) return;

        const nearest = sites
          .map((s) => ({ ...s, dist: distanceMeters(pos.coords.latitude, pos.coords.longitude, s.lat, s.lng) }))
          .sort((a, b) => a.dist - b.dist)[0];
        if (nearest && nearest.dist <= nearest.radius + accuracy) {
          outsideSinceRef.current = null;
          return;
        }
        const now = Date.now();
        if (outsideSinceRef.current === null) {
          outsideSinceRef.current = now;
          return;
        }
        if (now - outsideSinceRef.current < AUTO_CHECKOUT_GRACE_MS) return;

        let left = false;
        setAttendance((prev) => {
          const row = prev.find((r) => r.id === openId);
          if (!row || isOnBreak(row.breaks) || hasCheckOut(row)) return prev;
          autoLeftRef.current = true;
          left = true;
          const loc = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
          return prev.map((r) =>
            r.id === openId
              ? {
                  ...r,
                  checkOut: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
                  checkOutLocation: `${loc} (مغادرة تلقائية ~${Math.round(nearest?.dist ?? 0)}م)`,
                  status: "active",
                  breaks: endOpenBreak(r.breaks),
                }
              : r,
          );
        });
        if (left) {
          toast.info(`تم إنهاء الحركة تلقائياً لخروجك من كل أماكن العمل المعتمدة`);
        }
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isAdmin, myOpen?.id, selfUserId]);

  const saveEmployeeHours = (employeeId: string, extraHours: number, notes: string) => {
    saveTimeAllowanceOverride({
      employeeId,
      periodKey: monthRef,
      extraHours,
    });
    setAttendance((prev) =>
      prev.map((r) =>
        r.employeeId === employeeId && r.date === todayIso ? { ...r, notes } : r,
      ),
    );
    setAllowanceTick((n) => n + 1);
    toast.success("تم حفظ الساعات والملاحظة");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="الحضور والانصراف"
        subtitle="حضور وانصراف أكتر من مرة في نفس اليوم — التايمر لكل حركة — المغادرة التلقائية عند 100م"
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
        <div className="rounded-3xl border bg-sky-50 p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-sky-900">تسجيل اليوم</p>
              <p className="text-xs text-muted-foreground">
                {today} — مسموح حضور وانصراف أكتر من مرة
                {myTodaySessions.filter(hasCheckIn).length
                  ? ` · ${myTodaySessions.filter(hasCheckIn).length} حركة`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="bg-blue-700 hover:bg-blue-800" onClick={handleSelfCheckIn} disabled={Boolean(myOpen)}>
                تسجيل حضور الآن
              </Button>
              <Button
                className={
                  isOnBreak(myOpen?.breaks)
                    ? "bg-amber-600 hover:bg-amber-700"
                    : "bg-amber-500 hover:bg-amber-600"
                }
                onClick={handleToggleBreak}
                disabled={!myOpen}
              >
                <Coffee className="h-4 w-4" />
                {isOnBreak(myOpen?.breaks) ? "إنهاء الراحة" : "راحة"}
              </Button>
              <Button variant="outline" onClick={handleSelfCheckOut} disabled={!myOpen}>
                تسجيل انصراف الآن
              </Button>
            </div>
          </div>
          <TodayPunchPanel
            checkIn={myOpen?.checkIn || (hasCheckIn(myToday) ? myToday!.checkIn : "")}
            checkOut={myOpen ? "" : hasCheckOut(myToday) ? myToday!.checkOut : ""}
            location={myOpen?.workLocationName || myOpen?.checkInLocation || myToday?.workLocationName || myToday?.checkInLocation || ""}
            checkOutLocation={myOpen?.checkOutLocation || myToday?.checkOutLocation}
            breaks={myOpen?.breaks ?? myToday?.breaks}
            sessions={toPunchSessionViews(myTodaySessions)}
            canToggleBreak
            onToggleBreak={handleToggleBreak}
          />
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="حاضرون اليوم"
          value={String(todayCounts.presentCount)}
          change={`${presentPct}% من القوة`}
          changeType={presentPct >= 80 ? "positive" : "neutral"}
          icon={UserCheck}
          iconColor="bg-emerald-50 text-emerald-700"
          onClick={() => navigate("/hr/attendance/today?status=present")}
        />
        <StatCard
          title="في راحة الآن"
          value={String(todayCounts.onBreakCount)}
          change="بدون خصم من المرتب"
          changeType="neutral"
          icon={Coffee}
          iconColor="bg-amber-50 text-amber-700"
          onClick={() => navigate("/hr/attendance/today?status=break")}
        />
        <StatCard
          title="متأخرون / غير مكتمل"
          value={String(todayCounts.lateCount)}
          change={`${latePct}%`}
          changeType={todayCounts.lateCount > 0 ? "negative" : "neutral"}
          icon={Clock}
          iconColor="bg-amber-50 text-amber-700"
          onClick={() => navigate("/hr/attendance/today?status=late")}
        />
        <StatCard
          title="غائبون"
          value={String(todayCounts.absentCount)}
          change={`${absentPct}%`}
          changeType={todayCounts.absentCount > 0 ? "negative" : "neutral"}
          icon={AlertTriangle}
          iconColor="bg-rose-50 text-rose-700"
          onClick={() => navigate("/hr/attendance/today?status=absent")}
        />
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-base font-bold">كروت الموظفين</h2>
            <p className="text-xs text-muted-foreground">
              كل خانة بنسبة مئوية من ساعات الشيفت. التأخير يُخصم من رصيد {MONTHLY_EMERGENCY_HOURS} ساعات طارئة شهرياً.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="space-y-1">
              <Label className="text-xs">أسبوع يتضمن التاريخ</Label>
              <Input type="date" value={weekRef} onChange={(e) => setWeekRef(e.target.value)} className="w-auto" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">الشهر</Label>
              <Input type="month" value={monthRef} onChange={(e) => setMonthRef(e.target.value)} className="w-auto" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {summaryRows.map((row) => (
            <EmployeeAttendanceCard
              key={row.employeeId}
              row={row}
              monthRef={monthRef}
              canManage={canManageAll}
              extraDraft={allowanceDraft[row.employeeId] ?? String(row.pool.extraHours || "")}
              noteDraft={noteDraft[row.employeeId] ?? (row.notes !== "—" ? row.notes : "")}
              onExtraChange={(v) => setAllowanceDraft((d) => ({ ...d, [row.employeeId]: v }))}
              onNoteChange={(v) => setNoteDraft((d) => ({ ...d, [row.employeeId]: v }))}
              onSave={() =>
                saveEmployeeHours(
                  row.employeeId,
                  Number(allowanceDraft[row.employeeId] || "0") || 0,
                  noteDraft[row.employeeId] ?? (row.notes !== "—" ? row.notes : ""),
                )
              }
            />
          ))}
        </div>
      </div>

      {canManageAll && <PerformanceAdjustmentsPanel canManage />}

      <div className="space-y-3">
        <h2 className="text-base font-bold">سجلات الحضور اليومية</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleAttendance.map((row) => {
            const m = row.checkIn && row.checkIn !== "-" ? attendanceMetricsFor(row, employees, shifts) : null;
            const leaveDay = row.status === "inactive";
            const portionPct = m ? Math.round(m.portion * 100) : 0;
            const delayPct = m ? Math.round((m.delayMin / Math.max(1, (m.netMin || 1) + m.delayMin + m.earlyMin)) * 100) : 0;
            return (
              <div key={row.id} className="space-y-3 rounded-3xl border bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold">{row.name}</p>
                    <p className="text-xs text-muted-foreground">{row.department || "—"}</p>
                  </div>
                  <StatusBadge
                    status={row.status === "active" ? "active" : row.status === "pending" ? "pending" : "inactive"}
                  />
                </div>
                {isOnBreak(row.breaks) && (
                  <p className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-800">
                    <Coffee className="h-3.5 w-3.5" />
                    في راحة الآن — بدون خصم
                  </p>
                )}
                {(row.breaks?.length || 0) > 0 && (
                  <p className="text-[11px] text-amber-800">
                    راحة اليوم: {formatElapsedMs(breakDurationMs(row.breaks))} — لا تُخصم من المرتب
                  </p>
                )}
                <div className="grid grid-cols-3 gap-2 text-sm">
                  <div className="rounded-2xl bg-slate-50 p-2">
                    <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <CalendarDays className="h-3 w-3" />
                      التاريخ
                    </p>
                    <p className="font-semibold">{row.date}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-2">
                    <p className="text-[10px] text-muted-foreground">الحضور</p>
                    <p className="font-mono font-bold" dir="ltr">{row.checkIn}</p>
                  </div>
                  <div className="rounded-2xl bg-sky-50 p-2">
                    <p className="text-[10px] text-muted-foreground">الانصراف</p>
                    <p className="font-mono font-bold" dir="ltr">{row.checkOut}</p>
                  </div>
                </div>
                {m && (
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="rounded-2xl bg-violet-50 p-2">
                      ساعات اليوم: {formatHoursDecimal(m.hours)}
                      <span className="ms-1 rounded-full bg-white px-1.5 py-0.5 font-bold text-violet-700">{portionPct}%</span>
                    </div>
                    <div className="rounded-2xl bg-amber-50 p-2">
                      {leaveDay
                        ? "إجازة (يوم كامل)"
                        : `تأخير ${formatDurationMinutes(m.delayMin)} — مبكر ${formatDurationMinutes(m.earlyMin)}`}
                      {!leaveDay && (
                        <span className="ms-1 rounded-full bg-white px-1.5 py-0.5 font-bold text-amber-700">{delayPct}%</span>
                      )}
                    </div>
                  </div>
                )}
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {row.workLocationName || row.checkInLocation || "—"} — الشيفت: {row.shiftName || "—"}
                  {row.holidayDouble ? " — أجر مضاعف (عطلة)" : ""}
                </p>
                {row.notes ? <p className="text-[11px]">ملاحظة: {row.notes}</p> : null}
                {canManageAll && (
                  <div className="flex justify-end gap-1">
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
              </div>
            );
          })}
        </div>
      </div>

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
