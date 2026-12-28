import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { printTable } from "@/lib/printUtils";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import {
  loadHrTasks,
  saveHrTasks,
  DEFAULT_HR_TASKS,
  HR_TASKS_CHANGED_EVENT,
  type HrTaskRow,
  type TaskActor,
  taskAssigneeLabel,
  taskVisibleToEmployee,
  isTaskListedNow,
  isTaskArchived,
  taskDisplayCode,
  taskRoleOf,
  canActOnStage,
  canRecordArrival,
  canTickChecklist,
  checklistItemDone,
  checklistProgress,
  previousApprovalStage,
  toggleChecklistItem,
  workerArrival,
  isInvoiceVoucherReceiptTask,
  isProductReceiptItem,
  employeeEnteredReceiptQty,
  missingReceiptQtys,
  receiptItemDisplayName,
  isChecklistStage,
  TASK_ROLE_LABELS,
  TASK_STAGE_LABELS,
} from "@/lib/hrTasksStorage";
import {
  addEmployeeTaskNote,
  confirmTaskInRows,
  recordArrivalInRows,
  recordEmployeeReceiptQtyInRows,
  returnTaskInRows,
} from "@/lib/taskWorkflow";
import { loadWarehouses } from "@/lib/warehouses";
import { activeActivityBranches } from "@/lib/activityBranchesStorage";
import { filterBranchesByScope, filterWarehousesByScope } from "@/lib/accessScope";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ExternalLink, Eye, Pencil } from "lucide-react";
import { TaskAdminDetails } from "@/components/hr/TaskAdminDetails";

const priorityLabel: Record<HrTaskRow["priority"], string> = {
  high: "عالية",
  medium: "متوسطة",
  low: "منخفضة",
};

