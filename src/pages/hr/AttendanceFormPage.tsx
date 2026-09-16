import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormCard } from "@/components/FormCard";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  loadAttendance,
  saveAttendance,
  DEFAULT_ATTENDANCE,
  type StoredAttendanceRow,
} from "@/lib/attendanceStorage";
import { loadEmployees, DEFAULT_EMPLOYEES, employeeWorkLocationIds } from "@/lib/employeesStorage";
import { loadShifts, DEFAULT_SHIFTS } from "@/lib/shiftsStorage";
import { loadWorkLocations, DEFAULT_WORK_LOCATIONS } from "@/lib/workLocationsStorage";

export default function AttendanceFormPage() {
  const navigate = useNavigate();
  const isNew = !!useMatch({ path: "/hr/attendance/record/new", end: true });
  const editMatch = useMatch({ path: "/hr/attendance/record/:recordId/edit", end: true });
  const recordId = editMatch?.params.recordId;

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const shifts = useMemo(() => loadShifts(DEFAULT_SHIFTS), []);
  const allLocs = useMemo(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS), []);

  const [ready, setReady] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [workLocationId, setWorkLocationId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [holidayDouble, setHolidayDouble] = useState(false);
  const [notes, setNotes] = useState("");
  const locs = useMemo(() => {
    const emp = employees.find((e) => e.id === employeeId);
    const assigned = employeeWorkLocationIds(emp);
    if (!assigned.length) return allLocs;
    const picked = allLocs.filter((l) => assigned.includes(l.id));
    return picked.length ? picked : allLocs;
  }, [allLocs, employeeId, employees]);

  useEffect(() => {
    if (isNew) {
      setEmployeeId(employees[0]?.id ?? "");
      setDate(new Date().toISOString().split("T")[0]);
      setNotes("");
      setReady(true);
      return;
    }
    if (!recordId) return;
    const list = loadAttendance(DEFAULT_ATTENDANCE);
    const row = list.find((a) => String(a.id) === recordId);
    if (!row) {
      toast.error("السجل غير موجود");
      navigate("/hr/attendance", { replace: true });
      return;
    }
    setEmployeeId(row.employeeId);
    setDate(row.date);
    setCheckIn(row.checkIn === "-" ? "" : row.checkIn);
    setCheckOut(row.checkOut === "-" ? "" : row.checkOut);
    setWorkLocationId(row.workLocationId ?? "");
    setShiftId(row.shiftId ?? "");
    setHolidayDouble(Boolean(row.holidayDouble));
    setNotes(row.notes ?? "");
    setReady(true);
  }, [isNew, recordId, navigate, employees]);

  const save = () => {
    if (!employeeId || !date) {
      toast.error("حدد الموظف والتاريخ");
      return;
    }
    const list = loadAttendance(DEFAULT_ATTENDANCE);
    const emp = employees.find((e) => e.id === employeeId);
    const name = emp?.name ?? employeeId;
    const department = emp?.department ?? "";
    const status =
      checkIn && checkOut ? "active" : checkIn ? "pending" : "inactive";
    const wl = locs.find((l) => l.id === workLocationId);
    const sh = shifts.find((s) => s.id === shiftId);

    if (isNew) {
      const nextId = list.length ? Math.max(...list.map((a) => a.id)) + 1 : 1;
      const row: StoredAttendanceRow = {
        id: nextId,
        employeeId,
        name,
        department,
        date,
        checkIn: checkIn || "-",
        checkOut: checkOut || "-",
        status,
        workLocationId: workLocationId || undefined,
        workLocationName: wl?.name,
        shiftId: shiftId || undefined,
        shiftName: sh?.name,
        holidayDouble: holidayDouble || undefined,
        notes: notes.trim() || undefined,
      };
      saveAttendance([row, ...list]);
      toast.success("تم تسجيل الحضور");
    } else {
      const idNum = Number(recordId);
      saveAttendance(
        list.map((a) =>
          a.id === idNum
            ? {
                ...a,
                employeeId,
                name,
                department,
                date,
                checkIn: checkIn || "-",
                checkOut: checkOut || "-",
                status,
                workLocationId: workLocationId || undefined,
                workLocationName: wl?.name,
                shiftId: shiftId || undefined,
                shiftName: sh?.name,
                holidayDouble: holidayDouble || undefined,
                notes: notes.trim() || undefined,
              }
            : a
        )
      );
      toast.success("تم حفظ التعديلات");
    }
    navigate("/hr/attendance");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/attendance">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للحضور
        </Link>
      </Button>
      <h1 className="text-2xl font-bold">{isNew ? "تسجيل حضور" : "تعديل حضور"}</h1>

      <FormCard title="البيانات">
          <div>
            <Label>الموظف</Label>
            <Select
              value={employeeId}
              onValueChange={(v) => {
                setEmployeeId(v);
                const emp = employees.find((e) => e.id === v);
                const assigned = employeeWorkLocationIds(emp);
                if (assigned.length && !assigned.includes(workLocationId)) {
                  setWorkLocationId(emp?.defaultAttendanceLocationId || assigned[0]);
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="اختر موظفاً" />
              </SelectTrigger>
              <SelectContent>
                {employees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>التاريخ</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>وقت الحضور</Label>
              <Input type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </div>
            <div>
              <Label>وقت الانصراف</Label>
              <Input type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>مكان تسجيل الحضور</Label>
            <Select value={workLocationId || "none"} onValueChange={(v) => setWorkLocationId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— غير محدد —</SelectItem>
                {locs.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>الشيفت</Label>
            <Select value={shiftId || "none"} onValueChange={(v) => setShiftId(v === "none" ? "" : v)}>
              <SelectTrigger>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— غير محدد —</SelectItem>
                {shifts.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="hd" checked={holidayDouble} onCheckedChange={(c) => setHolidayDouble(c === true)} />
            <Label htmlFor="hd" className="cursor-pointer font-normal">
              يوم عطلة / أجر مضاعف (يُحتسب وفق سياسة الرواتب)
            </Label>
          </div>
          <div>
            <Label>ملاحظة</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظة على سجل الحضور"
            />
          </div>
      </FormCard>
      <div className="flex gap-2">
        <Button onClick={save}>حفظ</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/attendance">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
