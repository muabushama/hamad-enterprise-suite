import { useEffect, useMemo, useState } from "react";
import { Link, useMatch, useNavigate } from "react-router-dom";
import { ArrowRight, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormCard } from "@/components/FormCard";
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
  nextTaskCodeForBranch,
  transferWarehousesValid,
  buildChecklist,
  initialApproval,
  isChecklistStage,
  legacyAssigneeFields,
  nextApprovalStage,
  stageActors,
  taskBehaviorOf,
  taskDisplayCode,
  validateTaskMembers,
  TASK_ROLE_LABELS,
  type HrTaskRow,
  type TaskMember,
  type TaskMemberRole,
  type TaskTransferLine,
} from "@/lib/hrTasksStorage";
import { activeTaskCategories, flattenTaskCategoriesForSelect, loadTaskCategories } from "@/lib/taskCategoriesStorage";
import { loadWorkLocations, DEFAULT_WORK_LOCATIONS } from "@/lib/workLocationsStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { activeActivityBranches } from "@/lib/activityBranchesStorage";
import { filterBranchesByScope, filterWarehousesByScope } from "@/lib/accessScope";
import { warehousesForActivityBranch, workLocationsForActivityBranch } from "@/lib/orgScope";
import { loadCustomers } from "@/lib/customersStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import {
  invoicePrepSnapshot,
  invoicesAvailableForPrep,
  loadSalesInvoiceRows,
  searchInvoicesForPrep,
  setInvoicePreparation,
} from "@/lib/salesInvoicesStorage";
import {
  applyTransferOperationToTask,
  availableTransferOperations,
  completeTransferOperation,
  stockOptionsForWarehouse,
  syncTaskTransferPermits,
  transferShortages,
} from "@/lib/taskTransfer";
import { notifyTaskAssigned } from "@/lib/taskWorkflow";
import { logOps } from "@/lib/opsAudit";

type DraftLine = { key: string; sku: string; qty: string };

function uniq(ids: string[]) {
  return [...new Set(ids.filter(Boolean))];
}

