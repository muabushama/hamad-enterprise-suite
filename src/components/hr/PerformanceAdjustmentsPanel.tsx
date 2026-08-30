import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { DEFAULT_EMPLOYEES, loadEmployees } from "@/lib/employeesStorage";
import {
  addPerformanceAdjustment,
  deletePerformanceAdjustment,
  loadPerformanceAdjustments,
  monthKey,
  summarizeByEmployee,
  type PerformanceAdjustment,
} from "@/lib/performanceAdjustmentsStorage";
import { loadPayroll, savePayroll, recomputeNet } from "@/lib/payrollStorage";

type AdjType = PerformanceAdjustment["type"];

const TYPE_LABEL: Record<AdjType, string> = {
  incentive: "حافز",
  bonus: "مكافأة",
  grant: "منحة",
  penalty: "جزاء",
};

type Props = {
  canManage: boolean;
};

export function PerformanceAdjustmentsPanel({ canManage }: Props) {
  const month = monthKey();
  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [type, setType] = useState<AdjType>("incentive");
  const [mode, setMode] = useState<"daily" | "total">("daily");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");

  const summary = useMemo(() => {
    void tick;
    return summarizeByEmployee(month);
  }, [month, tick]);

  const recent = useMemo(() => {
    void tick;
    return loadPerformanceAdjustments()
      .filter((r) => r.month === month)
      .slice(0, 12);
  }, [month, tick]);

  const refresh = () => setTick((t) => t + 1);

  const handleSave = () => {
    const emp = employees.find((e) => e.id === employeeId);
    if (!emp) {
      toast.error("اختر موظفاً");
      return;
    }
    const value = Number(amount);
    if (!value || value <= 0) {
      toast.error("أدخل قيمة صحيحة");
      return;
    }
    addPerformanceAdjustment({
      employeeId: emp.id,
      employeeName: emp.name,
      type,
      mode,
      amount: value,
      date,
      month,
      note: note.trim(),
    });
    toast.success(`تم إضافة ${TYPE_LABEL[type]}`);
    setOpen(false);
    setAmount("");
    setNote("");
    refresh();
  };

  const handleDelete = (row: PerformanceAdjustment) => {
    deletePerformanceAdjustment(row.id);
    toast.success("تم الحذف");
    refresh();
  };

  const syncToPayroll = () => {
    const sum = summarizeByEmployee(month);
    const byId = new Map(sum.map((s) => [s.employeeId, s]));
    const next = loadPayroll().map((r) => {
      const s = byId.get(r.id);
      if (!s) return r;
      return recomputeNet({
        ...r,
        bonuses: String(s.bonuses),
        grants: String(s.grants),
        incentiveFixed: String(s.incentives),
        penalties: String(s.penalties),
        otherNotes: `مزامنة أداء ${month}`,
      });
    });
    savePayroll(next);
    toast.success("تمت مزامنة المكافآت والمنح والحوافز والجزاءات مع الرواتب");
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">المكافآت والمنح والحوافز</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              تقرير {month}: حافز / مكافأة / منحة / جزاء — يومي أو إجمالي.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={syncToPayroll}>
                مزامنة مع الرواتب
              </Button>
              <Button size="sm" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4 ml-1" />
                إضافة
              </Button>
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
            لا توجد تسجيلات لهذا الشهر.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {summary.map((row) => (
              <div key={row.employeeId} className="rounded-lg border p-3 space-y-1">
                <p className="font-semibold">{row.employeeName}</p>
                <p className="text-xs text-muted-foreground">
                  حوافز: {row.incentives.toLocaleString("ar-EG")} — مكافآت:{" "}
                  {row.bonuses.toLocaleString("ar-EG")} — منح:{" "}
                  {row.grants.toLocaleString("ar-EG")}
                </p>
                <p className="text-xs text-muted-foreground">
                  جزاءات: {row.penalties.toLocaleString("ar-EG")}
                </p>
                <p
                  className={`text-sm font-bold ${
                    row.net >= 0 ? "text-success" : "text-destructive"
                  }`}
                >
                  صافي: {row.net.toLocaleString("ar-EG")}
                </p>
              </div>
            ))}
          </div>
        )}

        {recent.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">آخر التسجيلات</p>
            {recent.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium">{r.employeeName}</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span>{TYPE_LABEL[r.type] || r.type}</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span>{r.mode === "daily" ? "يومي" : "إجمالي"}</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span>{r.amount.toLocaleString("ar-EG")} ج.م</span>
                  <span className="text-muted-foreground mx-2">•</span>
                  <span className="text-xs">{r.date}</span>
                </div>
                {canManage && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive"
                    onClick={() => handleDelete(r)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>إضافة مكافأة / منحة / حافز / جزاء</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>الموظف</Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger>
                  <SelectValue placeholder="اختر موظف" />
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>النوع</Label>
                <Select value={type} onValueChange={(v) => setType(v as AdjType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="incentive">حافز</SelectItem>
                    <SelectItem value="bonus">مكافأة</SelectItem>
                    <SelectItem value="grant">منحة</SelectItem>
                    <SelectItem value="penalty">جزاء</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>نمط التسجيل</Label>
                <Select value={mode} onValueChange={(v) => setMode(v as "daily" | "total")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">يومي</SelectItem>
                    <SelectItem value="total">إجمالي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>القيمة (ج.م)</Label>
              <Input
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label>التاريخ</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
            <Button onClick={handleSave}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
