import { useEffect, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormCard } from "@/components/FormCard";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { DEFAULT_SHIFTS, loadShifts, nextShiftId, upsertShift } from "@/lib/shiftsStorage";

function formatShiftClock(value: string) {
  const [hRaw, mRaw] = (value || "").split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h)) return "";
  const suffix = h < 12 ? "صباحاً" : "مساءً";
  const hour12 = h % 12 || 12;
  return `${hour12}:${String(Number.isFinite(m) ? m : 0).padStart(2, "0")} ${suffix}`;
}

export default function ShiftFormPage() {
  const navigate = useNavigate();
  const isNew = !!useMatch({ path: "/hr/employees/shifts/new", end: true });
  const editMatch = useMatch({ path: "/hr/employees/shifts/:shiftId/edit", end: true });
  const shiftId = editMatch?.params.shiftId;

  const [name, setName] = useState("");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("17:00");
  const [split, setSplit] = useState(false);
  const [startTime2, setStartTime2] = useState("18:00");
  const [endTime2, setEndTime2] = useState("22:00");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const rows = loadShifts(DEFAULT_SHIFTS);
    if (isNew) {
      setName("");
      setStartTime("09:00");
      setEndTime("17:00");
      setSplit(false);
      setStartTime2("18:00");
      setEndTime2("22:00");
      setReady(true);
      return;
    }
    if (!shiftId) {
      setReady(false);
      return;
    }
    const row = rows.find((s) => s.id === shiftId);
    if (!row) {
      toast.error("الشيفت غير موجود");
      navigate("/hr/employees/shifts", { replace: true });
      return;
    }
    setName(row.name);
    setStartTime(row.startTime);
    setEndTime(row.endTime);
    setSplit(!!row.split);
    setStartTime2(row.startTime2 || "18:00");
    setEndTime2(row.endTime2 || "22:00");
    setReady(true);
  }, [isNew, shiftId, navigate]);

  const handleSave = () => {
    if (!name.trim()) {
      toast.error("أدخل اسم الشيفت");
      return;
    }
    const rows = loadShifts(DEFAULT_SHIFTS);
    const id = isNew ? nextShiftId(rows) : shiftId;
    if (!id) return;
    const ok = upsertShift({
      id,
      name: name.trim(),
      startTime,
      endTime,
      split,
      startTime2: split ? startTime2 : undefined,
      endTime2: split ? endTime2 : undefined,
    });
    if (!ok) {
      toast.error("تعذر حفظ الشيفت. حرّر مساحة التخزين وحاول مرة ثانية");
      return;
    }
    toast.success(isNew ? "تم إضافة الشيفت" : "تم حفظ الشيفت");
    navigate("/hr/employees/shifts");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-lg mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/employees/shifts">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للشيفتات
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{isNew ? "شيفت جديد" : "تعديل الشيفت"}</h1>
        <p className="text-sm text-muted-foreground mt-1">يُربط ببطاقة الموظف من نموذج الموظف.</p>
      </div>
      <FormCard title="بيانات الشيفت" defaultOpen>
          <div>
            <Label>الاسم</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: الشيفت الصباحي" />
          </div>
          <p className="text-xs text-muted-foreground">اختر الساعة من القائمة — تظهر بصيغة واضحة (صباحاً / مساءً) تحت الخانة.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{split ? "بداية الفترة الأولى" : "بداية الدوام"}</Label>
              <Input type="time" dir="ltr" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              <p className="text-[11px] text-muted-foreground mt-1">{formatShiftClock(startTime)}</p>
            </div>
            <div>
              <Label>{split ? "نهاية الفترة الأولى" : "نهاية الدوام"}</Label>
              <Input type="time" dir="ltr" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              <p className="text-[11px] text-muted-foreground mt-1">{formatShiftClock(endTime)}</p>
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label>شيفت مقسوم إلى فترتين</Label>
              <p className="text-xs text-muted-foreground">مثل دوام صباحي ثم مسائي بنفس اليوم</p>
            </div>
            <Switch checked={split} onCheckedChange={setSplit} />
          </div>
          {split && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>بداية الفترة الثانية</Label>
                <Input type="time" dir="ltr" value={startTime2} onChange={(e) => setStartTime2(e.target.value)} />
                <p className="text-[11px] text-muted-foreground mt-1">{formatShiftClock(startTime2)}</p>
              </div>
              <div>
                <Label>نهاية الفترة الثانية</Label>
                <Input type="time" dir="ltr" value={endTime2} onChange={(e) => setEndTime2(e.target.value)} />
                <p className="text-[11px] text-muted-foreground mt-1">{formatShiftClock(endTime2)}</p>
              </div>
            </div>
          )}
          <Button type="button" onClick={handleSave}>حفظ</Button>
      </FormCard>
    </div>
  );
}
