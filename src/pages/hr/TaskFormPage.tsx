import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import {
  loadHrTasks,
  saveHrTasks,
  DEFAULT_HR_TASKS,
  nextTaskId,
  type HrTaskRow,
} from "@/lib/hrTasksStorage";
import { loadWorkLocations, DEFAULT_WORK_LOCATIONS } from "@/lib/workLocationsStorage";
import { loadWarehouses } from "@/lib/warehouses";

const CATEGORIES: { value: NonNullable<HrTaskRow["taskCategory"]>; label: string }[] = [
  { value: "sales_rep", label: "مهام المناديب" },
  { value: "driver", label: "مهام السائقين" },
  { value: "admin", label: "مهام الإداريين" },
  { value: "operation", label: "تشغيل" },
  { value: "secondment", label: "انتداب" },
];

export default function TaskFormPage() {
  const navigate = useNavigate();
  const { isAdmin, hrStaffName } = useAuth();
  const isNew = !!useMatch({ path: "/hr/tasks/new", end: true });
  const editMatch = useMatch({ path: "/hr/tasks/:taskId/edit", end: true });
  const taskId = editMatch?.params.taskId;

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const locations = useMemo(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS), []);
  const warehouses = useMemo(() => loadWarehouses().filter((w) => w.isActive !== false), []);

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const w of warehouses) {
      const b = (w.location || "").trim() || "فرع غير محدد";
      set.add(b);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "ar"));
  }, [warehouses]);

  const [ready, setReady] = useState(isNew);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<HrTaskRow["priority"]>("medium");
  const [taskType, setTaskType] = useState("");
  const [taskCategory, setTaskCategory] = useState<HrTaskRow["taskCategory"] | "">("");
  const [isSecondment, setIsSecondment] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [locationId, setLocationId] = useState("");
  const [startLocationId, setStartLocationId] = useState("");
  const [secondmentFromIds, setSecondmentFromIds] = useState<string[]>([]);
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [empSearch, setEmpSearch] = useState("");
  const [locationManual, setLocationManual] = useState("");

  const warehousesInBranch = useMemo(() => {
    if (!branchName) return warehouses;
    return warehouses.filter((w) => ((w.location || "").trim() || "فرع غير محدد") === branchName);
  }, [warehouses, branchName]);

  useEffect(() => {
    if (isNew) {
      setDueDate(new Date().toISOString().split("T")[0]);
      setReady(true);
      return;
    }
    if (!taskId) return;
    const rows = loadHrTasks(DEFAULT_HR_TASKS);
    const row = rows.find((r) => r.id === taskId);
    if (!row) {
      toast.error("المهمة غير موجودة");
      navigate("/hr/tasks", { replace: true });
      return;
    }
    setTitle(row.title);
    setDetails(row.details);
    setDueDate(row.dueDate);
    setPriority(row.priority);
    setTaskType(row.taskType ?? "");
    setTaskCategory(row.taskCategory ?? "");
    setIsSecondment(!!row.isSecondment || row.taskCategory === "secondment");
    setBranchName(row.branchName ?? "");
    setWarehouseId(row.warehouseId ?? "");
    const ids = row.assigneeIds?.length ? row.assigneeIds : row.assigneeId ? [row.assigneeId] : [];
    setSelectedIds(ids);
    setLocationId(row.locationId ?? "");
    setStartLocationId(row.startLocationId ?? "");
    setSecondmentFromIds(
      row.secondmentFromIds?.length
        ? row.secondmentFromIds
        : ([row.startLocationId, row.locationId].filter(Boolean) as string[])
    );
    setStartAt(row.startAt ? row.startAt.slice(0, 16) : "");
    setEndAt(row.endAt ? row.endAt.slice(0, 16) : "");
    setEstimatedHours(row.estimatedHours != null ? String(row.estimatedHours) : "");
    setReady(true);
  }, [isNew, taskId, navigate]);

  const toggleEmp = (id: string, on: boolean) => {
    setSelectedIds((prev) => (on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  };

  const toggleSecondmentLoc = (id: string, on: boolean) => {
    setSecondmentFromIds((prev) =>
      on ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)
    );
  };

  const save = () => {
    if (!title.trim() || !dueDate) {
      toast.error("عنوان المهمة وتاريخ التسليم مطلوبان");
      return;
    }
    if (!selectedIds.length) {
      toast.error("اختر موظفاً واحداً على الأقل");
      return;
    }
    const rows = loadHrTasks(DEFAULT_HR_TASKS);
    const names = selectedIds.map((id) => employees.find((e) => e.id === id)?.name ?? id);
    const loc = locations.find((l) => l.id === locationId);
    const sloc = locations.find((l) => l.id === startLocationId);
    const wh = warehouses.find((w) => w.id === warehouseId);
    const primary = selectedIds[0]!;
    const primaryName = names[0]!;
    const cat = (isSecondment ? "secondment" : taskCategory || undefined) as
      | HrTaskRow["taskCategory"]
      | undefined;
    const catLabel = CATEGORIES.find((c) => c.value === cat)?.label;
    const titlePrefix = branchName ? `[${branchName}] ` : "";
    const finalTitle = title.trim().startsWith("[")
      ? title.trim()
      : `${titlePrefix}${title.trim()}`;
    const detailExtra = [
      wh ? `المخزن: ${wh.name}${wh.location ? ` — ${wh.location}` : ""}` : "",
      locationManual.trim() ? `موقع/إجراء يدوي: ${locationManual.trim()}` : "",
    ].filter(Boolean).join("\n");

    const prevRow = !isNew ? rows.find((r) => r.id === taskId) : undefined;
    const base: HrTaskRow = {
      id: isNew ? nextTaskId(rows) : taskId!,
      title: finalTitle,
      details: (details.trim() + detailExtra).trim(),
      assigneeId: primary,
      assigneeName: primaryName,
      assigneeIds: selectedIds,
      assigneeNames: names,
      assignedBy: prevRow?.assignedBy ?? (isAdmin ? "المدير / الادمن" : hrStaffName || "مسؤول HR"),
      dueDate,
      priority,
      status: prevRow?.status ?? "pending",
      createdAt: prevRow?.createdAt ?? new Date().toISOString().split("T")[0],
      taskType: taskType.trim() || catLabel || undefined,
      taskCategory: cat,
      isSecondment: isSecondment || cat === "secondment",
      secondmentFromIds:
        isSecondment || cat === "secondment"
          ? secondmentFromIds.length
            ? secondmentFromIds
            : undefined
          : undefined,
      secondmentFromNames:
        isSecondment || cat === "secondment"
          ? secondmentFromIds.map(
              (id) => locations.find((l) => l.id === id)?.name ?? id
            )
          : undefined,
      branchId: branchName || undefined,
      branchName: branchName || undefined,
      warehouseId: warehouseId || undefined,
      warehouseName: wh?.name,
      locationId: locationId || undefined,
      locationName: locationManual.trim() || loc?.name || wh?.name,
      startLocationId: startLocationId || secondmentFromIds[0] || undefined,
      startLocationName:
        sloc?.name ||
        locations.find((l) => l.id === secondmentFromIds[0])?.name ||
        undefined,
      startAt: startAt ? new Date(startAt).toISOString() : undefined,
      endAt: endAt ? new Date(endAt).toISOString() : undefined,
      estimatedHours: estimatedHours ? Number(estimatedHours) : undefined,
    };

    if (isNew) {
      saveHrTasks([base, ...rows]);
      toast.success("تم إسناد المهمة");
    } else {
      const prev = rows.find((r) => r.id === taskId);
      saveHrTasks(
        rows.map((r) =>
          r.id === taskId
            ? {
                ...r,
                ...base,
                receivedAt: prev?.receivedAt,
                startedAt: prev?.startedAt,
                completedAt: prev?.completedAt,
              }
            : r
        )
      );
      toast.success("تم حفظ المهمة");
    }
    navigate("/hr/tasks");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/tasks">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للمهام
        </Link>
      </Button>
      <h1 className="text-2xl font-bold">{isNew ? "إسناد مهمة" : "تعديل مهمة"}</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">البيانات</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>الفرع (يظهر في العنوان)</Label>
            <Select
              value={branchName || "none"}
              onValueChange={(v) => {
                setBranchName(v === "none" ? "" : v);
                setWarehouseId("");
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="اختر الفرع" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— غير محدد —</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>المخزن التابع للفرع</Label>
            <Select
              value={warehouseId || "none"}
              onValueChange={(v) => setWarehouseId(v === "none" ? "" : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="اختر المخزن" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— غير محدد —</SelectItem>
                {warehousesInBranch.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>عنوان المهمة</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label>تفاصيل المهمة (تربط بالمخزن/المكان)</Label>
            <Textarea rows={3} value={details} onChange={(e) => setDetails(e.target.value)} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>تصنيف المهمة</Label>
              <Select
                value={taskCategory || "none"}
                onValueChange={(v) => {
                  const cat = v === "none" ? "" : (v as HrTaskRow["taskCategory"]);
                  setTaskCategory(cat);
                  if (cat === "secondment") setIsSecondment(true);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>نوع المهمة (نص حر)</Label>
              <Input
                value={taskType}
                onChange={(e) => setTaskType(e.target.value)}
                placeholder="مثال: توصيل، جرد، تسجيل"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label>انتداب من مكان أو أكثر</Label>
              <p className="text-xs text-muted-foreground">يربط المهمة بأماكن حضور متعددة</p>
            </div>
            <Switch checked={isSecondment} onCheckedChange={setIsSecondment} />
          </div>

          {isSecondment && (
            <div>
              <Label>أماكن الانتداب (من)</Label>
              <ScrollArea className="h-36 rounded-md border p-3 mt-1">
                <div className="space-y-2">
                  {locations.map((l) => (
                    <label key={l.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={secondmentFromIds.includes(l.id)}
                        onCheckedChange={(c) => toggleSecondmentLoc(l.id, c === true)}
                      />
                      <span>{l.name}</span>
                    </label>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>تاريخ التسليم</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <Label>الأولوية</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as HrTaskRow["priority"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">عالية</SelectItem>
                  <SelectItem value="medium">متوسطة</SelectItem>
                  <SelectItem value="low">منخفضة</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label>موظفو المهمة — بحث بالاسم أو الكود</Label>
            <Input className="mt-1 mb-2" value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} placeholder="اكتب الاسم أو EMP-001" />
            <ScrollArea className="h-48 rounded-md border p-3">
              <div className="space-y-2">
                {employees
                  .filter((e) => {
                    const q = empSearch.trim();
                    if (!q) return true;
                    return e.name.includes(q) || e.id.toLowerCase().includes(q.toLowerCase());
                  })
                  .map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={selectedIds.includes(e.id)}
                      onCheckedChange={(c) => toggleEmp(e.id, c === true)}
                    />
                    <span>
                      {e.id} — {e.name}
                      {e.department ? ` — ${e.department}` : ""}
                    </span>
                  </label>
                ))}
              </div>
            </ScrollArea>
          </div>
          <div>
            <Label>تفاصيل وموقع المهمة يدوياً</Label>
            <Textarea
              rows={3}
              value={locationManual}
              onChange={(e) => setLocationManual(e.target.value)}
              placeholder="مثال: نقل أصناف من مخزن القطامية إلى مخزن أكتوبر — الرف 12"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>مكان المهمة</Label>
              <Select value={locationId || "none"} onValueChange={(v) => setLocationId(v === "none" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— غير محدد —</SelectItem>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>موقع البداية</Label>
              <Select
                value={startLocationId || "none"}
                onValueChange={(v) => setStartLocationId(v === "none" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— غير محدد —</SelectItem>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>وقت المهمة — البداية (تاريخ وساعة)</Label>
              <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            </div>
            <div>
              <Label>وقت المهمة — النهاية</Label>
              <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
            </div>
          </div>
          <div>
            <Label>عدد الساعات المتوقع</Label>
            <Input
              type="number"
              min={0}
              step={0.25}
              value={estimatedHours}
              onChange={(e) => setEstimatedHours(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>
      <div className="flex gap-2">
        <Button onClick={save}>{isNew ? "حفظ وإسناد" : "حفظ"}</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/tasks">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
