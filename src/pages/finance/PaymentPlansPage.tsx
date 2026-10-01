import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadPaymentPlans,
  savePaymentPlans,
  nextPaymentPlanId,
  planPaidTotal,
  planRemaining,
  type PaymentPlan,
  type PaymentInstallment,
  type PaymentPlanPartyKind,
} from "@/lib/paymentPlansStorage";
import { listSalesParties, listPurchaseParties } from "@/lib/partyOptions";
import { applyInvoicePayment, outstandingInvoicesForParty } from "@/lib/invoiceOutstanding";
import { createCustomerReceiptJournal, createSupplierPaymentJournal } from "@/lib/journalEntries";
import { creditPartyOverpay } from "@/lib/partyPayments";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";

function instId() {
  return `PI-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

export default function PaymentPlansPage() {
  const [plans, setPlans] = useState<PaymentPlan[]>(() => loadPaymentPlans());
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<PaymentPlan | null>(null);
  const [form, setForm] = useState({
    partyKind: "customer" as PaymentPlanPartyKind,
    partyId: "",
    invoiceId: "",
    openAccount: false,
    totalAmount: "",
    startDate: new Date().toISOString().split("T")[0],
    count: "3",
    customDates: "",
  });
  const [payAmount, setPayAmount] = useState("");
  const [overpayAsk, setOverpayAsk] = useState<{
    plan: PaymentPlan;
    inst: PaymentInstallment;
    raw: string;
    paid: number;
    due: number;
  } | null>(null);

  useEffect(() => {
    savePaymentPlans(plans);
  }, [plans]);

  const parties = useMemo(() => {
    if (form.partyKind === "supplier") return listPurchaseParties().map((p) => ({ id: p.id, name: p.name }));
    return listSalesParties().map((p) => ({ id: p.id, name: p.name }));
  }, [form.partyKind]);

  const invoices = useMemo(() => {
    const party = parties.find((p) => p.id === form.partyId);
    if (!party) return [];
    const kind = form.partyKind === "supplier" ? "purchase" : "sales";
    return outstandingInvoicesForParty(kind, party.id, party.name).map((i) => ({
      id: i.id,
      label: `${i.id} · متبقي ${i.remaining.toLocaleString("ar-EG")}`,
      amount: i.remaining,
    }));
  }, [form.partyKind, form.partyId, parties]);

  const handleSave = () => {
    const party = parties.find((p) => p.id === form.partyId);
    const total = Number(form.totalAmount);
    const count = Math.max(1, Number(form.count) || 1);
    if (!party || !total) {
      toast.error("أدخل الطرف والإجمالي");
      return;
    }
    const custom = form.customDates
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const each = Math.round((total / count) * 100) / 100;
    const installments: PaymentInstallment[] = Array.from({ length: count }, (_, i) => {
      const d = new Date(form.startDate);
      d.setMonth(d.getMonth() + i);
      return {
        id: instId() + i,
        dueDate: custom[i] || d.toISOString().split("T")[0],
        amount: i === count - 1 ? Math.round((total - each * (count - 1)) * 100) / 100 : each,
        paidAmount: 0,
        status: "pending",
      };
    });
    const plan: PaymentPlan = {
      id: nextPaymentPlanId(plans),
      partyKind: form.partyKind,
      partyId: party.id,
      partyName: party.name,
      invoiceId: form.openAccount ? undefined : form.invoiceId || undefined,
      invoiceKind: form.partyKind === "supplier" ? "purchase" : "sales",
      openAccount: form.openAccount,
      totalAmount: total,
      startDate: form.startDate,
      installments,
    };
    setPlans([plan, ...plans]);
    setOpen(false);
    toast.success("تم إنشاء خطة الدفعات");
  };

  const markPaid = (
    plan: PaymentPlan,
    inst: PaymentInstallment,
    raw?: string,
    overpayChoice?: OverpaymentChoice
  ) => {
    if (inst.status === "paid") return;
    const remain = Math.max(0, inst.amount - (inst.paidAmount || 0));
    const requested = Number(raw || remain) || remain;
    // الزيادة فوق قيمة الدفعة كانت تُقص صامتة — المستخدم يقرر
    if (needsOverpaymentDecision(requested, remain) && !overpayChoice) {
      setOverpayAsk({ plan, inst, raw: raw || "", paid: requested, due: remain });
      return;
    }
    const amount = Math.min(remain, requested);
    const overpay = overpayChoice === "wallet" ? Math.max(0, Math.round(requested - remain)) : 0;
    if (amount <= 0) {
      toast.error("أدخل مبلغ السداد");
      return;
    }
    try {
      if (plan.partyKind === "supplier") {
        createSupplierPaymentJournal({
          supplier: { id: plan.partyId, name: plan.partyName },
          amount,
          payFrom: "bank",
          reference: `${plan.id}-${inst.id}-${Date.now()}`,
        });
      } else {
        createCustomerReceiptJournal({
          customer: { id: plan.partyId, name: plan.partyName },
          amount,
          payTo: "bank",
          reference: `${plan.id}-${inst.id}-${Date.now()}`,
          date: new Date().toISOString().split("T")[0],
        });
      }
      if (plan.invoiceId && plan.invoiceKind && !plan.openAccount) {
        applyInvoicePayment(plan.invoiceKind, plan.invoiceId, amount);
      }
      if (overpay > 0) {
        creditPartyOverpay({
          partyKind: plan.partyKind === "supplier" ? "supplier" : "customer",
          party: { id: plan.partyId, name: plan.partyName },
          amount: overpay,
          channel: "bank",
          statement: `فائض دفعة خطة ${plan.id}`,
        });
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    const paidAmount = (inst.paidAmount || 0) + amount;
    const nextInst = {
      ...inst,
      paidAmount,
      status: (paidAmount + 0.001 >= inst.amount ? "paid" : "partial") as PaymentInstallment["status"],
      paidAt: new Date().toISOString(),
    };
    const nextPlans = plans.map((p) =>
      p.id === plan.id ? { ...p, installments: p.installments.map((i) => (i.id === inst.id ? nextInst : i)) } : p
    );
    setPlans(nextPlans);
    setView(nextPlans.find((p) => p.id === plan.id) || null);
    setPayAmount("");
    setOverpayAsk(null);
    toast.success(
      overpay > 0
        ? `تم السداد و ${overpay.toLocaleString("ar-EG")} ج.م فائض أُضيف لرصيد «${plan.partyName}»`
        : nextInst.status === "paid"
          ? "تم سداد الدفعة بالكامل"
          : `تحصيل جزئي ${amount.toLocaleString("ar-EG")}`
    );
  };

  const columns = [
    { key: "id", label: "الخطة" },
    { key: "partyName", label: "الطرف" },
    { key: "invoiceId", label: "الفاتورة", render: (v: string, row: PaymentPlan) => row.openAccount ? "حساب مفتوح" : v || "—" },
    { key: "totalAmount", label: "الإجمالي", render: (v: number) => v.toLocaleString("ar-EG") },
    {
      key: "paid",
      label: "المسدد",
      render: (_: unknown, row: PaymentPlan) => planPaidTotal(row).toLocaleString("ar-EG"),
    },
    {
      key: "remain",
      label: "المتبقي",
      render: (_: unknown, row: PaymentPlan) => planRemaining(row).toLocaleString("ar-EG"),
    },
    {
      key: "status",
      label: "الحالة",
      render: (_: unknown, row: PaymentPlan) => (
        <Badge>{planRemaining(row) <= 0 ? "مسدد" : "جاري"}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="دفعات مالية"
        subtitle="حساب مفتوح أو فاتورة — دفعات متفق عليها بتواريخ استحقاق وتحصيل كلي/جزئي"
        actionLabel="خطة جديدة"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "دفعات مالية", columns, data: plans })}
      />
      <DataTable columns={columns} data={plans} onRowClick={(r) => setView(r)} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>خطة دفعات</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div>
              <Label>نوع الطرف</Label>
              <Select value={form.partyKind} onValueChange={(v) => setForm({ ...form, partyKind: v as PaymentPlanPartyKind, partyId: "", invoiceId: "" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="customer">عميل</SelectItem>
                  <SelectItem value="supplier">مورد</SelectItem>
                  <SelectItem value="customer_supplier">عميل مورد</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الطرف</Label>
              <Select value={form.partyId} onValueChange={(v) => setForm({ ...form, partyId: v })}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>
                  {parties.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2 flex items-center gap-2 rounded-md border p-2 text-sm">
              <input
                type="checkbox"
                checked={form.openAccount}
                onChange={(e) => setForm({ ...form, openAccount: e.target.checked, invoiceId: e.target.checked ? "" : form.invoiceId })}
              />
              <span>حساب مفتوح — دفعات متراكمة بدون ربط بفاتورة</span>
            </div>
            {!form.openAccount ? (
            <div className="col-span-2">
              <Label>الفاتورة المستحقة</Label>
              <Select
                value={form.invoiceId || "none"}
                onValueChange={(v) => {
                  const id = v === "none" ? "" : v;
                  const inv = invoices.find((i) => i.id === id);
                  setForm({ ...form, invoiceId: id, totalAmount: inv ? String(inv.amount) : form.totalAmount });
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون</SelectItem>
                  {invoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            ) : null}
            <div><Label>الإجمالي</Label><Input type="number" value={form.totalAmount} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} /></div>
            <div><Label>عدد الدفعات</Label><Input type="number" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} /></div>
            <div><Label>بداية الخطة</Label><Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
            <div className="col-span-2">
              <Label>تواريخ متفق عليها (اختياري — سطر أو فاصلة)</Label>
              <Input value={form.customDates} onChange={(e) => setForm({ ...form, customDates: e.target.value })} placeholder="2026-09-07, 2026-09-14" />
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!view} onOpenChange={() => setView(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>دفعات {view?.id}</DialogTitle></DialogHeader>
          {view && (
            <div className="space-y-2">
              {view.installments.map((i, idx) => (
                <div key={i.id} className="flex items-center justify-between rounded-md border p-2 text-sm">
                  <span>دفعة {idx + 1} · {i.dueDate} · {i.amount.toLocaleString("ar-EG")}</span>
                  {i.status === "paid" ? (
                    <Badge>مدفوعة</Badge>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Input className="h-8 w-24" type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder={String(i.amount - (i.paidAmount || 0))} />
                      <Button size="sm" onClick={() => markPaid(view, i, payAmount)}>سداد</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={overpayAsk?.plan.partyName}
        partyKind={overpayAsk?.plan.partyKind === "supplier" ? "supplier" : "customer"}
        onChoose={(choice) => {
          if (!overpayAsk) return;
          const { plan, inst, raw } = overpayAsk;
          setOverpayAsk(null);
          markPaid(plan, inst, raw, choice);
        }}
      />
    </div>
  );
}
