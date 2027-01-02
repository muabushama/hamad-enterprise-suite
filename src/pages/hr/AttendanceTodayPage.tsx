import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { parseISO } from "date-fns";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { ERP_ATTENDANCE_CHANGED_EVENT, loadAttendance, relinkAttendanceToEmployees } from "@/lib/attendanceStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { useCachedErpRows } from "@/lib/db/queries";
import { localIsoDate } from "@/lib/attendanceUtils";
import { attendanceBelongsToEmployee } from "@/lib/attendanceMatch";
import { useAttendanceServerRefresh } from "@/lib/hrDirectFetch";
import { DEFAULT_SHIFTS, loadShifts } from "@/lib/shiftsStorage";
import { buildAttendanceSummaries, todayAttendanceCounts, type TodayAttendanceStatus } from "@/lib/attendanceBoard";
import { EmployeeAttendanceCard } from "@/components/hr/EmployeeAttendanceCard";
import { printTable } from "@/lib/printUtils";
import { CardGridSkeleton, ErpHydrationGate } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";

const TITLES: Record<TodayAttendanceStatus, { title: string; subtitle: string }> = {
  present: { title: "حاضرون اليوم", subtitle: "كل من سجّل حضور اليوم مع تفاصيل الكرت والتايمر والمكان" },
  late: { title: "متأخرون وغير مكتمل", subtitle: "تأخير اليوم أو حضور بدون انصراف حتى الآن" },
  absent: { title: "غائبون اليوم", subtitle: "موظفون لم يسجّلوا حضور اليوم" },
  break: { title: "في راحة الآن", subtitle: "راحة مدفوعة أثناء الشيفت — بدون خصم من المرتب" },
  rest: { title: "إجازة أسبوعية / رسمية", subtitle: "الجمعة أو العطلة الرسمية المدفوعة — لا حاجة للبصمة ولا تُحسب غياباً" },
};

export default function AttendanceTodayPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const status = (params.get("status") as TodayAttendanceStatus) || "present";
  const { isEmployeePortal, employeeId } = useAuth();
  useAttendanceServerRefresh(true);
  const employees = useCachedErpRows("erp_employees_v1", DEFAULT_EMPLOYEES);
  const attendanceRows = useCachedErpRows("erp_attendance_v2", []);
  useEffect(() => {
    relinkAttendanceToEmployees(employees);
  }, [employees]);
  const [search, setSearch] = useState("");
  const [attendanceTick, setAttendanceTick] = useState(0);

  const todayIso = localIsoDate();
  const monthRef = todayIso.slice(0, 7);
  const weekDate = parseISO(todayIso);
  const [y, m] = monthRef.split("-").map(Number);
  const monthDate = new Date(y, m - 1, 15);

  useEffect(() => {
    const refresh = () => {
      setAttendanceTick((n) => n + 1);
    };
    refresh();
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
  }, [todayIso]);

  const rows = useMemo(() => {
    const attendance = attendanceRows.length ? attendanceRows : loadAttendance();
    const shifts = loadShifts(DEFAULT_SHIFTS);
    const emp = employees.find((e) => e.id === employeeId);
    const visible =
      isEmployeePortal && employeeId
        ? attendance.filter((a) => a.employeeId === employeeId || attendanceBelongsToEmployee(a, emp, employeeId))
        : attendance;
    const ids = isEmployeePortal && employeeId ? [employeeId] : undefined;
    return buildAttendanceSummaries({
      employees,
      shifts,
      attendance: visible,
      weekDate,
      monthDate,
      monthRef,
      todayIso,
      employeeIds: ids,
    });
  }, [attendanceTick, employeeId, isEmployeePortal, monthDate, monthRef, todayIso, weekDate]);

  const counts = todayAttendanceCounts(rows);
  const filtered = (
    status === "late"
      ? counts.late
      : status === "absent"
        ? counts.absent
        : status === "break"
          ? counts.onBreak
          : status === "rest"
            ? counts.rest
            : counts.present
  ).filter((r) => {
    const q = search.trim();
    if (!q) return true;
    return `${r.name} ${r.department}`.includes(q);
  });
  const meta = TITLES[status] ?? TITLES.present;
  const { status: loadStatus, retry } = useErpLoadState({
    keys: ["erp_attendance_v2", "erp_employees_v1"],
    hasRows: rows.length > 0,
  });

  return (
    <ErpHydrationGate status={loadStatus} onRetry={retry} skeleton={<CardGridSkeleton count={4} />}>
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        subtitle={`${meta.subtitle} — ${todayIso}`}
        onPrint={() =>
          printTable({
            title: meta.title,
            columns: [
              { key: "name", label: "الاسم" },
              { key: "department", label: "القسم" },
              { key: "todayCheckIn", label: "الحضور" },
              { key: "todayCheckOut", label: "الانصراف" },
              { key: "todayLocation", label: "المكان" },
            ],
            data: filtered,
          })
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => navigate("/hr/attendance")}>
          <ArrowRight className="ms-1 h-4 w-4" />
          رجوع للحضور
        </Button>
        <Button variant={status === "present" ? "default" : "outline"} size="sm" asChild>
          <Link to="/hr/attendance/today?status=present">حاضرون ({counts.presentCount})</Link>
        </Button>
        <Button variant={status === "late" ? "default" : "outline"} size="sm" asChild>
          <Link to="/hr/attendance/today?status=late">متأخر / غير مكتمل ({counts.lateCount})</Link>
        </Button>
        <Button variant={status === "absent" ? "default" : "outline"} size="sm" asChild>
          <Link to="/hr/attendance/today?status=absent">غائبون ({counts.absentCount})</Link>
        </Button>
        <Button variant={status === "rest" ? "default" : "outline"} size="sm" asChild>
          <Link to="/hr/attendance/today?status=rest">راحة مدفوعة ({counts.restCount})</Link>
        </Button>
        <Button variant={status === "break" ? "default" : "outline"} size="sm" asChild>
          <Link to="/hr/attendance/today?status=break">في راحة ({counts.onBreakCount})</Link>
        </Button>
        <Input
          className="h-9 max-w-xs"
          placeholder="بحث بالاسم أو القسم"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border bg-white p-8 text-center text-sm text-muted-foreground">لا يوجد موظفون في هذه القائمة اليوم.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filtered.map((row) => (
            <EmployeeAttendanceCard
              key={row.employeeId}
              row={row}
              monthRef={monthRef}
            />
          ))}
        </div>
      )}
    </div>
    </ErpHydrationGate>
  );
}
