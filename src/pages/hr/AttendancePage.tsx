import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { parseISO } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle, Edit, Trash2, MapPin, CalendarDays, Coffee, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { formatDurationMinutes, formatHoursDecimal } from "@/lib/attendanceUtils";
import { useAuth } from "@/hooks/useAuth";
import {
  loadAttendance,
  persistAttendance,
  attendanceIdEq,
  ERP_ATTENDANCE_CHANGED_EVENT,
  type AttendanceId,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  applyOfflineInternetCheckout,
  clearPresence,
  dueOfflineCheckouts,
  formatCountdown,
  loadPresence,
  OFFLINE_AUTO_CHECKOUT_MS,
  offlineWarningFor,
  upsertPresenceHeartbeat,
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_STALE_MS,
  ERP_ATTENDANCE_PRESENCE_EVENT,
  type AttendancePresence,
} from "@/lib/attendancePresence";
import { loadEmployees, DEFAULT_EMPLOYEES, employeeWorkLocationIds } from "@/lib/employeesStorage";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { saveTimeAllowanceOverride } from "@/lib/hrTimeAllowance";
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
  const [attendance, setAttendance] = useState<StoredAttendanceRow[]>(() => loadAttendance());
  const todayIso = new Date().toISOString().slice(0, 10);
  const [weekRef, setWeekRef] = useState(todayIso);
  const [monthRef, setMonthRef] = useState(todayIso.slice(0, 7));
  const [allowanceDraft, setAllowanceDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [allowanceTick, setAllowanceTick] = useState(0);
  const [deleteAttendanceId, setDeleteAttendanceId] = useState<AttendanceId | null>(null);
  const [presence, setPresence] = useState<AttendancePresence[]>(() => loadPresence());
  const [presenceNow, setPresenceNow] = useState(() => Date.now());
  const canManageAll = (isAdmin || isHrStaff) && !isEmployeePortal;

  const commitAttendance = useCallback((updater: (prev: StoredAttendanceRow[]) => StoredAttendanceRow[]) => {
    setAttendance((prev) => {
      persistAttendance(updater(prev));
      return loadAttendance();
    });
  }, []);

  useEffect(() => {
    const refresh = () => setAttendance(loadAttendance());
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_ATTENDANCE_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_ATTENDANCE_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    const refresh = () => setPresence(loadPresence());
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_ATTENDANCE_PRESENCE_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_ATTENDANCE_PRESENCE_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setPresenceNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
      commitAttendance((prev) =>
        prev.map((r) =>
          attendanceIdEq(r.id, placeholder.id)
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
      commitAttendance((prev) => [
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
    commitAttendance((prev) =>
      prev.map((r) =>
        attendanceIdEq(r.id, myOpen.id)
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
    clearPresence(selfUserId);
    toast.success("تم تسجيل الانصراف — تقدر تسجّل حضور تاني في نفس اليوم");
  };

  const handleToggleBreak = () => {
    if (!myOpen) {
      toast.error("سجّل الحضور أولاً عشان تبدأ الراحة");
      return;
    }
    const currentlyOn = isOnBreak(myOpen.breaks);
    commitAttendance((prev) =>
      prev.map((r) =>
        attendanceIdEq(r.id, myOpen.id)
          ? { ...r, breaks: currentlyOn ? endOpenBreak(r.breaks) : startBreak(r.breaks) }
          : r,
      ),
    );
    toast.success(currentlyOn ? "تم إنهاء الراحة" : "بدأت الراحة — بدون خصم من المرتب");
  };

  const appliedOfflineRef = useRef(new Set<string>());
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
        commitAttendance((prev) => {
          const row = prev.find((r) => attendanceIdEq(r.id, openId));
          if (!row || isOnBreak(row.breaks) || hasCheckOut(row)) return prev;
          autoLeftRef.current = true;
          left = true;
          const loc = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
          return prev.map((r) =>
            attendanceIdEq(r.id, openId)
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
          clearPresence(selfUserId);
          toast.info(`تم إنهاء الحركة تلقائياً لخروجك من كل أماكن العمل المعتمدة`);
        }
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [commitAttendance, isAdmin, myOpen?.id, selfUserId]);

  useEffect(() => {
    if (isAdmin || !selfUserId || !myOpen?.workLocationId) return;
    const beat = () => {
      upsertPresenceHeartbeat({
        employeeId: selfUserId,
        name: selfUserName,
        sessionId: myOpen.id,
        workLocationId: myOpen.workLocationId,
        workLocationName: myOpen.workLocationName,
      });
    };
    beat();
    const id = window.setInterval(beat, PRESENCE_HEARTBEAT_MS);
    window.addEventListener("online", beat);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", beat);
    };
  }, [isAdmin, myOpen?.id, myOpen?.workLocationId, myOpen?.workLocationName, selfUserId, selfUserName]);

  useEffect(() => {
    if (isAdmin || !selfUserId || !myOpen?.workLocationId) return;
    const sessionId = myOpen.id;
    let offlineSince = typeof navigator !== "undefined" && navigator.onLine === false ? Date.now() : null;
    const tick = () => {
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      if (!offline) {
        offlineSince = null;
        return;
      }
      if (offlineSince == null) offlineSince = Date.now();
      const due = dueOfflineCheckouts(loadAttendance(), loadPresence()).some(
        (row) => row.employeeId === selfUserId && attendanceIdEq(row.sessionId, sessionId),
      );
      const fallbackDue = Date.now() - offlineSince >= PRESENCE_STALE_MS + OFFLINE_AUTO_CHECKOUT_MS;
      if (!due && !fallbackDue) return;
      commitAttendance((prev) => applyOfflineInternetCheckout(prev, sessionId));
      clearPresence(selfUserId);
      toast.info("تم تسجيل الانصراف تلقائياً بسبب انقطاع الإنترنت");
    };
    const id = window.setInterval(tick, 1000);
    const onOff = () => {
      if (offlineSince == null) offlineSince = Date.now();
    };
    const onOn = () => {
      offlineSince = null;
    };
    window.addEventListener("offline", onOff);
    window.addEventListener("online", onOn);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("offline", onOff);
      window.removeEventListener("online", onOn);
    };
  }, [commitAttendance, isAdmin, myOpen?.id, myOpen?.workLocationId, selfUserId]);

  useEffect(() => {
    if (!canManageAll) return;
    const due = dueOfflineCheckouts(attendance, presence, presenceNow).filter((row) => {
      const key = `${row.employeeId}:${row.sessionId}`;
      if (appliedOfflineRef.current.has(key)) return false;
      appliedOfflineRef.current.add(key);
      return true;
    });
    if (!due.length) return;
    commitAttendance((prev) => {
      let next = prev;
      for (const row of due) next = applyOfflineInternetCheckout(next, row.sessionId);
      return next;
    });
    for (const row of due) clearPresence(row.employeeId);
    toast.info(`تم تسجيل انصراف تلقائي بسبب انقطاع الإنترنت (${due.map((row) => row.name).join("، ")})`);
  }, [attendance, canManageAll, commitAttendance, presence, presenceNow]);

  const pendingOffline = useMemo(
    () =>
      presence.flatMap((row) => {
        const warn = offlineWarningFor(row.employeeId, presence, presenceNow);
        if (!warn) return [];
        const session = attendance.find((item) => attendanceIdEq(item.id, row.sessionId));
        if (!session || hasCheckOut(session) || !session.workLocationId) return [];
        return [{ ...row, ...warn }];
      }),
    [attendance, presence, presenceNow],
  );
  const myOfflineWarn =
    myOpen?.workLocationId && selfUserId ? offlineWarningFor(selfUserId, presence, presenceNow) : null;

  const saveEmployeeHours = (employeeId: string, extraHours: number, notes: string) => {
    saveTimeAllowanceOverride({
      employeeId,
      periodKey: monthRef,
      extraHours,
    });
    commitAttendance((prev) =>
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
        subtitle={undefined}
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
      {canManageAll && pendingOffline.length > 0 && (
        <div className="space-y-2 rounded-3xl border border-orange-200 bg-orange-50 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-orange-950">
            <WifiOff className="h-4 w-4" />
            انقطاع إنترنت — انصراف تلقائي خلال ٥ دقائق
          </p>
          {pendingOffline.map((row) => (
            <div
              key={`${row.employeeId}-${row.sessionId}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/80 px-3 py-2"
            >
              <div>
                <p className="text-sm font-bold">{row.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  هيحصل تسجيل خروج تلقائي بسبب انقطاع الإنترنت
                  {row.workLocationName ? ` — ${row.workLocationName}` : ""}
                </p>
              </div>
              <p className="font-mono text-2xl font-extrabold tabular-nums text-orange-800" dir="ltr">
                {formatCountdown(row.remainingMs)}
              </p>
            </div>
          ))}
        </div>
      )}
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
          {myOfflineWarn && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-3 py-2">
              <p className="text-xs font-bold text-orange-950">
                انقطع الإنترنت — هيتعمل تسجيل خروج تلقائي بسبب انقطاع الإنترنت
              </p>
              <p className="font-mono text-xl font-extrabold tabular-nums text-orange-800" dir="ltr">
                {formatCountdown(myOfflineWarn.remainingMs)}
              </p>
            </div>
          )}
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
              offlineCheckout={offlineWarningFor(row.employeeId, presence, presenceNow)}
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
            const offline = !hasCheckOut(row) ? offlineWarningFor(row.employeeId, presence, presenceNow) : null;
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
                {offline && (
                  <p className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-2 py-1 text-[11px] font-bold text-orange-900">
                    <WifiOff className="h-3.5 w-3.5" />
                    انصراف تلقائي بسبب انقطاع الإنترنت
                    <span className="font-mono tabular-nums" dir="ltr">{formatCountdown(offline.remainingMs)}</span>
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
            ? `هل تريد حذف سجل الحضور للموظف «${attendance.find((a) => attendanceIdEq(a.id, deleteAttendanceId))?.name || ""}» بتاريخ ${attendance.find((a) => attendanceIdEq(a.id, deleteAttendanceId))?.date || ""}؟`
            : ""
        }
        onConfirm={() => {
          if (!deleteAttendanceId) return;
          commitAttendance((prev) => prev.filter((a) => !attendanceIdEq(a.id, deleteAttendanceId)));
          toast.success("تم حذف سجل الحضور");
          setDeleteAttendanceId(null);
        }}
      />
    </div>
  );
}
