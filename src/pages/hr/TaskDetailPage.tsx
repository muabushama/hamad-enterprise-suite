import { useMemo, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, ExternalLink, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { TaskAdminDetails } from "@/components/hr/TaskAdminDetails";
import {
  DEFAULT_HR_TASKS,
  loadHrTasks,
  taskAssigneeLabel,
  taskDisplayCode,
  taskVisibleToEmployee,
  isTaskArchived,
  TASK_STAGE_LABELS,
  checklistItemDone,
  isInvoiceVoucherReceiptTask,
  receiptItemDisplayName,
  type HrTaskRow,
} from "@/lib/hrTasksStorage";

const priorityLabel: Record<HrTaskRow["priority"], string> = {
  high: "عالية",
  medium: "متوسطة",
  low: "منخفضة",
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === "" || children === "—") return null;
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] py-2 border-b last:border-b-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm whitespace-pre-wrap break-words">{children}</div>
    </div>
  );
}

export default function TaskDetailPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const navigate = useNavigate();
  const { isAdmin, isHrStaff, isEmployeePortal, employeeId } = useAuth();
  const canAssign = (isAdmin || isHrStaff) && !isEmployeePortal;

  const row = useMemo(
    () => loadHrTasks(DEFAULT_HR_TASKS).find((r) => r.id === taskId || r.code === taskId),
    [taskId],
  );

  if (!row) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/tasks">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للمهام
          </Link>
        </Button>
        <p className="text-sm text-muted-foreground">المهمة غير موجودة</p>
      </div>
    );
  }

  if (isEmployeePortal && (!employeeId || !taskVisibleToEmployee(row, employeeId))) {
    return <Navigate to="/hr/tasks" replace />;
  }

  const hideParty = isEmployeePortal && row.taskCategory === "invoice_prep";
  const places = [...(row.warehouseNames || []), ...(row.locationNames || [])];

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link to="/hr/tasks">
            <ArrowRight className="h-4 w-4 ml-1" />
            رجوع للمهام
          </Link>
        </Button>
        {canAssign && (
          <Button size="sm" onClick={() => navigate(`/hr/tasks/${row.id}/edit`)}>
            <Pencil className="h-4 w-4 ml-1" />
            تعديل
          </Button>
        )}
      </div>

      <div>
        <p className="font-mono text-sm text-muted-foreground" dir="ltr">
          {taskDisplayCode(row)}
        </p>
        <h1 className="text-2xl font-bold">{row.title}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>تفاصيل المهمة</CardTitle>
        </CardHeader>
        <CardContent>
          <Row label="التصنيف">{row.categoryName || row.taskType}</Row>
          <Row label="الحالة">
            <StatusBadge status={isTaskArchived(row) ? "archived" : row.status} />
            {row.approval ? ` — ${TASK_STAGE_LABELS[row.approval.stage]}` : null}
          </Row>
          <Row label="الأولوية">{priorityLabel[row.priority]}</Row>
          <Row label="تفاصيل المهمة">
            <TaskAdminDetails row={row} />
          </Row>
          <Row label="الفروع">{row.branchNames?.join("، ") || row.branchName}</Row>
          <Row label="الأماكن">{places.length ? places.join("، ") : row.warehouseName || row.locationName}</Row>
          <Row label="موقع المهمة">{row.locationName}</Row>
          {row.deliveryLocationUrl && (
            <Row label="لوكيشن التوصيل">
              <a href={row.deliveryLocationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                <ExternalLink className="h-3.5 w-3.5" />
                فتح الخريطة
              </a>
            </Row>
          )}
          <Row label="من">{row.startAt ? row.startAt.slice(0, 16).replace("T", " ") : null}</Row>
          <Row label="إلى">{row.endAt ? row.endAt.slice(0, 16).replace("T", " ") : null}</Row>
          <Row label="الوقت المتوقع">{row.estimatedHours != null ? `${row.estimatedHours} ساعة` : null}</Row>
          <Row label="الوقت الفعلي">{row.actualMinutes != null ? `${row.actualMinutes} دقيقة` : null}</Row>
          <Row label="الموظفون">{taskAssigneeLabel(row)}</Row>
          <Row label="مُسندة بواسطة">{row.assignedBy}</Row>
          {!hideParty && row.relatedPartyName && (
            <Row label="الجهة المرتبطة">
              {row.relatedPartyKind === "supplier" ? "مورد/شحن" : "عميل"}: {row.relatedPartyName}
            </Row>
          )}
          {row.invoiceId && (
            <Row label="فاتورة التجهيز">
              <span className="font-mono" dir="ltr">
                {row.invoiceId}
              </span>
            </Row>
          )}
          {row.invoicePrepSnapshot?.length ? (
            <Row label="أصناف الفاتورة">
              <ul className="list-disc pr-4 space-y-1">
                {row.invoicePrepSnapshot.map((line, i) => (
                  <li key={`${line.sku || line.name}-${i}`}>
                    {line.name}
                    {line.sku ? ` (${line.sku})` : ""} — {line.qty} {line.unit}
                    {line.note ? ` — ${line.note}` : ""}
                  </li>
                ))}
              </ul>
            </Row>
          ) : null}
          {row.transferOrderId ? (
            <Row label="كود عملية النقل">
              <span className="font-mono" dir="ltr">
                {row.transferOrderId}
              </span>
            </Row>
          ) : null}
          {row.transferLines?.length ? (
            <Row label="أصناف النقل">
              <ul className="list-disc pr-4 space-y-1">
                {row.transferLines.map((line) => (
                  <li key={line.sku}>
                    {line.productName} — {line.qty}
                  </li>
                ))}
              </ul>
            </Row>
          ) : null}
          {row.secondmentFromNames?.length ? <Row label="انتداب من">{row.secondmentFromNames.join("، ")}</Row> : null}
        </CardContent>
      </Card>

      {(row.checklist?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>بنود التنفيذ</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {row.checklist!.map((item) => (
              <div key={item.id} className={checklistItemDone(item) ? "line-through text-muted-foreground" : ""}>
                {checklistItemDone(item) ? "☑" : "☐"} {item.label}
                {isInvoiceVoucherReceiptTask(row) && item.receivedBy
                  ? Object.entries(item.receivedBy).map(([id, v]) => {
                      const who = row.members?.find((m) => m.employeeId === id)?.name || id;
                      return (
                        <div key={id} className="text-xs no-underline">
                          {who} استلم {v.qty} {item.unit || ""} من {receiptItemDisplayName(item)}
                        </div>
                      );
                    })
                  : null}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {(row.arrivals?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>تسجيلات الوصول</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {row.arrivals!.map((a) => (
              <div key={`${a.employeeId}-${a.at}`} className="text-sm border-b pb-2 last:border-0">
                <div className="font-medium">{a.employeeName}</div>
                <div className="text-muted-foreground">{new Date(a.at).toLocaleString("ar-EG")}</div>
                <a href={a.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                  <ExternalLink className="h-3.5 w-3.5" />
                  {a.lat.toFixed(5)}, {a.lng.toFixed(5)}
                </a>
                {a.distanceMeters != null && <div className="text-xs text-muted-foreground">يبعد {a.distanceMeters} م عن لوكيشن التوصيل</div>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {(row.activityNotes?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>ملاحظات الموظفين</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {row.activityNotes!.map((n) => (
              <div key={n.id} className="text-sm border-b pb-2 last:border-0">
                <div className="text-xs text-muted-foreground">
                  {n.authorName} — {new Date(n.at).toLocaleString("ar-EG")}
                </div>
                <div>{n.body}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
