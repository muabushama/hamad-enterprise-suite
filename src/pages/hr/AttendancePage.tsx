import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { parseISO, isSameWeek, isSameMonth } from "date-fns";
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
  delayMinutes,
  netWorkMinutes,
  overtimeMinutes,
  formatDurationMinutes,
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
import {
  loadWorkLocations,
  DEFAULT_WORK_LOCATIONS,
} from "@/lib/workLocationsStorage";
import { validatePunchAtLocation } from "@/lib/attendanceGeo";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { PerformanceAdjustmentsPanel } from "@/components/hr/PerformanceAdjustmentsPanel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
  const [attendance, setAttendance] = useState<StoredAttendanceRow[]>(() =>
    loadAttendance(DEFAULT_ATTENDANCE)
  );
  const [weekRef, setWeekRef] = useState("2026-03-28");
  const [monthRef, setMonthRef] = useState("2026-03");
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

  const summaryRows = useMemo(() => {
    const ids = [...new Set(visibleAttendance.map((a) => a.employeeId))].filter(Boolean);
    return ids.map((eid) => {
      const rows = visibleAttendance.filter((a) => a.employeeId === eid);
      const name = rows[0]?.name ?? eid;
      const inWeek = rows.filter((r) =>
        isSameWeek(parseISO(r.date), weekDate, { weekStartsOn: 6 })
      );
      const inMonth = rows.filter((r) => isSameMonth(parseISO(r.date), monthDate));

      let weekNet = 0,
        monthNet = 0,
        weekDelay = 0,
        monthDelay = 0,
        weekOt = 0,
        monthOt = 0;

      for (const r of inWeek) {
        if (r.status === "active" && r.checkIn !== "-" && r.checkOut !== "-") {
          weekNet += netWorkMinutes(r.checkIn, r.checkOut);
          weekDelay += delayMinutes(r.checkIn);
          weekOt += overtimeMinutes(r.checkIn, r.checkOut);
        }
      }
      for (const r of inMonth) {
        if (r.status === "active" && r.checkIn !== "-" && r.checkOut !== "-") {
          monthNet += netWorkMinutes(r.checkIn, r.checkOut);
          monthDelay += delayMinutes(r.checkIn);
          monthOt += overtimeMinutes(r.checkIn, r.checkOut);
        }
      }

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
      return {
        name,
        department: dept,
        attendPct: `${attendPct}%`,
        notes: notes || "—",
        weekNet: formatDurationMinutes(weekNet),
        monthNet: formatDurationMinutes(monthNet),
        weekDelay: formatDurationMinutes(weekDelay),
        monthDelay: formatDurationMinutes(monthDelay),
        weekOt: formatDurationMinutes(weekOt),
        monthOt: formatDurationMinutes(monthOt),
      };
    });
  }, [visibleAttendance, weekDate, monthDate]);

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
        subtitle="ملخص وقت العمل والتأخير والساعات الزائدة لكل موظف أسبوعياً وشهرياً"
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
            صافي العمل بعد خصم ساعة راحة عند يوم يزيد عن 6 ساعات؛ التأخير بعد 08:05؛
            الزيادة عن 8 ساعات صافية.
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
                  <p className="text-sm font-medium text-primary mt-1">
                    نسبة الحضور خلال الفترة: {row.attendPct}
                  </p>
                  <p className="text-xs text-muted-foreground">ملاحظة: {row.notes}</p>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">وقت الأسبوع</p>
                      <p className="font-bold">{row.weekNet}</p>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2">
                      <p className="text-xs text-muted-foreground">وقت الشهر</p>
                      <p className="font-bold">{row.monthNet}</p>
                    </div>
                    <div className="rounded-md bg-warning/10 p-2">
                      <p className="text-xs text-muted-foreground">تأخير أسبوع</p>
                      <p className="font-bold">{row.weekDelay}</p>
                    </div>
                    <div className="rounded-md bg-warning/10 p-2">
                      <p className="text-xs text-muted-foreground">تأخير شهر</p>
                      <p className="font-bold">{row.monthDelay}</p>
                    </div>
                    <div className="rounded-md bg-primary/10 p-2">
                      <p className="text-xs text-muted-foreground">زيادة أسبوع</p>
                      <p className="font-bold">{row.weekOt}</p>
                    </div>
                    <div className="rounded-md bg-primary/10 p-2">
                      <p className="text-xs text-muted-foreground">زيادة شهر</p>
                      <p className="font-bold">{row.monthOt}</p>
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
                      <p className="text-xs text-muted-foreground">التاريخ</p>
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
