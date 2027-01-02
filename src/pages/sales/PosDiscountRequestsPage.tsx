import { useMemo, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { resolveCurrentUserDisplayName } from "@/lib/currentUserDisplay";
import { posInvoiceAmount } from "@/lib/posInvoicesStorage";
import {
  approvePosDiscountRequest,
  loadPosDiscountRequests,
  rejectPosDiscountRequest,
  type PosDiscountRequest,
} from "@/lib/posDiscountRequestsStorage";

function money(n: number) {
  return `${Math.round(n).toLocaleString("ar-EG")} ج.م`;
}

export default function PosDiscountRequestsPage() {
  const auth = useAuth();
  const actor = resolveCurrentUserDisplayName({
    employeeName: auth.employeeName,
    hrStaffName: auth.hrStaffName,
    displayEmail: auth.displayEmail,
    demoSession: auth.demoSession,
  });
  const [tick, setTick] = useState(0);
  const rows = useMemo(() => loadPosDiscountRequests(), [tick]);
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");

  const decide = async (row: PosDiscountRequest, ok: boolean) => {
    try {
      if (ok) {
        await approvePosDiscountRequest(row.id, actor || "أدمن");
        toast.success(`تمت الموافقة — فاتورة ${row.id} اتسمّعت تلقائي`);
      } else {
        rejectPosDiscountRequest(row.id, actor || "أدمن");
        toast.success(`تم رفض خصم ${row.id} — الفاتورة ملغية`);
      }
      setTick((t) => t + 1);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const columns = (withActions: boolean) => [
    { key: "id", label: "رقم الفاتورة" },
    {
      key: "customer",
      label: "العميل",
      render: (_: unknown, row: PosDiscountRequest) => row.customer.name,
    },
    {
      key: "requestedBy",
      label: "من الحساب",
    },
    {
      key: "subtotal",
      label: "قبل الخصم",
      render: (v: number) => money(v),
    },
    {
      key: "discount",
      label: "الخصم",
      render: (v: number) => money(v),
    },
    {
      key: "amount",
      label: "المطلوب",
      render: (_: unknown, row: PosDiscountRequest) => money(posInvoiceAmount({
        amount: "",
        subtotal: row.subtotal,
        discount: row.discount,
        tax: 0,
      })),
    },
    {
      key: "requestedAt",
      label: "الوقت",
      render: (v: string) => (v ? new Date(v).toLocaleString("ar-EG") : "—"),
    },
    ...(withActions
      ? [
          {
            key: "actions",
            label: "إجراءات",
            render: (_: unknown, row: PosDiscountRequest) => (
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-success"
                  title="موافقة وتسميع الفاتورة"
                  onClick={(e) => {
                    e.stopPropagation();
                    decide(row, true);
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                  title="رفض"
                  onClick={(e) => {
                    e.stopPropagation();
                    decide(row, false);
                  }}
                >
                  <XCircle className="h-4 w-4" />
                </Button>
              </div>
            ),
          },
        ]
      : [
          {
            key: "status",
            label: "الحالة",
            render: (v: string) => (v === "approved" ? "موافق عليه" : "مرفوض"),
          },
        ]),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="خصم طلبات نقطة بيع POS"
        subtitle="أي خصم من نقطة البيع يظهر هنا. الموافقة بتسمّع الفاتورة تلقائي. من غير خصم الفاتورة تتقبل فوراً."
      />
      <Tabs defaultValue="pending" dir="rtl">
        <TabsList>
          <TabsTrigger value="pending">بانتظار الموافقة ({pending.length})</TabsTrigger>
          <TabsTrigger value="done">تم البت ({done.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="mt-4">
          <DataTable
            columns={columns(true)}
            data={pending}
            emptyMessage="لا توجد طلبات خصم بانتظار الموافقة"
            exportTitle="خصم طلبات نقطة بيع"
          />
        </TabsContent>
        <TabsContent value="done" className="mt-4">
          <DataTable
            columns={columns(false)}
            data={done}
            emptyMessage="لا يوجد سجل بعد"
            exportTitle="سجل خصم نقطة البيع"
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
