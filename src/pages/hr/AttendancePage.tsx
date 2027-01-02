import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { parseISO } from "date-fns";
import { PageHeader } from "@/components/PageHeader";
import { CardGridSkeleton } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { StatCard } from "@/components/StatCard";
import { UserCheck, Clock, AlertTriangle, Coffee } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { localIsoDate, nowClockWithSeconds } from "@/lib/attendanceUtils";
import { normalizeLoginId } from "@/lib/demoAuth";
import { employeeMatchesPayrollCode } from "@/lib/payrollRowMatch";
import { attendanceBelongsToEmployee } from "@/lib/attendanceMatch";
import { refreshAttendanceFromServer, useAttendanceServerRefresh } from "@/lib/hrDirectFetch";
import { useAuth } from "@/hooks/useAuth";
import {
  loadAttendance,
  persistAttendance,
  persistAttendanceAndPush,
  relinkAttendanceToEmployees,
  attendanceIdEq,
  ERP_ATTENDANCE_CHANGED_EVENT,
  type AttendanceId,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  clearPresence,
  upsertPresenceHeartbeat,
  PRESENCE_HEARTBEAT_MS,
} from "@/lib/attendancePresence";
import { loadEmployees, DEFAULT_EMPLOYEES, resolveEmployeePunchLocations, ERP_EMPLOYEES_CHANGED_EVENT } from "@/lib/employeesStorage";
import { useEmployees, useErpRecords } from "@/lib/db/queries";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { saveTimeAllowanceOverride } from "@/lib/hrTimeAllowance";
import { applyUnusedPermissionReturn } from "@/lib/permissionBalance";
import { logOps } from "@/lib/opsAudit";
import { loadWorkLocations } from "@/lib/workLocationsStorage";
import { validatePunchAtAnyLocation, distanceMeters, punchRadiusMeters, shouldAutoCheckoutOnLeave } from "@/lib/attendanceGeo";
import { collectPunchLocation } from "@/lib/attendanceLocation";
import { ensureShiftEndAutoCheckouts } from "@/lib/shiftAutoCheckout";
import { PerformanceAdjustmentsPanel } from "@/components/hr/PerformanceAdjustmentsPanel";
import { EmployeeAttendanceCard } from "@/components/hr/EmployeeAttendanceCard";
import { TodayPunchPanel } from "@/components/hr/TodayPunchPanel";
import {
  buildAttendanceSummaries,
  isAttendanceRestDay,
  todayAttendanceCounts,
} from "@/lib/attendanceBoard";
import { endOpenBreak, isOnBreak, startBreak } from "@/lib/attendanceBreaks";
import {
  hasCheckIn,
  hasCheckOut,
  nextAttendanceId,
  openSessionOf,
  sessionsAroundShift,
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
  const employeesQuery = useEmployees();
  const attendanceQuery = useErpRecords<StoredAttendanceRow>("erp_attendance_v2", { select: "detail" });
  const [employees, setEmployees] = useState(() => loadEmployees(DEFAULT_EMPLOYEES));
  const shifts = useMemo(() => loadShifts(DEFAULT_SHIFTS), []);
  const [attendance, setAttendance] = useState<StoredAttendanceRow[]>(() => loadAttendance());
  const todayIso = localIsoDate();
  const [weekRef, setWeekRef] = useState(todayIso);
  const [monthRef, setMonthRef] = useState(todayIso.slice(0, 7));
  const [allowanceDraft, setAllowanceDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [allowanceTick, setAllowanceTick] = useState(0);
  const [punchBusy, setPunchBusy] = useState(false);
  const punchLock = useRef(false);
  const canManageAll = (isAdmin || isHrStaff) && !isEmployeePortal;
  useAttendanceServerRefresh(true);

  useEffect(() => {
    if (employeesQuery.data?.rows?.length) {
      setEmployees(employeesQuery.data.rows as typeof employees);
    }
  }, [employeesQuery.data]);

  useEffect(() => {
    if (attendanceQuery.data?.rows) {
      setAttendance(attendanceQuery.data.rows);
    }
  }, [attendanceQuery.data]);

  useEffect(() => {
    const refresh = () => setEmployees(loadEmployees(DEFAULT_EMPLOYEES));
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_EMPLOYEES_CHANGED_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    if (relinkAttendanceToEmployees(employees)) setAttendance(loadAttendance());
  }, [employees]);

  const commitAttendance = useCallback((updater: (prev: StoredAttendanceRow[]) => StoredAttendanceRow[]) => {
    setAttendance((prev) => {
      persistAttendance(updater(prev));
      return loadAttendance();
    });
  }, []);

  const commitAttendanceAndPush = useCallback(
    async (updater: (prev: StoredAttendanceRow[]) => StoredAttendanceRow[], requiredIds: AttendanceId[] = []) => {
      const prev = loadAttendance();
      const next = updater(prev);
      setAttendance(next);
      try {
        await persistAttendanceAndPush(next, requiredIds);
      } catch (error) {
        const saved = loadAttendance();
        const message = error instanceof Error ? error.message : "";
        const saveFailed = message.includes("ما قدرناش نحفظ") || message.includes("لا يوجد حضور");
        if (saveFailed && !saved.length) {
          setAttendance(saved);
        } else {
          setAttendance(saved.length ? saved : next);
        }
        throw error;
      }
      setAttendance(loadAttendance());
    },
    [],
  );

  useEffect(() => {
    const refresh = () => {
      ensureShiftEndAutoCheckouts();
      setAttendance(loadAttendance());
    };
    refresh();
    const tick = window.setInterval(refresh, 30_000);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_ATTENDANCE_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_ATTENDANCE_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
      window.clearInterval(tick);
    };
  }, [todayIso]);

  const weekDate = parseISO(weekRef);
  const [y, m] = monthRef.split("-").map(Number);
  const monthDate = new Date(y, m - 1, 15);

  const visibleAttendance = useMemo(() => {
    if (!isEmployeePortal || !employeeId) return attendance;
    const emp = employees.find((e) => e.id === employeeId);
    return attendance.filter((a) => a.employeeId === employeeId || attendanceBelongsToEmployee(a, emp, employeeId));
  }, [attendance, isEmployeePortal, employeeId, employees]);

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
  const restDay = isAttendanceRestDay(todayIso);
  const { loading: attendanceLoading } = useErpLoadState({
    keys: ["erp_attendance_v2", "erp_employees_v1"],
    hasRows: employees.length > 0 || attendance.length > 0,
  });
  const workingForce = Math.max(0, todayCounts.workforce - todayCounts.restCount);
  const presentPct = workingForce ? Math.round((todayCounts.presentCount / workingForce) * 100) : 0;
  const latePct = workingForce ? Math.round((todayCounts.lateCount / workingForce) * 100) : 0;
  const absentPct = workingForce ? Math.round((todayCounts.absentCount / workingForce) * 100) : 0;

  const selfUserId = useMemo(() => {
    if (employeeId) return employeeId;
    const mail = normalizeLoginId(displayEmail || "");
    const hit = employees.find(
      (x) =>
        normalizeLoginId(x.loginEmail || "") === mail ||
        normalizeLoginId(x.id) === mail ||
        employeeMatchesPayrollCode(x, mail) ||
        (employeeName && x.name.trim() === employeeName.trim()),
    );
    return hit?.id || "";
  }, [employeeId, displayEmail, employees, employeeName]);
  const selfUserName =
    employees.find((e) => e.id === selfUserId)?.name ||
    employeeName ||
    hrStaffName ||
    displayEmail ||
    "مستخدم النظام";
  const today = todayIso;
  const myTodaySessions = sessionsOnDate(attendance, selfUserId, today, employees);
  const myToday = openSessionOf(myTodaySessions) ?? myTodaySessions[myTodaySessions.length - 1];
  const myOpen = openSessionOf(myTodaySessions);
  const selfShift = shifts.find((s) => s.id === employees.find((e) => e.id === selfUserId)?.shiftId);
  const assignedPunchSites = useMemo(
    () => (selfUserId ? resolveEmployeePunchLocations(employees.find((e) => e.id === selfUserId), loadWorkLocations([])) : []),
    [selfUserId, employees],
  );
  const getLocation = async () => {
    if (isAdmin) return "admin-skip";
    return collectPunchLocation();
  };


  const resolveEmployeeLocations = (empId: string, existingLocId?: string) => {
    const locs = loadWorkLocations([]);
    const emp = loadEmployees([]).find((e) => e.id === empId) || employees.find((e) => e.id === empId);
    return resolveEmployeePunchLocations(emp, locs, existingLocId);
  };

  const handleSelfCheckIn = async () => {
    if (punchLock.current) return;
    if (!selfUserId) {
      toast.error("حساب الموظف غير مربوط — راجع الإدارة");
      return;
    }
    if (myOpen) {
      toast.info("سجّل الانصراف للحركة الحالية قبل حضور جديد");
      return;
    }
    punchLock.current = true;
    setPunchBusy(true);
    try {
    try {
      await refreshAttendanceFromServer();
    } catch {
      /* نكمّل بالبيانات المحلية لو السحابة اتأخرت */
    }
    const liveEmployees = loadEmployees([]);
    setEmployees(liveEmployees);
    const emp =
      liveEmployees.find((e) => e.id === selfUserId) ||
      liveEmployees.find((e) =>
        attendanceBelongsToEmployee({ employeeId: selfUserId, name: employeeName || selfUserName }, e, e.id),
      );
    const punchEmployeeId = emp?.id || selfUserId;
    const workLocs = resolveEmployeeLocations(punchEmployeeId);
    if (!workLocs.length) {
      toast.error("حسابك مفيهوش مكان بصمة مربوط. راجع الإدارة وتأكد إن مكان الحضور اتحفظ على حسابك.");
      return;
    }
    const punchedAt = new Date();
    const checkIn = nowClockWithSeconds(punchedAt);
    const checkInAt = punchedAt.toISOString();
    const shift = shifts.find((s) => s.id === emp?.shiftId);
    const loc = await getLocation();
    const geo = validatePunchAtAnyLocation(loc, workLocs, { skipGeo: isAdmin });
    if (geo.ok) {
      const matched = workLocs.find((l) => l.id === geo.workLocationId);
      if (matched?.singlePunch) {
        const already = attendance.some(
          (r) =>
            (r.employeeId === punchEmployeeId || r.employeeId === selfUserId) &&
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
    const punchId = placeholder?.id ?? nextAttendanceId(attendance);
    try {
      if (placeholder) {
        await commitAttendanceAndPush(
          (prev) =>
            prev.map((r) =>
              attendanceIdEq(r.id, placeholder.id)
                ? {
                    ...r,
                    employeeId: punchEmployeeId,
                    name: emp?.name ?? r.name,
                    checkIn,
                    checkInAt,
                    checkInLocation: geo.locationStr,
                    checkOut: "-",
                    status: "pending",
                    workLocationId: geo.workLocationId,
                    workLocationName: geo.workLocationName,
                    updatedAtMs: Date.now(),
                  }
                : r,
            ),
          [placeholder.id],
        );
      } else {
        await commitAttendanceAndPush(
          (prev) => [
            {
              id: punchId,
              employeeId: punchEmployeeId,
              name: emp?.name ?? selfUserName ?? punchEmployeeId,
              department: emp?.department ?? "",
              checkIn,
              checkInAt,
              checkInLocation: geo.locationStr,
              checkOut: "-",
              status: "pending",
              date: today,
              updatedAtMs: Date.now(),
              workLocationId: geo.workLocationId,
              workLocationName: geo.workLocationName,
              shiftId: shift?.id || emp?.shiftId,
              shiftName: shift?.name,
            },
            ...prev,
          ],
          [punchId],
        );
      }
    } catch (error) {
      const saved = loadAttendance();
      const ok = saved.some((r) => attendanceIdEq(r.id, punchId) && hasCheckIn(r));
      if (ok) {
        toast.success("تم تسجيل الحضور — هيتزامن مع الأدمن تلقائي");
        return;
      }
      toast.error(error instanceof Error ? error.message : "ما قدرناش نسجّل الحضور — حاول تاني");
      return;
    }
    const returned = applyUnusedPermissionReturn(punchEmployeeId, today, checkIn);
    if (returned) {
      logOps({
        module: "الحضور",
        action: "تعديل",
        recordId: String(returned.id),
        by: selfUserName,
        summary: `إرجاع ${returned.returnedHours} ساعة إذن غير مستخدمة`,
        after: returned,
      });
      toast.success(`تم تسجيل الحضور وإرجاع ${returned.returnedHours} ساعة إلى رصيد الإذن`);
      return;
    }
    toast.success(myTodaySessions.some(hasCheckIn) ? "تم تسجيل حضور جديد" : "تم تسجيل الحضور");
    } finally {
      punchLock.current = false;
      setPunchBusy(false);
    }
  };

  const handleSelfCheckOut = async () => {
    if (punchLock.current) return;
    if (!selfUserId) return;
    const openRows = myTodaySessions.filter((r) => hasCheckIn(r) && !hasCheckOut(r));
    if (!openRows.length) {
      toast.error("سجّل الحضور أولاً");
      return;
    }
    const latestOpen = openRows[openRows.length - 1];
    const workLocs = resolveEmployeeLocations(selfUserId, latestOpen.workLocationId);
    const sessionLoc = workLocs.find((l) => l.id === latestOpen.workLocationId) ?? workLocs[0];
    if (sessionLoc?.singlePunch) {
      toast.error(
        `مكان «${sessionLoc.name}» بصمة لمرة واحدة — لا يُسجَّل انصراف منفصل (الحضور يكفي)`
      );
      return;
    }
    punchLock.current = true;
    setPunchBusy(true);
    try {
    const punchedAt = new Date();
    const checkOut = nowClockWithSeconds(punchedAt);
    const checkOutAt = punchedAt.toISOString();
    const loc = await getLocation();
    const geo = validatePunchAtAnyLocation(loc, workLocs, { skipGeo: isAdmin });
    if (!geo.ok) {
      toast.error(geo.error);
      return;
    }
    try {
      await commitAttendanceAndPush(
        (prev) =>
          prev.map((r) =>
            attendanceIdEq(r.id, latestOpen.id)
              ? {
                  ...r,
                  checkOut,
                  checkOutAt,
                  checkOutLocation: geo.locationStr,
                  status: "active",
                  workLocationId: geo.workLocationId ?? r.workLocationId,
                  workLocationName: geo.workLocationName ?? r.workLocationName,
                  breaks: endOpenBreak(r.breaks),
                  updatedAtMs: Date.now(),
                }
              : r,
          ),
        [latestOpen.id],
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "الانصراف اتحفظ هنا ومش وصل الأدمن");
      return;
    }
    clearPresence(selfUserId);
    const returned = applyUnusedPermissionReturn(selfUserId, today, checkOut);
    if (returned) {
      logOps({
        module: "الحضور",
        action: "تعديل",
        recordId: String(returned.id),
        by: selfUserName,
        summary: `إرجاع ${returned.returnedHours} ساعة إذن غير مستخدمة عند الانصراف`,
        after: returned,
      });
    }
    toast.success("تم تسجيل الانصراف — تقدر تسجّل حضور تاني في نفس اليوم");
    } finally {
      punchLock.current = false;
      setPunchBusy(false);
    }
  };

  const handleToggleBreak = () => {
    if (!myOpen) {
      toast.error("سجّل الحضور أولاً عشان تبدأ الراحة");
      return;
    }
    const currentlyOn = isOnBreak(myOpen.breaks);
    void commitAttendanceAndPush(
      (prev) =>
        prev.map((r) =>
          attendanceIdEq(r.id, myOpen.id)
            ? { ...r, breaks: currentlyOn ? endOpenBreak(r.breaks) : startBreak(r.breaks), updatedAtMs: Date.now() }
            : r,
        ),
      [myOpen.id],
    );
    toast.success(currentlyOn ? "تم إنهاء الراحة" : "بدأت الراحة — بدون خصم من المرتب");
  };

  const autoLeftRef = useRef(false);
  const outsideSinceRef = useRef<number | null>(null);
  useEffect(() => {
    autoLeftRef.current = false;
    outsideSinceRef.current = null;
    if (isAdmin || !myOpen) return;
    const selfEmp = loadEmployees(DEFAULT_EMPLOYEES).find((e) => e.id === selfUserId);
    if (!shouldAutoCheckoutOnLeave(selfEmp)) return;
    if (!navigator.geolocation) return;
    const sites = resolveEmployeeLocations(selfUserId, myOpen.workLocationId)
      .map((l) => {
        const lat = Number(l.lat);
        const lng = Number(l.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        return { name: l.name, lat, lng, radius: punchRadiusMeters(l) };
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

        const row = loadAttendance().find((r) => attendanceIdEq(r.id, openId));
        if (!row || isOnBreak(row.breaks) || hasCheckOut(row)) return;
        autoLeftRef.current = true;
        const punchedAt = new Date();
        const loc = `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`;
        void commitAttendanceAndPush(
          (prev) =>
            prev.map((r) =>
              attendanceIdEq(r.id, openId)
                ? {
                    ...r,
                    checkOut: nowClockWithSeconds(punchedAt),
                    checkOutAt: punchedAt.toISOString(),
                    checkOutLocation: `${loc} (مغادرة تلقائية ~${Math.round(nearest?.dist ?? 0)}م)`,
                    status: "active",
                    breaks: endOpenBreak(r.breaks),
                    updatedAtMs: punchedAt.getTime(),
                  }
                : r,
            ),
          [openId],
        );
        clearPresence(selfUserId);
        toast.info(`تم إنهاء الحركة تلقائياً لخروجك من كل أماكن العمل المعتمدة`);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [commitAttendanceAndPush, isAdmin, myOpen?.id, selfUserId]);

  useEffect(() => {
    if (isAdmin || !myOpen) return;
    const onResume = () => {
      if (autoLeftRef.current || document.visibilityState !== "visible") return;
      void (async () => {
        const loc = await collectPunchLocation();
        const workLocs = resolveEmployeeLocations(selfUserId, myOpen.workLocationId);
        const geo = validatePunchAtAnyLocation(loc, workLocs);
        if (geo.ok) {
          outsideSinceRef.current = null;
          return;
        }
        if (!geo.ok && !geo.error.includes("خارج نطاق")) return;
        const openId = myOpen.id;
        const punchedAt = new Date();
        autoLeftRef.current = true;
        await commitAttendanceAndPush(
          (prev) =>
            prev.map((r) =>
              attendanceIdEq(r.id, openId) && !hasCheckOut(r)
                ? {
                    ...r,
                    checkOut: nowClockWithSeconds(punchedAt),
                    checkOutAt: punchedAt.toISOString(),
                    checkOutLocation: `${loc} (مغادرة عند فتح التطبيق)`,
                    status: "active",
                    breaks: endOpenBreak(r.breaks),
                    updatedAtMs: punchedAt.getTime(),
                  }
                : r,
            ),
          [openId],
        );
        clearPresence(selfUserId);
      })();
    };
    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("focus", onResume);
    return () => {
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("focus", onResume);
    };
  }, [commitAttendanceAndPush, isAdmin, myOpen?.id, myOpen?.workLocationId, selfUserId]);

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
      {restDay && (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-bold">إجازة أسبوعية أو رسمية مدفوعة</p>
          <p className="text-xs mt-1">الجمعة إجازة أسبوعية مدفوعة ضمن أجر الشهر (30 يوماً) — لا حاجة للبصمة ولا تُحسب غياباً. العطلة الرسمية غير يوم العمل تُعامل بنفس الطريقة.</p>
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
                {today} — {restDay ? "اليوم راحة مدفوعة — البصمة اختيارية لو اشتغلت" : "مسموح حضور وانصراف أكتر من مرة"}
                {myTodaySessions.filter(hasCheckIn).length
                  ? ` · ${myTodaySessions.filter(hasCheckIn).length} حركة`
                  : ""}
              </p>
              <p className="mt-1 text-xs font-medium text-sky-800">
                {assignedPunchSites.length
                  ? `مكان البصمة: ${assignedPunchSites.map((l) => `${l.name} (${punchRadiusMeters(l)}م)`).join("، ")}`
                  : "لا يوجد مكان بصمة مربوط على الحساب — راجع الإدارة"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="bg-blue-700 hover:bg-blue-800" onClick={handleSelfCheckIn} disabled={Boolean(myOpen) || punchBusy} loading={punchBusy}>
                {punchBusy ? "جاري تحديد الموقع..." : "تسجيل حضور الآن"}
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
              <Button variant="outline" onClick={handleSelfCheckOut} disabled={!myOpen || punchBusy} loading={punchBusy}>
                {punchBusy ? "جاري التسجيل..." : "تسجيل انصراف الآن"}
              </Button>
            </div>
          </div>
          <TodayPunchPanel
            checkIn={myOpen?.checkIn || (hasCheckIn(myToday) ? myToday!.checkIn : "")}
            checkOut={myOpen ? "" : hasCheckOut(myToday) ? myToday!.checkOut : ""}
            checkInAt={myOpen?.checkInAt || myToday?.checkInAt}
            checkOutAt={myOpen ? undefined : myToday?.checkOutAt}
            location={myOpen?.workLocationName || myOpen?.checkInLocation || myToday?.workLocationName || myToday?.checkInLocation || ""}
            checkOutLocation={myOpen?.checkOutLocation || myToday?.checkOutLocation}
            breaks={myOpen?.breaks ?? myToday?.breaks}
            sessions={toPunchSessionViews(sessionsAroundShift(attendance, selfUserId, today, employees))}
            shift={selfShift}
            canToggleBreak
            onToggleBreak={handleToggleBreak}
          />
        </div>
      )}
      {canManageAll && (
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
          change={restDay ? "راحة مدفوعة — لا غياب" : `${absentPct}%`}
          changeType={todayCounts.absentCount > 0 ? "negative" : "neutral"}
          icon={AlertTriangle}
          iconColor="bg-rose-50 text-rose-700"
          onClick={() => navigate("/hr/attendance/today?status=absent")}
        />
      </div>
      )}

      {canManageAll && (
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
        {attendanceLoading ? (
          <CardGridSkeleton count={4} />
        ) : (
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
        )}
      </div>
      )}

      {canManageAll && <PerformanceAdjustmentsPanel canManage />}
    </div>
  );
}