export default function TaskFormPage() {
  const navigate = useNavigate();
  const { isAdmin, hrStaffName, accessScope } = useAuth();
  const isNew = !!useMatch({ path: "/hr/tasks/new", end: true });
  const editMatch = useMatch({ path: "/hr/tasks/:taskId/edit", end: true });
  const taskId = editMatch?.params.taskId;

  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const locations = useMemo(() => loadWorkLocations(DEFAULT_WORK_LOCATIONS), []);
  const warehouses = useMemo(
    () => filterWarehousesByScope(loadWarehouses().filter((w) => w.isActive !== false), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const activityBranches = useMemo(
    () => filterBranchesByScope(activeActivityBranches(), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const allCategories = useMemo(() => loadTaskCategories(), []);
  const customers = useMemo(() => loadCustomers(), []);
  const suppliers = useMemo(() => loadSuppliers(), []);
  const allInvoices = useMemo(() => loadSalesInvoiceRows(), []);

  const [ready, setReady] = useState(isNew);
  const [prevRow, setPrevRow] = useState<HrTaskRow | undefined>();
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [priority, setPriority] = useState<HrTaskRow["priority"]>("medium");
  const [categoryId, setCategoryId] = useState("");
  const [legacyCategory, setLegacyCategory] = useState<HrTaskRow["taskCategory"]>();
  const [multiBranch, setMultiBranch] = useState(false);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [multiPlace, setMultiPlace] = useState(false);
  const [warehouseIds, setWarehouseIds] = useState<string[]>([]);
  const [locationIds, setLocationIds] = useState<string[]>([]);
  const [taskSite, setTaskSite] = useState("");
  const [isSecondment, setIsSecondment] = useState(false);
  const [secondmentFromIds, setSecondmentFromIds] = useState<string[]>([]);
  const [roles, setRoles] = useState<Record<string, TaskMemberRole>>({});
  const [empSearch, setEmpSearch] = useState("");
  const [deliveryLocationUrl, setDeliveryLocationUrl] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [relatedPartyKind, setRelatedPartyKind] = useState<HrTaskRow["relatedPartyKind"] | "">("");
  const [relatedPartyId, setRelatedPartyId] = useState("");
  const [transferFromWarehouseId, setTransferFromWarehouseId] = useState("");
  const [transferToWarehouseId, setTransferToWarehouseId] = useState("");
  const [transferLines, setTransferLines] = useState<DraftLine[]>([]);
  const [transferOrderCode, setTransferOrderCode] = useState("");
  const [handedByEmployeeId, setHandedByEmployeeId] = useState("");
  const [receivedByEmployeeId, setReceivedByEmployeeId] = useState("");
  const [invoiceId, setInvoiceId] = useState("");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [transferTick, setTransferTick] = useState(0);

  const categories = useMemo(() => {
    const active = activeTaskCategories(allCategories);
    const current = allCategories.find((c) => c.id === categoryId);
    return current && !active.includes(current) ? [...active, current] : active;
  }, [allCategories, categoryId]);
  const categoryOptions = useMemo(() => flattenTaskCategoriesForSelect(categories), [categories]);
  const category = allCategories.find((c) => c.id === categoryId);
  const behavior = category?.behavior ?? taskBehaviorOf({ taskCategory: legacyCategory });
  const transferOps = useMemo(
    () => availableTransferOperations(isNew ? undefined : taskId || undefined),
    [isNew, taskId, behavior, transferTick],
  );
  const selectedTransferOp = transferOps.find((op) => op.code === transferOrderCode);

  useEffect(() => {
    const bump = () => setTransferTick((n) => n + 1);
    window.addEventListener("erp-cloud-data-updated", bump);
    window.addEventListener("focus", bump);
    return () => {
      window.removeEventListener("erp-cloud-data-updated", bump);
      window.removeEventListener("focus", bump);
    };
  }, []);

  const placeWarehouses = useMemo(() => {
    if (!branchIds.length) return warehouses;
    const ids = new Set(
      branchIds.flatMap((id) => warehousesForActivityBranch(id, activityBranches, warehouses).map((w) => w.id)),
    );
    return warehouses.filter((w) => ids.has(w.id));
  }, [branchIds, activityBranches, warehouses]);
  const placeLocations = useMemo(() => {
    if (!branchIds.length) return locations;
    const ids = new Set(branchIds.flatMap((id) => workLocationsForActivityBranch(id, locations).map((l) => l.id)));
    return locations.filter((l) => ids.has(l.id));
  }, [branchIds, locations]);

  const fromWarehouse = warehouses.find((w) => w.id === transferFromWarehouseId);
  const toWarehouse = warehouses.find((w) => w.id === transferToWarehouseId);
  const stockOptions = useMemo(
    () => stockOptionsForWarehouse(fromWarehouse?.name || ""),
    [fromWarehouse?.name],
  );

  const invoiceOptions = useMemo(
    () => searchInvoicesForPrep(invoicesAvailableForPrep(allInvoices, taskId), invoiceSearch).slice(0, 50),
    [allInvoices, taskId, invoiceSearch],
  );
  const selectedInvoice = allInvoices.find((r) => r.id === invoiceId);

  useEffect(() => {
    if (isNew) {
      setReady(true);
      return;
    }
    if (!taskId) return;
    const row = loadHrTasks(DEFAULT_HR_TASKS).find((r) => r.id === taskId);
    if (!row) {
      toast.error("المهمة غير موجودة");
      navigate("/hr/tasks", { replace: true });
      return;
    }
    setPrevRow(row);
    setTitle(row.title);
    setDetails(row.details);
    setPriority(row.priority);
    setCategoryId(row.categoryId ?? "");
    setLegacyCategory(row.taskCategory);
    const bIds = row.branchIds?.length ? row.branchIds : row.branchId ? [row.branchId] : [];
    setBranchIds(bIds);
    setMultiBranch(bIds.length > 1);
    const wIds = row.warehouseIds?.length ? row.warehouseIds : row.warehouseId ? [row.warehouseId] : [];
    const lIds = row.locationIds?.length ? row.locationIds : row.locationId ? [row.locationId] : [];
    setWarehouseIds(wIds);
    setLocationIds(lIds);
    setMultiPlace(wIds.length > 1 || lIds.length > 1);
    setTaskSite(row.locationName && !row.locationId ? row.locationName : "");
    setIsSecondment(!!row.isSecondment || row.taskCategory === "secondment");
    setSecondmentFromIds(row.secondmentFromIds ?? []);
    const nextRoles: Record<string, TaskMemberRole> = {};
    if (row.members?.length) {
      for (const m of row.members) nextRoles[m.employeeId] = m.role;
    } else {
      const ids = row.assigneeIds?.length ? row.assigneeIds : row.assigneeId ? [row.assigneeId] : [];
      ids.forEach((id, i) => {
        nextRoles[id] = i === 0 ? "responsible" : "worker";
      });
    }
    setRoles(nextRoles);
    setDeliveryLocationUrl(row.deliveryLocationUrl ?? "");
    setStartAt(row.startAt ? row.startAt.slice(0, 16) : "");
    setEndAt(row.endAt ? row.endAt.slice(0, 16) : "");
    setEstimatedHours(row.estimatedHours != null ? String(row.estimatedHours) : "");
    setRelatedPartyKind(row.relatedPartyKind ?? "");
    setRelatedPartyId(row.relatedPartyId ?? "");
    setTransferFromWarehouseId(row.transferFromWarehouseId ?? "");
    setTransferToWarehouseId(row.transferToWarehouseId ?? "");
    setTransferOrderCode(row.transferOrderId ?? "");
    setTransferLines(
      (row.transferLines || []).map((l, i) => ({ key: `l-${i}`, sku: l.sku, qty: String(l.qty) })),
    );
    setInvoiceId(row.invoiceId ?? "");
    setReady(true);
  }, [isNew, taskId, navigate]);

  const setRole = (id: string, role: TaskMemberRole | null) => {
    setRoles((prev) => {
      const next = { ...prev };
      if (role) next[id] = role;
      else delete next[id];
      return next;
    });
  };

  const toggleIn = (setter: (fn: (prev: string[]) => string[]) => void, id: string, on: boolean) =>
    setter((prev) => (on ? uniq([...prev, id]) : prev.filter((x) => x !== id)));

  const pickOne = (setter: (ids: string[]) => void, id: string) => setter(id === "none" ? [] : [id]);

  const save = () => {
    if (!title.trim()) {
      toast.error("عنوان المهمة مطلوب");
      return;
    }
    const members: TaskMember[] = Object.entries(roles)
      .filter(([, role]) => isSecondment || role !== "secondment")
      .map(([employeeId, role]) => ({
        employeeId,
        role,
        name: employees.find((e) => e.id === employeeId)?.name ?? employeeId,
      }));
    const memberError = validateTaskMembers(members);
    if (memberError) {
      toast.error(memberError);
      return;
    }
    let lines: TaskTransferLine[] = transferLines
      .map((l) => {
        const opt = stockOptions.find((o) => o.sku === l.sku);
        return { sku: l.sku, productName: opt?.productName ?? l.sku, qty: Number(l.qty) || 0 };
      })
      .filter((l) => l.sku && l.qty > 0);
    let linkedFrom = transferFromWarehouseId;
    let linkedTo = transferToWarehouseId;
    let linkedPermits: string[] | undefined;
    let linkedOrder = transferOrderCode;
    if (behavior === "warehouse_transfer") {
      if (!transferOrderCode) {
        toast.error("اختر عملية النقل من أذون الصرف/الاستلام — أنشئ الإذن هناك أولاً");
        return;
      }
      const applied = applyTransferOperationToTask({} as HrTaskRow, transferOrderCode);
      if (!applied.ok) {
        toast.error(applied.error);
        return;
      }
      linkedFrom = applied.task.transferFromWarehouseId || "";
      linkedTo = applied.task.transferToWarehouseId || "";
      linkedOrder = applied.task.transferOrderId || transferOrderCode;
      if (!transferWarehousesValid(linkedFrom, linkedTo)) {
        toast.error("حدد مخزن مصدر ومخزن هدف مختلفين للنقل");
        return;
      }
      if (!lines.length) {
        toast.error("أضف صنفاً واحداً على الأقل بكمية صحيحة");
        return;
      }
      const fromName = warehouses.find((w) => w.id === linkedFrom)?.name || "";
      const short = transferShortages(fromName, lines);
      if (short.length) {
        toast.error(`الكمية غير كافية — ${short.join("، ")}`);
        return;
      }
      const hand = employees.find((e) => e.id === handedByEmployeeId);
      const recv = employees.find((e) => e.id === receivedByEmployeeId);
      linkedPermits = completeTransferOperation(linkedOrder, {
        lines,
        by: hrStaffName || "admin",
        handedByEmployeeId: handedByEmployeeId || undefined,
        handedByEmployeeName: hand?.name,
        receivedByEmployeeId: receivedByEmployeeId || undefined,
        receivedByEmployeeName: recv?.name,
      });
    }
    if (behavior === "invoice_prep" && !selectedInvoice) {
      toast.error("اختر فاتورة البيع المطلوب تجهيزها");
      return;
    }
    if (behavior === "delivery" && !deliveryLocationUrl.trim()) {
      toast.error("مهمة التوصيل تحتاج لينك لوكيشن التوصيل");
      return;
    }

    const rows = loadHrTasks(DEFAULT_HR_TASKS);
    const primaryBranch = activityBranches.find((b) => b.id === branchIds[0]);
    const id = isNew
      ? primaryBranch?.code
        ? nextTaskCodeForBranch(rows, primaryBranch.code)
        : nextTaskId(rows)
      : taskId!;
    const by = prevRow?.assignedBy ?? (isAdmin ? "المدير / الادمن" : hrStaffName || "مسؤول HR");
    const branchRows = branchIds.map((bid) => activityBranches.find((b) => b.id === bid)).filter(Boolean);
    const whRows = warehouseIds.map((wid) => warehouses.find((w) => w.id === wid)).filter(Boolean);
    const locRows = locationIds.map((lid) => locations.find((l) => l.id === lid)).filter(Boolean);
    const taskCategory: HrTaskRow["taskCategory"] = category ? category.behavior : legacyCategory;

    const base: HrTaskRow = {
      ...(prevRow || ({} as HrTaskRow)),
      id,
      code: prevRow ? prevRow.code ?? prevRow.id : id,
      title: title.trim(),
      details: details.trim(),
      ...legacyAssigneeFields(members),
      members,
      assignedBy: by,
      dueDate: (endAt || startAt || new Date().toISOString()).slice(0, 10),
      priority,
      status: prevRow?.status ?? "pending",
      createdAt: prevRow?.createdAt ?? new Date().toISOString().split("T")[0],
      categoryId: category?.id,
      categoryName: category?.name ?? prevRow?.categoryName,
      taskType: category?.name ?? prevRow?.taskType,
      taskCategory,
      branchIds: branchRows.map((b) => b!.id),
      branchNames: branchRows.map((b) => `${b!.code} — ${b!.name}`),
      branchId: branchRows[0]?.id,
      branchName: branchRows[0] ? `${branchRows[0].code} — ${branchRows[0].name}` : undefined,
      warehouseIds: whRows.map((w) => w!.id),
      warehouseNames: whRows.map((w) => w!.name),
      warehouseId: whRows[0]?.id,
      warehouseName: whRows[0]?.name,
      locationIds: locRows.map((l) => l!.id),
      locationNames: locRows.map((l) => l!.name),
      locationId: locRows[0]?.id,
      locationName: taskSite.trim() || locRows[0]?.name || whRows[0]?.name,
      isSecondment,
      secondmentFromIds: isSecondment && secondmentFromIds.length ? secondmentFromIds : undefined,
      secondmentFromNames: isSecondment
        ? secondmentFromIds.map((sid) => locations.find((l) => l.id === sid)?.name ?? sid)
        : undefined,
      deliveryLocationUrl: deliveryLocationUrl.trim() || undefined,
      startAt: startAt ? new Date(startAt).toISOString() : undefined,
      endAt: endAt ? new Date(endAt).toISOString() : undefined,
      estimatedHours: estimatedHours ? Number(estimatedHours) : undefined,
      relatedPartyKind: behavior === "general" ? relatedPartyKind || undefined : undefined,
      relatedPartyId: behavior === "general" ? relatedPartyId || undefined : undefined,
      relatedPartyName:
        behavior === "general" && relatedPartyId
          ? relatedPartyKind === "supplier"
            ? suppliers.find((s) => s.id === relatedPartyId)?.name
            : customers.find((c) => c.id === relatedPartyId)?.name
          : undefined,
      transferFromWarehouseId: behavior === "warehouse_transfer" ? linkedFrom : undefined,
      transferToWarehouseId: behavior === "warehouse_transfer" ? linkedTo : undefined,
      transferLines: behavior === "warehouse_transfer" ? lines : undefined,
      transferOrderId: behavior === "warehouse_transfer" ? linkedOrder : undefined,
      invoiceId: behavior === "invoice_prep" ? selectedInvoice?.id : undefined,
      invoicePrepSnapshot:
        behavior === "invoice_prep" && selectedInvoice ? invoicePrepSnapshot(selectedInvoice) : undefined,
    };

    if (behavior === "warehouse_transfer") {
      base.transferPermitIds = linkedPermits;
      base.transferPermitId = linkedPermits?.[0];
      if (!base.transferPermitIds?.length) delete base.transferPermitIds;
    } else if (prevRow?.transferPermitIds?.length) {
      base.transferPermitIds = syncTaskTransferPermits({ ...base, transferLines: [] }, by);
      if (!base.transferPermitIds.length) delete base.transferPermitIds;
    }

    if (prevRow?.invoiceId && prevRow.invoiceId !== base.invoiceId) {
      setInvoicePreparation(prevRow.invoiceId, undefined);
    }
    if (base.invoiceId) setInvoicePreparation(base.invoiceId, "preparing", base.id);

    let approval = base.approval ?? initialApproval(base);
    const approvalStage = approval.stage;
    if (approvalStage !== "admin" && approvalStage !== "approved" && stageActors(base, approvalStage).length === 0) {
      approval = { ...approval, stage: nextApprovalStage(base, approvalStage), confirmedBy: [] };
    }
    base.approval = approval;
    if (!prevRow?.checklist || isChecklistStage(base)) {
      base.checklist = buildChecklist({
        ...base,
        transferFromName: warehouses.find((w) => w.id === (behavior === "warehouse_transfer" ? linkedFrom : transferFromWarehouseId))?.name,
        transferToName: warehouses.find((w) => w.id === (behavior === "warehouse_transfer" ? linkedTo : transferToWarehouseId))?.name,
        checklist: prevRow?.checklist,
      });
    }

    if (isNew) {
      saveHrTasks([base, ...rows]);
      notifyTaskAssigned(base);
      logOps({
        module: "المهام",
        action: "إضافة",
        recordId: base.id,
        by,
        summary: `إسناد مهمة ${taskDisplayCode(base)} ${base.title}`,
      });
      toast.success(`تم إسناد المهمة ${taskDisplayCode(base)} — ظاهرة فوراً عند الموظفين`);
    } else {
      saveHrTasks(rows.map((r) => (r.id === taskId ? base : r)));
      logOps({
        module: "المهام",
        action: "تعديل",
        recordId: taskId || "",
        by: hrStaffName || "admin",
        summary: `تعديل مهمة ${taskDisplayCode(base)} ${base.title}`,
      });
      toast.success("تم حفظ المهمة");
    }
    void import("@/lib/cloudSync").then((m) => m.flushCloudSyncNow()).catch(() => {});
    navigate("/hr/tasks");
  };

  if (!ready) {
    return <div className="py-16 text-center text-muted-foreground text-sm">جاري التحميل…</div>;
  }

  const primaryBranch = activityBranches.find((b) => b.id === branchIds[0]);
  const codePreview = !isNew
    ? taskDisplayCode(prevRow || ({ id: taskId || "" } as HrTaskRow))
    : primaryBranch?.code
      ? `${primaryBranch.code}.N (يُولَّد عند الحفظ)`
      : "(يُولَّد عند الحفظ)";
  const roleOptions: TaskMemberRole[] = isSecondment
    ? ["responsible", "assistant", "worker", "secondment"]
    : ["responsible", "assistant", "worker"];
  const selectedCount = Object.keys(roles).length;

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <Button variant="outline" size="sm" asChild>
        <Link to="/hr/tasks">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع للمهام
        </Link>
      </Button>
      <h1 className="text-2xl font-bold">{isNew ? "إسناد مهمة" : "تعديل مهمة"}</h1>

      <FormCard title="البيانات">
        <div>
          <Label>كود المهمة</Label>
          <Input dir="ltr" className="font-mono" readOnly value={codePreview} />
        </div>

        <div>
          <Label>تصنيف المهمة</Label>
          <Select value={categoryId || "none"} onValueChange={(v) => setCategoryId(v === "none" ? "" : v)}>
            <SelectTrigger>
              <SelectValue placeholder="—" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">—</SelectItem>
              {categoryOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Link className="text-xs text-primary underline mt-1 inline-block" to="/hr/task-categories">
            إدارة التصنيفات
          </Link>
        </div>

        {behavior === "warehouse_transfer" && (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>عملية النقل (كود إذن الصرف/الاستلام)</Label>
              <Button type="button" variant="outline" size="sm" asChild>
                <Link to="/warehouse/transfer">إنشاء إذن من صرف/استلام</Link>
              </Button>
            </div>
            <Select
              value={transferOrderCode || "none"}
              onValueChange={(v) => {
                const code = v === "none" ? "" : v;
                setTransferOrderCode(code);
                if (!code) {
                  setTransferFromWarehouseId("");
                  setTransferToWarehouseId("");
                  setTransferLines([]);
                  setHandedByEmployeeId("");
                  setReceivedByEmployeeId("");
                  return;
                }
                const applied = applyTransferOperationToTask({} as HrTaskRow, code);
                if (!applied.ok) {
                  toast.error(applied.error);
                  return;
                }
                setTransferFromWarehouseId(applied.task.transferFromWarehouseId || "");
                setTransferToWarehouseId(applied.task.transferToWarehouseId || "");
                const existing = (applied.task.transferLines || []).filter((l) => l.qty > 0);
                setTransferLines(
                  existing.length
                    ? existing.map((l, i) => ({ key: `op-${i}`, sku: l.sku, qty: String(l.qty) }))
                    : [{ key: `l-${Date.now()}`, sku: "", qty: "" }],
                );
                const first = applied.operation.lines[0];
                setHandedByEmployeeId(first?.handedByEmployeeId || "");
                setReceivedByEmployeeId(first?.receivedByEmployeeId || "");
                if (!title.trim()) setTitle(`نقل مخازن ${applied.task.transferOrderId}`);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="اختر كود عملية النقل" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {transferOps.map((op) => (
                  <SelectItem key={op.code} value={op.code}>
                    {op.code} — {op.fromWarehouse} ← {op.toWarehouse} — {op.summary}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {transferOps.length === 0 && (
              <p className="text-xs text-destructive">
                مفيش أذون مسودة متاحة. اعمل الإذن أولاً من صفحة إذن نقل (صرف/استلام) والكود هيتولد تلقائي.
              </p>
            )}
            {selectedTransferOp && (
              <div className="space-y-3">
                <p className="text-sm">
                  من {selectedTransferOp.fromWarehouse} إلى {selectedTransferOp.toWarehouse} —{" "}
                  <span className="font-mono" dir="ltr">
                    {selectedTransferOp.code}
                  </span>
                </p>
                <Label>الأصناف والكميات</Label>
                {transferLines.map((line) => {
                  const opt = stockOptions.find((o) => o.sku === line.sku);
                  return (
                    <div key={line.key} className="flex gap-2 items-center">
                      <Select
                        value={line.sku || "none"}
                        onValueChange={(v) =>
                          setTransferLines((prev) =>
                            prev.map((l) => (l.key === line.key ? { ...l, sku: v === "none" ? "" : v } : l)),
                          )
                        }
                      >
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="اختر الصنف" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">—</SelectItem>
                          {stockOptions.map((o) => (
                            <SelectItem key={o.sku} value={o.sku}>
                              {o.productName} — متاح {o.qty} {o.unit}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="number"
                        min={0}
                        className="w-24"
                        value={line.qty}
                        placeholder={opt ? `≤ ${opt.qty}` : "الكمية"}
                        onChange={(e) =>
                          setTransferLines((prev) =>
                            prev.map((l) => (l.key === line.key ? { ...l, qty: e.target.value } : l)),
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setTransferLines((prev) => prev.filter((l) => l.key !== line.key))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!fromWarehouse}
                  onClick={() => setTransferLines((prev) => [...prev, { key: `l-${Date.now()}`, sku: "", qty: "" }])}
                >
                  <Plus className="h-4 w-4 ml-1" />
                  إضافة صنف
                </Button>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>سلّم الموظف</Label>
                    <Select
                      value={handedByEmployeeId || "none"}
                      onValueChange={(v) => setHandedByEmployeeId(v === "none" ? "" : v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        {employees.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>استلم الموظف</Label>
                    <Select
                      value={receivedByEmployeeId || "none"}
                      onValueChange={(v) => setReceivedByEmployeeId(v === "none" ? "" : v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">—</SelectItem>
                        {employees.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {behavior === "invoice_prep" && (
          <div className="space-y-2 rounded-lg border p-3">
            <Label>فاتورة البيع المطلوب تجهيزها</Label>
            <Input
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="بحث برقم الفاتورة أو اسم العميل"
            />
            <ScrollArea className="h-48 rounded-md border p-2">
              <div className="space-y-1">
                {invoiceOptions.length === 0 && (
                  <p className="text-xs text-muted-foreground p-2">لا توجد فواتير مؤكدة متاحة للتجهيز</p>
                )}
                {invoiceOptions.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setInvoiceId(inv.id)}
                    className={`w-full text-right rounded-md px-2 py-1.5 text-sm hover:bg-muted ${
                      inv.id === invoiceId ? "bg-primary/10 font-semibold" : ""
                    }`}
                  >
                    <span className="font-mono" dir="ltr">
                      {inv.id}
                    </span>{" "}
                    — {inv.customer} — {inv.date} — {inv.invoiceItems?.length ?? 0} بند
                  </button>
                ))}
              </div>
            </ScrollArea>
            {selectedInvoice && (
              <p className="text-xs text-muted-foreground">
                المختارة: {selectedInvoice.id} — العامل هيشوف رقم الفاتورة والأصناف والكميات فقط بدون أسعار.
              </p>
            )}
          </div>
        )}

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label>أكثر من فرع</Label>
            <Switch
              checked={multiBranch}
              onCheckedChange={(on) => {
                setMultiBranch(on);
                if (!on) setBranchIds((prev) => prev.slice(0, 1));
              }}
            />
          </div>
          {multiBranch ? (
            <ScrollArea className="h-32 rounded-md border p-3">
              <div className="space-y-2">
                {activityBranches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={branchIds.includes(b.id)}
                      onCheckedChange={(c) => toggleIn(setBranchIds, b.id, c === true)}
                    />
                    <span>
                      {b.code} — {b.name}
                    </span>
                  </label>
                ))}
              </div>
            </ScrollArea>
          ) : (
            <Select value={branchIds[0] || "none"} onValueChange={(v) => pickOne(setBranchIds, v)}>
              <SelectTrigger>
                <SelectValue placeholder="اختر الفرع" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— غير محدد —</SelectItem>
                {activityBranches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {multiBranch && branchIds.length > 0 && (
            <p className="text-xs text-muted-foreground">الكود يتاخد من أول فرع: {primaryBranch?.code}</p>
          )}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label>أكثر من مكان</Label>
            <Switch
              checked={multiPlace}
              onCheckedChange={(on) => {
                setMultiPlace(on);
                if (!on) {
                  setWarehouseIds((prev) => prev.slice(0, 1));
                  setLocationIds((prev) => prev.slice(0, 1));
                }
              }}
            />
          </div>
          {multiPlace ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">المخازن</Label>
                <ScrollArea className="h-32 rounded-md border p-3">
                  <div className="space-y-2">
                    {placeWarehouses.map((w) => (
                      <label key={w.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={warehouseIds.includes(w.id)}
                          onCheckedChange={(c) => toggleIn(setWarehouseIds, w.id, c === true)}
                        />
                        <span>{w.name}</span>
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              </div>
              <div>
                <Label className="text-xs">أماكن العمل</Label>
                <ScrollArea className="h-32 rounded-md border p-3">
                  <div className="space-y-2">
                    {placeLocations.map((l) => (
                      <label key={l.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={locationIds.includes(l.id)}
                          onCheckedChange={(c) => toggleIn(setLocationIds, l.id, c === true)}
                        />
                        <span>{l.name}</span>
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">المخزن</Label>
                <Select value={warehouseIds[0] || "none"} onValueChange={(v) => pickOne(setWarehouseIds, v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— غير محدد —</SelectItem>
                    {placeWarehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">مكان العمل</Label>
                <Select value={locationIds[0] || "none"} onValueChange={(v) => pickOne(setLocationIds, v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— غير محدد —</SelectItem>
                    {placeLocations.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </div>

        <div>
          <Label>موقع المهمة</Label>
          <Input value={taskSite} onChange={(e) => setTaskSite(e.target.value)} placeholder="مثال: مخزن أكتوبر — الرف 12" />
        </div>

        <div className="flex items-center justify-between rounded-lg border p-3">
          <div>
            <Label>انتداب من مكان آخر</Label>
            <p className="text-xs text-muted-foreground">يسمح باختيار أماكن الانتداب وموظفين منتدبين</p>
          </div>
          <Switch checked={isSecondment} onCheckedChange={setIsSecondment} />
        </div>
        {isSecondment && (
          <div>
            <Label>أماكن الانتداب (من)</Label>
            <ScrollArea className="h-32 rounded-md border p-3 mt-1">
              <div className="space-y-2">
                {locations.map((l) => (
                  <label key={l.id} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox
                      checked={secondmentFromIds.includes(l.id)}
                      onCheckedChange={(c) => toggleIn(setSecondmentFromIds, l.id, c === true)}
                    />
                    <span>{l.name}</span>
                  </label>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        <div>
          <Label>موظفو المهمة ودور كل واحد ({selectedCount})</Label>
          <p className="text-xs text-muted-foreground">مسؤول واحد إجباري، ومساعدين وعمال بأي عدد</p>
          <Input
            className="mt-1 mb-2"
            value={empSearch}
            onChange={(e) => setEmpSearch(e.target.value)}
            placeholder="بحث بالاسم أو الكود"
          />
          <ScrollArea className="h-56 rounded-md border p-3">
            <div className="space-y-2">
              {employees
                .filter((e) => {
                  const q = empSearch.trim();
                  if (!q) return true;
                  return e.name.includes(q) || e.id.toLowerCase().includes(q.toLowerCase());
                })
                .map((e) => {
                  const role = roles[e.id];
                  return (
                    <div key={e.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={!!role}
                        onCheckedChange={(c) => {
                          if (c !== true) return setRole(e.id, null);
                          const hasResponsible = Object.values(roles).includes("responsible");
                          setRole(e.id, hasResponsible ? "worker" : "responsible");
                        }}
                      />
                      <span className="flex-1 min-w-0 truncate">
                        {e.id} — {e.name}
                        {e.department ? ` — ${e.department}` : ""}
                      </span>
                      {role && (
                        <Select value={role} onValueChange={(v) => setRole(e.id, v as TaskMemberRole)}>
                          <SelectTrigger className="h-8 w-28">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {roleOptions.map((r) => (
                              <SelectItem key={r} value={r}>
                                {TASK_ROLE_LABELS[r]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  );
                })}
            </div>
          </ScrollArea>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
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
          <div>
            <Label>عنوان المهمة</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        </div>
        <div>
          <Label>تفاصيل المهمة (كل سطر يبقى بند تأكيد عند الموظف)</Label>
          <Textarea rows={4} value={details} onChange={(e) => setDetails(e.target.value)} />
        </div>

        <div>
          <Label>{behavior === "delivery" ? "لينك لوكيشن التوصيل (إجباري)" : "لينك لوكيشن التوصيل"}</Label>
          <div className="flex gap-2">
            <Input
              dir="ltr"
              value={deliveryLocationUrl}
              onChange={(e) => setDeliveryLocationUrl(e.target.value)}
              placeholder="https://maps.google.com/..."
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={!/^https?:\/\//i.test(deliveryLocationUrl.trim())}
              onClick={() => window.open(deliveryLocationUrl.trim(), "_blank", "noopener")}
            >
              <ExternalLink className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label>تاريخ البداية</Label>
            <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
          </div>
          <div>
            <Label>تاريخ النهاية</Label>
            <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
          </div>
          <div>
            <Label>الوقت المتوقع (ساعات)</Label>
            <Input
              type="number"
              min={0}
              step={0.25}
              value={estimatedHours}
              onChange={(e) => setEstimatedHours(e.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          وقت الأداء الفعلي يتحسب تلقائياً من أول بند يتعلّم لحد ما العمال يأكدوا. المهمة تظهر فور الحفظ.
        </p>

        {behavior === "general" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>الجهة المرتبطة (اختياري)</Label>
              <Select
                value={relatedPartyKind || "none"}
                onValueChange={(v) => {
                  setRelatedPartyKind(v === "none" ? "" : (v as HrTaskRow["relatedPartyKind"]));
                  setRelatedPartyId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  <SelectItem value="customer">عميل</SelectItem>
                  <SelectItem value="supplier">مورد / شركة شحن</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {relatedPartyKind && (
              <div>
                <Label>الجهة</Label>
                <Select value={relatedPartyId || "none"} onValueChange={(v) => setRelatedPartyId(v === "none" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الجهة" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {(relatedPartyKind === "supplier" ? suppliers : customers).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}

        {(prevRow?.activityNotes?.length ?? 0) > 0 && (
          <div className="rounded-md border p-3 space-y-2">
            <Label>ملاحظات الموظفين</Label>
            {(prevRow?.activityNotes || []).map((n) => (
              <div key={n.id} className="text-xs border-b pb-2">
                <div className="text-muted-foreground">
                  {n.authorName} — {n.at}
                </div>
                <div>{n.body}</div>
              </div>
            ))}
          </div>
        )}
      </FormCard>
      <div className="flex gap-2">
        <Button onClick={save}>{isNew ? "حفظ وإسناد" : "حفظ"}</Button>
        <Button variant="outline" asChild>
          <Link to="/hr/tasks">إلغاء</Link>
        </Button>
      </div>
    </div>
  );
}