function formatMinutes(min?: number) {
  if (min == null) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} س ${m} د` : `${m} د`;
}

export default function TasksPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId, employeeName, hrStaffName, accessScope } = useAuth();
  const canAssign = isAdmin || isHrStaff;
  const [rows, setRows] = useState<HrTaskRow[]>(() => loadHrTasks(DEFAULT_HR_TASKS));
  const [filterBranch, setFilterBranch] = useState<string>("all");
  const [filterWarehouse, setFilterWarehouse] = useState<string>("all");
  const [listScope, setListScope] = useState<"open" | "archived">("open");

  const warehouses = useMemo(
    () => filterWarehousesByScope(loadWarehouses().filter((w) => w.isActive !== false), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const branches = useMemo(
    () => filterBranchesByScope(activeActivityBranches(), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const [search, setSearch] = useState(() => searchParams.get("task") || "");
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [returnDraft, setReturnDraft] = useState<Record<string, string>>({});
  const [arrivingId, setArrivingId] = useState<string | null>(null);

  const actor: TaskActor = {
    id: employeeId || "admin",
    name: employeeName || hrStaffName || (isAdmin ? "الأدمن" : "مسؤول HR"),
    isAdmin: canAssign && !isEmployeePortal,
  };

  useEffect(() => {
    const fromUrl = searchParams.get("task");
    if (fromUrl) setSearch(fromUrl);
  }, [searchParams]);

  const commitRows = (updater: (prev: HrTaskRow[]) => HrTaskRow[]) => {
    setRows((prev) => {
      const next = updater(prev);
      saveHrTasks(next);
      return next;
    });
  };

  /** عمليات ممكن تفشل (اعتماد/نقل): تتحسب برّه setState عشان الخطأ يظهر للمستخدم */
  const runOnRows = (op: (current: HrTaskRow[]) => HrTaskRow[], okMessage?: string) => {
    try {
      const next = op(loadHrTasks(DEFAULT_HR_TASKS));
      saveHrTasks(next);
      setRows(next);
      if (okMessage) toast.success(okMessage);
      void import("@/lib/cloudSync").then((m) => m.flushCloudSyncNow()).catch(() => {});
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  useEffect(() => {
    const reload = () => {
      const next = loadHrTasks(DEFAULT_HR_TASKS);
      setRows((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    reload();
    window.addEventListener(HR_TASKS_CHANGED_EVENT, reload);
    window.addEventListener("erp-cloud-data-updated", reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(HR_TASKS_CHANGED_EVENT, reload);
      window.removeEventListener("erp-cloud-data-updated", reload);
      window.removeEventListener("storage", reload);
    };
  }, []);

  const visibleRows = useMemo(() => {
    let list = rows.filter((r) => isTaskListedNow(r));
    if (isEmployeePortal) {
      list = employeeId ? list.filter((r) => taskVisibleToEmployee(r, employeeId)) : [];
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (r) =>
          r.id.toLowerCase().includes(q) ||
          (r.code || "").toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          (r.invoiceId || "").toLowerCase().includes(q) ||
          (r.details || "").toLowerCase().includes(q),
      );
    }
    if (filterBranch !== "all") {
      list = list.filter((r) => r.branchId === filterBranch || r.branchIds?.includes(filterBranch));
    }
    if (filterWarehouse !== "all") {
      list = list.filter((r) => r.warehouseId === filterWarehouse || r.warehouseIds?.includes(filterWarehouse));
    }
    list = list.filter((r) => (listScope === "archived" ? isTaskArchived(r) : !isTaskArchived(r)));
    return list;
  }, [rows, isEmployeePortal, employeeId, filterBranch, filterWarehouse, search, listScope]);

  const captureArrival = (taskId: string) => {
    if (!navigator.geolocation) {
      toast.error("المتصفح لا يدعم تحديد الموقع — فعّل GPS وإذن الموقع");
      return;
    }
    setArrivingId(taskId);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        runOnRows(
          (current) =>
            recordArrivalInRows(current, taskId, actor, {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
            }),
          "تم تسجيل الوصول إلى الموقع",
        );
        setArrivingId(null);
      },
      (err) => {
        setArrivingId(null);
        toast.error(
          err.code === 1
            ? "تم رفض إذن الموقع — اسمح بالموقع من إعدادات المتصفح أو التطبيق"
            : "تعذر قراءة موقعك — تأكد من تفعيل GPS",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const renderExecution = (row: HrTaskRow) => {
    const approval = row.approval;
    const role = taskRoleOf(row, employeeId);
    const isMember = !!employeeId && taskVisibleToEmployee(row, employeeId);
    const canTick = canTickChecklist(row, actor);
    const canAct = canActOnStage(row, actor);
    const needsArrival = canRecordArrival(row, actor) && !workerArrival(row, actor.id);
    const showArrivals = canAssign || role === "responsible" || role === "worker" || (row.arrivals?.length ?? 0) > 0;
    const progress = checklistProgress(row);
    const canReturn = canAct && !!approval && !!previousApprovalStage(row, approval.stage);
    return (
      <div className="text-[11px] leading-5 min-w-[14rem] space-y-1">
        {approval ? (
          <div className="font-semibold text-foreground">
            {TASK_STAGE_LABELS[approval.stage]}
            {progress.total > 0 && (
              <span className="text-muted-foreground font-normal">
                {" "}
                — البنود {progress.done}/{progress.total}
              </span>
            )}
          </div>
        ) : (
          <div className="text-muted-foreground">
            استلام: {row.receivedAt || "—"} · بدء: {row.startedAt || "—"} · انتهاء: {row.completedAt || "—"}
          </div>
        )}
        {role && <div className="text-muted-foreground">دورك: {TASK_ROLE_LABELS[role]}</div>}
        {approval?.returnedNote && (
          <div className="rounded bg-warning/10 px-2 py-1 text-warning">مرتجعة: {approval.returnedNote}</div>
        )}
        {row.invoiceId && <div>فاتورة: <span className="font-mono" dir="ltr">{row.invoiceId}</span></div>}
        {(row.checklist?.length ?? 0) > 0 && (isMember || canAssign) && (
          <div className="space-y-1 rounded border p-2">
            {isInvoiceVoucherReceiptTask(row) && isEmployeePortal && (
              <div className="font-semibold text-foreground">اكتب كمية كل منتج استلمته</div>
            )}
            {row.checklist!.map((item) => {
              const receiptItem = isInvoiceVoucherReceiptTask(row) && isProductReceiptItem(item);
              if (receiptItem) {
                const mineQty = employeeId ? item.receivedBy?.[employeeId]?.qty : undefined;
                const entered = !!employeeId && employeeEnteredReceiptQty(item, employeeId);
                const others = Object.entries(item.receivedBy || {})
                  .filter(([id]) => id !== employeeId)
                  .map(([id, v]) => {
                    const who = row.members?.find((m) => m.employeeId === id)?.name || id;
                    return `${who}: ${v.qty} ${item.unit || ""}`.trim();
                  });
                return (
                  <div key={item.id} className="space-y-1 rounded bg-muted/40 px-2 py-1.5">
                    <div className="font-medium">{receiptItemDisplayName(item)}</div>
                    <div className="text-muted-foreground">
                      كمية الفاتورة: {item.qty ?? "—"} {item.unit || ""}
                    </div>
                    {isEmployeePortal && employeeId ? (
                      <div className="flex items-center gap-2">
                        <span>استلمت</span>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          className="h-8 w-24"
                          disabled={!canTick}
                          placeholder="كام؟"
                          value={entered ? String(mineQty ?? "") : ""}
                          onChange={(e) => {
                            const raw = e.target.value;
                            runOnRows(
                              (current) =>
                                recordEmployeeReceiptQtyInRows(
                                  current,
                                  row.id,
                                  actor,
                                  item.id,
                                  raw === "" ? null : Number(raw),
                                ),
                            );
                          }}
                        />
                        <span>{item.unit || "قطعة"}</span>
                      </div>
                    ) : Object.keys(item.receivedBy || {}).length ? (
                      Object.entries(item.receivedBy || {}).map(([id, v]) => {
                        const who = row.members?.find((m) => m.employeeId === id)?.name || id;
                        return (
                          <div key={id} className="text-muted-foreground">
                            {who}: {v.qty} {item.unit || ""}
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-muted-foreground">لم تُسجَّل كميات بعد</div>
                    )}
                    {isEmployeePortal && others.length ? (
                      <div className="text-muted-foreground">باقي الموظفين: {others.join(" — ")}</div>
                    ) : null}
                  </div>
                );
              }
              const mine = !!employeeId && !!item.checkedBy?.[employeeId];
              const done = checklistItemDone(item);
              return (
                <label key={item.id} className="flex items-start gap-2 cursor-pointer">
                  <Checkbox
                    className="mt-0.5"
                    checked={canTick ? mine || done : done}
                    disabled={!canTick || (done && !mine)}
                    onCheckedChange={(c) =>
                      commitRows((prev) =>
                        prev.map((r) => (r.id === row.id ? toggleChecklistItem(r, item.id, actor, c === true) : r)),
                      )
                    }
                  />
                  <span className={done ? "line-through text-muted-foreground" : ""}>{item.label}</span>
                </label>
              );
            })}
          </div>
        )}
        {row.deliveryLocationUrl && /^https?:\/\//i.test(row.deliveryLocationUrl) && (
          <a
            href={row.deliveryLocationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-primary underline"
          >
            <ExternalLink className="h-3 w-3" /> فتح لوكيشن التوصيل
          </a>
        )}
        {needsArrival && (
          <div className="space-y-1 rounded border border-warning/40 bg-warning/10 p-2">
            <div className="text-warning">سجّل الوصول عند اللوكيشن قبل تعليم البنود أو التأكيد — إذن الموقع مطلوب</div>
            <Button size="sm" disabled={arrivingId === row.id} onClick={() => captureArrival(row.id)}>
              {arrivingId === row.id ? "جاري تحديد الموقع…" : "تم الوصول إلى الموقع"}
            </Button>
          </div>
        )}
        {showArrivals && (row.arrivals?.length ?? 0) > 0 && (
          <div className="space-y-1 rounded border p-2">
            <div className="font-semibold text-foreground">تسجيلات الوصول</div>
            {row.arrivals!.map((a) => (
              <div key={`${a.employeeId}-${a.at}`} className="text-muted-foreground">
                <div>
                  {a.employeeName} — {new Date(a.at).toLocaleString("ar-EG")}
                </div>
                <a
                  href={a.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  الموقع {a.lat.toFixed(5)}, {a.lng.toFixed(5)}
                </a>
                {a.distanceMeters != null && <div>يبعد {a.distanceMeters} م عن لوكيشن التوصيل</div>}
              </div>
            ))}
          </div>
        )}
        {canAct && (
          <div className="flex flex-wrap gap-1 pt-1">
            {isInvoiceVoucherReceiptTask(row) &&
              isChecklistStage(row) &&
              employeeId &&
              missingReceiptQtys(row, employeeId).length > 0 && (
                <div className="w-full text-warning">اكتب كمية كل منتج استلمته قبل التأكيد</div>
              )}
            <Button
              size="sm"
              disabled={
                needsArrival ||
                (isInvoiceVoucherReceiptTask(row) &&
                  isChecklistStage(row) &&
                  !!employeeId &&
                  missingReceiptQtys(row, employeeId).length > 0)
              }
              onClick={() =>
                runOnRows(
                  (current) => confirmTaskInRows(current, row.id, actor).rows,
                  approval?.stage === "admin" ? "تم اعتماد المهمة" : "تم التأكيد",
                )
              }
            >
              {approval?.stage === "admin" ? "اعتماد نهائي" : "تأكيد"}
            </Button>
          </div>
        )}
        {canReturn && (
          <div className="space-y-1">
            <Textarea
              rows={1}
              value={returnDraft[row.id] || ""}
              onChange={(e) => setReturnDraft((p) => ({ ...p, [row.id]: e.target.value }))}
              placeholder="سبب الإرجاع للمرحلة السابقة"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                runOnRows(
                  (current) => returnTaskInRows(current, row.id, actor, returnDraft[row.id] || "").rows,
                  "تم إرجاع المهمة",
                );
                setReturnDraft((p) => ({ ...p, [row.id]: "" }));
              }}
            >
              إرجاع
            </Button>
          </div>
        )}
        {row.activityNotes?.length ? (
          <div className="space-y-1 pt-1">
            {row.activityNotes.map((n) => (
              <div key={n.id} className="text-muted-foreground">
                ملاحظة {n.authorName}: {n.body}
              </div>
            ))}
          </div>
        ) : null}
        {isMember && approval?.stage !== "approved" && row.status !== "completed" && (
          <div className="space-y-1 pt-1">
            <Textarea
              rows={2}
              value={noteDraft[row.id] || ""}
              onChange={(e) => setNoteDraft((p) => ({ ...p, [row.id]: e.target.value }))}
              placeholder="ملاحظة للأدمن"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const body = (noteDraft[row.id] || "").trim();
                if (!body || !employeeId) return;
                runOnRows(
                  (current) =>
                    addEmployeeTaskNote(current, row.id, { id: employeeId, name: employeeName || employeeId }, body),
                  "تم إرسال الملاحظة للأدمن",
                );
                setNoteDraft((p) => ({ ...p, [row.id]: "" }));
              }}
            >
              إرسال ملاحظة
            </Button>
          </div>
        )}
      </div>
    );
  };

  const legacyStatusButtons = (row: HrTaskRow) => {
    const set = (patch: Partial<HrTaskRow>) =>
      commitRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
    const now = () => new Date().toLocaleString("ar-EG");
    if (canAssign && !isEmployeePortal) {
      return (
        <>
          <Button variant="outline" size="sm" onClick={() => set({ status: "in_progress", receivedAt: row.receivedAt || now(), startedAt: row.startedAt || now() })}>
            جاري
          </Button>
          <Button variant="outline" size="sm" onClick={() => set({ status: "completed", receivedAt: row.receivedAt || now(), startedAt: row.startedAt || now(), completedAt: now() })}>
            إغلاق
          </Button>
        </>
      );
    }
    if (!employeeId || !taskVisibleToEmployee(row, employeeId) || row.status === "completed") return null;
    if (row.status === "pending") {
      return <Button variant="outline" size="sm" onClick={() => set({ status: "received", receivedAt: now() })}>تم الاستلام</Button>;
    }
    if (row.status === "received") {
      return <Button variant="outline" size="sm" onClick={() => set({ status: "in_progress", startedAt: now() })}>تم البدء</Button>;
    }
    return <Button variant="outline" size="sm" onClick={() => set({ status: "completed", completedAt: now() })}>تم الانتهاء</Button>;
  };

  const startButton = (row: HrTaskRow) => {
    if (!row.approval || row.approval.stage === "approved" || row.startedAtMs) return null;
    if (!employeeId || !taskVisibleToEmployee(row, employeeId)) return null;
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          commitRows((prev) =>
            prev.map((r) =>
              r.id === row.id
                ? {
                    ...r,
                    status: "in_progress",
                    receivedAt: r.receivedAt || new Date().toLocaleString("ar-EG"),
                    startedAt: r.startedAt || new Date().toLocaleString("ar-EG"),
                    startedAtMs: r.startedAtMs ?? Date.now(),
                  }
                : r,
            ),
          )
        }
      >
        بدء التنفيذ
      </Button>
    );
  };

  const columns = [
    {
      key: "id",
      label: "الكود",
      render: (_: string, row: HrTaskRow) => <span className="font-mono" dir="ltr">{taskDisplayCode(row)}</span>,
    },
    {
      key: "title",
      label: "المهمة",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="whitespace-normal">
          <div className="font-medium">{row.title}</div>
          {(row.categoryName || row.taskType) && (
            <div className="text-[11px] text-muted-foreground">{row.categoryName || row.taskType}</div>
          )}
          {isEmployeePortal && <TaskAdminDetails row={row} compact />}
        </div>
      ),
    },
    {
      key: "branchName",
      label: "الفرع",
      render: (_: unknown, row: HrTaskRow) => (row.branchNames?.length ? row.branchNames.join("، ") : row.branchName || "—"),
    },
    {
      key: "warehouseName",
      label: "المكان",
      render: (_: unknown, row: HrTaskRow) => {
        const places = [...(row.warehouseNames || []), ...(row.locationNames || [])];
        return places.length ? places.join("، ") : row.warehouseName || row.locationName || "—";
      },
    },
    ...(isEmployeePortal
      ? []
      : [
          {
            key: "relatedPartyName",
            label: "الجهة المرتبطة",
            render: (_: unknown, row: HrTaskRow) =>
              row.relatedPartyName
                ? `${row.relatedPartyKind === "supplier" ? "مورد/شحن" : "عميل"}: ${row.relatedPartyName}`
                : "—",
          },
        ]),
    {
      key: "assigneeName",
      label: "الموظفون",
      render: (_: unknown, row: HrTaskRow) => (
        <span className="text-sm whitespace-normal break-words max-w-[14rem] inline-block">
          {taskAssigneeLabel(row)}
        </span>
      ),
    },
    {
      key: "window",
      label: "الوقت",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="text-[11px] text-muted-foreground leading-5">
          <div>من: {row.startAt ? row.startAt.slice(0, 16).replace("T", " ") : "—"}</div>
          <div>إلى: {row.endAt ? row.endAt.slice(0, 16).replace("T", " ") : "—"}</div>
          <div>متوقع: {row.estimatedHours != null ? `${row.estimatedHours} س` : "—"}</div>
          <div>فعلي: {formatMinutes(row.actualMinutes)}</div>
          {row.locationName && <div>موقع: {row.locationName}</div>}
          {row.secondmentFromNames?.length ? <div>انتداب من: {row.secondmentFromNames.join("، ")}</div> : null}
        </div>
      ),
    },
    {
      key: "priority",
      label: "الأولوية",
      render: (v: HrTaskRow["priority"]) => priorityLabel[v],
    },
    {
      key: "status",
      label: "الحالة",
      render: (_: string, row: HrTaskRow) => <StatusBadge status={isTaskArchived(row) ? "archived" : row.status} />,
    },
    {
      key: "progressTimeline",
      label: "التنفيذ والتأكيد",
      render: (_: unknown, row: HrTaskRow) => renderExecution(row),
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: HrTaskRow) => (
        <div className="flex flex-wrap gap-1">
          <Button
            variant="outline"
            size="sm"
            className="gap-1"
            title="فتح صفحة المهمة"
            onClick={() => navigate(`/hr/tasks/${row.id}`)}
          >
            <Eye className="h-4 w-4" />
            عرض
          </Button>
          {canAssign && !isEmployeePortal && (
            <Button variant="ghost" size="icon" className="h-8 w-8" title="تعديل" onClick={() => navigate(`/hr/tasks/${row.id}/edit`)}>
              <Pencil className="h-4 w-4" />
            </Button>
          )}
          {!row.approval && legacyStatusButtons(row)}
          {startButton(row)}
          {canAssign && !isEmployeePortal && row.transferPermitIds?.length ? (
            <Button variant="link" size="sm" className="h-8 px-1" onClick={() => navigate("/warehouse/transfer")}>
              أذون النقل
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEmployeePortal ? "مهامي" : "توزيع مهام العاملين"}
        subtitle={
          isEmployeePortal
            ? `عرض مهامك ومهام فرعك/مخزنك (${employeeName || ""})`
            : "التأكيد: العمال ← المساعدين ← المسؤول ← اعتماد الأدمن"
        }
        actionLabel={canAssign && !isEmployeePortal ? "إسناد مهمة" : undefined}
        onAction={canAssign && !isEmployeePortal ? () => navigate("/hr/tasks/new") : undefined}
        onPrint={() => printTable({ title: isEmployeePortal ? "مهامي" : "توزيع مهام العاملين", columns, data: visibleRows })}
      />

      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="بحث بالكود أو العنوان أو رقم الفاتورة"
        className="max-w-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button variant={listScope === "open" ? "default" : "outline"} size="sm" onClick={() => setListScope("open")}>
          الجارية
        </Button>
        <Button variant={listScope === "archived" ? "default" : "outline"} size="sm" onClick={() => setListScope("archived")}>
          المؤرشفة
        </Button>
      </div>
      {canAssign && !isEmployeePortal && (
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1 min-w-[180px]">
            <Label className="text-xs">تصفية بالفرع</Label>
            <Select value={filterBranch} onValueChange={setFilterBranch}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الفروع</SelectItem>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 min-w-[180px]">
            <Label className="text-xs">تصفية بالمخزن</Label>
            <Select value={filterWarehouse} onValueChange={setFilterWarehouse}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل المخازن</SelectItem>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      <DataTable columns={columns} data={visibleRows} />
    </div>
  );
}
