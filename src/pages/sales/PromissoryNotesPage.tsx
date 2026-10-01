import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { FileText, Clock, CheckCircle, Wallet, Trash2, Eye } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadPromissoryNotes,
  savePromissoryNotes,
  nextPromissoryId,
  noteRemaining,
  type PromissoryNote,
  type PromissoryPartyKind,
  type PromissoryStatus,
} from "@/lib/promissoryNotesStorage";
import { listSalesParties, listPurchaseParties } from "@/lib/partyOptions";
import { applyInvoicePayment, outstandingInvoicesForParty } from "@/lib/invoiceOutstanding";
import { createCustomerReceiptJournal, createSupplierPaymentJournal } from "@/lib/journalEntries";
import { creditPartyOverpay } from "@/lib/partyPayments";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";

const statusLabels: Record<PromissoryStatus, string> = {
  issued: "محررة",
  accepted: "مقبولة",
  collected: "محصلة",
  partial: "تحصيل جزئي",
  bounced: "مرتدة",
  cancelled: "ملغاة",
};

export default function PromissoryNotesPage() {
  const [rows, setRows] = useState<PromissoryNote[]>(() => loadPromissoryNotes());
  const [open, setOpen] = useState(false);
  const [viewItem, setViewItem] = useState<PromissoryNote | null>(null);
  const [deleteItem, setDeleteItem] = useState<PromissoryNote | null>(null);
  const [collectAmount, setCollectAmount] = useState("");
  const [overpayAsk, setOverpayAsk] = useState<{
    row: PromissoryNote;
    raw: string;
    paid: number;
    due: number;
  } | null>(null);
  const [partyQuery, setPartyQuery] = useState("");
  const [form, setForm] = useState({
    partyKind: "customer" as PromissoryPartyKind,
    partyId: "",
    amount: "",
    invoiceCoverAmount: "",
    issueDate: new Date().toISOString().split("T")[0],
    dueDate: "",
    guarantor: "",
    invoiceId: "",
    bankName: "",
    bankAccount: "",
    collectionChannel: "bank" as "office" | "bank",
    notes: "",
  });

  useEffect(() => {
    savePromissoryNotes(rows);
  }, [rows]);

  const parties = useMemo(() => {
    const list = form.partyKind === "supplier" ? listPurchaseParties() : listSalesParties();
    const q = partyQuery.trim();
    return list
      .map((p) => ({ id: p.id, name: p.name }))
      .filter((p) => !q || p.name.includes(q) || p.id.includes(q));
  }, [form.partyKind, partyQuery]);

  const selectedParty = useMemo(
    () => (form.partyKind === "supplier" ? listPurchaseParties() : listSalesParties()).find((p) => p.id === form.partyId),
    [form.partyKind, form.partyId],
  );

  const invoices = useMemo(() => {
    if (!selectedParty) return [];
    return outstandingInvoicesForParty(form.partyKind === "supplier" ? "purchase" : "sales", selectedParty.id, selectedParty.name);
  }, [form.partyKind, selectedParty]);

  const handleSave = () => {
    const party = selectedParty;
    const amount = Number(form.amount);
    if (!party || !amount || !form.dueDate) {
      toast.error("أدخل الطرف والقيمة وتاريخ الاستحقاق");
      return;
    }
    const cover = Number(form.invoiceCoverAmount) || (form.invoiceId ? amount : 0);
    const row: PromissoryNote = {
      id: nextPromissoryId(rows),
      number: nextPromissoryId(rows),
      partyKind: form.partyKind,
      partyId: party.id,
      partyName: party.name,
      amount,
      collectedAmount: 0,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      guarantor: form.guarantor || undefined,
      invoiceId: form.invoiceId || undefined,
      invoiceKind: form.partyKind === "supplier" ? "purchase" : "sales",
      invoiceCoverAmount: form.invoiceId ? cover : undefined,
      bankName: form.bankName || undefined,
      bankAccount: form.bankAccount || undefined,
      collectionChannel: form.collectionChannel,
      status: "issued",
      notes: form.notes || undefined,
    };
    setRows([row, ...rows]);
    setOpen(false);
    toast.success("تم تحرير الكمبيالة");
  };

  const collect = (
    row: PromissoryNote,
    rawAmount?: string,
    overpayChoice?: OverpaymentChoice
  ) => {
    const remain = noteRemaining(row);
    if (remain <= 0 || row.status === "cancelled") {
      toast.info("لا يمكن التحصيل");
      return;
    }
    const requested = Number(rawAmount || remain) || remain;
    // الزيادة فوق قيمة الكمبيالة كانت تُقص صامتة — المستخدم يقرر
    if (needsOverpaymentDecision(requested, remain) && !overpayChoice) {
      setOverpayAsk({ row, raw: rawAmount || "", paid: requested, due: remain });
      return;
    }
    const amount = Math.min(remain, requested);
    const overpay = overpayChoice === "wallet" ? Math.max(0, Math.round(requested - remain)) : 0;
    if (amount <= 0) {
      toast.error("أدخل مبلغ التحصيل");
      return;
    }
    const payTo = row.collectionChannel === "office" ? "cash" : "bank";
    try {
      if (row.partyKind === "supplier") {
        createSupplierPaymentJournal({
          supplier: { id: row.partyId, name: row.partyName },
          amount,
          payFrom: payTo,
          reference: `${row.id}-${Date.now()}`,
          statement: `تحصيل كمبيالة ${row.id}${row.bankName ? ` — ${row.bankName} ${row.bankAccount || ""}` : ""}`,
        });
      } else {
        createCustomerReceiptJournal({
          customer: { id: row.partyId, name: row.partyName },
          amount,
          payTo,
          reference: `${row.id}-${Date.now()}`,
          date: new Date().toISOString().split("T")[0],
          statement: `تحصيل كمبيالة ${row.id}${row.bankName ? ` — ${row.bankName} ${row.bankAccount || ""}` : ""}`,
        });
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    if (row.invoiceId && row.invoiceKind) {
      applyInvoicePayment(row.invoiceKind, row.invoiceId, amount);
    }
    if (overpay > 0) {
      creditPartyOverpay({
        partyKind: row.partyKind === "supplier" ? "supplier" : "customer",
        party: { id: row.partyId, name: row.partyName },
        amount: overpay,
        channel: payTo,
        statement: `فائض تحصيل كمبيالة ${row.id}`,
      });
    }
    const collectedAmount = (row.collectedAmount || 0) + amount;
    const status: PromissoryStatus = collectedAmount + 0.001 >= row.amount ? "collected" : "partial";
    const next = { ...row, collectedAmount, status, collectedAt: new Date().toISOString() };
    setRows((prev) => prev.map((r) => (r.id === row.id ? next : r)));
    setViewItem(next);
    setCollectAmount("");
    setOverpayAsk(null);
    toast.success(
      overpay > 0
        ? `تم التحصيل و ${overpay.toLocaleString("ar-EG")} ج.م فائض أُضيف لرصيد «${row.partyName}»`
        : status === "collected"
          ? "تم تحصيل الكمبيالة بالكامل"
          : `تحصيل جزئي ${amount.toLocaleString("ar-EG")} ج.م`
    );
  };

  const columns = [
    { key: "id", label: "رقم الكمبيالة" },
    { key: "partyName", label: "الطرف" },
    { key: "invoiceId", label: "الفاتورة", render: (v: string) => v || "—" },
    { key: "amount", label: "القيمة", render: (v: number) => `${v.toLocaleString("ar-EG")} ج.م` },
    {
      key: "collectedAmount",
      label: "المحصّل",
      render: (_: unknown, row: PromissoryNote) => `${(row.collectedAmount || 0).toLocaleString("ar-EG")} ج.م`,
    },
    { key: "dueDate", label: "الاستحقاق" },
    { key: "bankName", label: "بنك التحصيل", render: (v: string) => v || "—" },
    {
      key: "status",
      label: "الحالة",
      render: (v: PromissoryStatus) => <Badge variant={v === "bounced" ? "destructive" : "secondary"}>{statusLabels[v]}</Badge>,
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: PromissoryNote) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}>
            <Eye className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); }}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="الكمبيالات"
        subtitle="ربط جزء من الفاتورة — تحصيل كلي أو جزئي في المكتب أو البنك"
        actionLabel="كمبيالة جديدة"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "الكمبيالات", columns, data: rows })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="محررة" value={String(rows.filter((r) => r.status === "issued" || r.status === "partial").length)} icon={FileText} iconColor="bg-info/10 text-info" />
        <StatCard title="مستحقة" value={String(rows.filter((r) => r.status === "accepted" || r.status === "issued" || r.status === "partial").length)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="محصلة" value={String(rows.filter((r) => r.status === "collected").length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
      </div>
      <DataTable columns={columns} data={rows} onRowClick={(r) => setViewItem(r)} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تحرير كمبيالة</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-2">
            <div>
              <Label>نوع الطرف</Label>
              <Select value={form.partyKind} onValueChange={(v) => setForm({ ...form, partyKind: v as PromissoryPartyKind, partyId: "", invoiceId: "" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="customer">عميل</SelectItem>
                  <SelectItem value="supplier">مورد</SelectItem>
                  <SelectItem value="customer_supplier">عميل مورد</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>بحث الطرف</Label>
              <Input value={partyQuery} onChange={(e) => setPartyQuery(e.target.value)} placeholder="اسم أو كود" />
            </div>
            <div className="col-span-2">
              <Label>الطرف</Label>
              <Select value={form.partyId} onValueChange={(v) => setForm({ ...form, partyId: v, invoiceId: "", invoiceCoverAmount: "" })}>
                <SelectTrigger><SelectValue placeholder="اختر بعد البحث" /></SelectTrigger>
                <SelectContent>
                  {parties.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.partyId ? (
              <div className="col-span-2 rounded-md border bg-muted/40 p-2 text-xs space-y-1">
                <p className="font-semibold">فواتير مستحقة للطرف</p>
                {invoices.length === 0 ? <p className="text-muted-foreground">لا توجد مبالغ مستحقة</p> : invoices.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    className="block w-full text-right hover:underline"
                    onClick={() => setForm({ ...form, invoiceId: i.id, amount: form.amount || String(i.remaining), invoiceCoverAmount: String(i.remaining) })}
                  >
                    {i.id} · متبقي {i.remaining.toLocaleString("ar-EG")} من {i.total.toLocaleString("ar-EG")}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="col-span-2">
              <Label>الفاتورة (جزء مالي محدد — ليس كامل القيمة)</Label>
              <Select value={form.invoiceId || "none"} onValueChange={(v) => {
                const id = v === "none" ? "" : v;
                const inv = invoices.find((i) => i.id === id);
                setForm({ ...form, invoiceId: id, invoiceCoverAmount: inv ? String(inv.remaining) : "" });
              }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون / حساب مفتوح</SelectItem>
                  {invoices.map((i) => (
                    <SelectItem key={i.id} value={i.id}>{i.id} · متبقي {i.remaining.toLocaleString("ar-EG")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>قيمة الكمبيالة</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div><Label>جزء الفاتورة المغطى</Label><Input type="number" value={form.invoiceCoverAmount} onChange={(e) => setForm({ ...form, invoiceCoverAmount: e.target.value })} placeholder="أقل من أو يساوي الفاتورة" /></div>
            <div><Label>تاريخ التحرير</Label><Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} /></div>
            <div><Label>الاستحقاق</Label><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
            <div><Label>بنك التحصيل</Label><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="اسم البنك" /></div>
            <div><Label>رقم الحساب</Label><Input value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} /></div>
            <div>
              <Label>قناة التحصيل</Label>
              <Select value={form.collectionChannel} onValueChange={(v) => setForm({ ...form, collectionChannel: v as "office" | "bank" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">إرسال للبنك</SelectItem>
                  <SelectItem value="office">تحصيل بالمكتب</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><Label>الضامن</Label><Input value={form.guarantor} onChange={(e) => setForm({ ...form, guarantor: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>حفظ</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>تفاصيل الكمبيالة</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 text-sm">
              <p>الطرف: {viewItem.partyName}</p>
              <p>القيمة: {viewItem.amount.toLocaleString("ar-EG")} ج.م — المحصّل: {(viewItem.collectedAmount || 0).toLocaleString("ar-EG")}</p>
              <p>المتبقي: {noteRemaining(viewItem).toLocaleString("ar-EG")} ج.م</p>
              <p>الفاتورة: {viewItem.invoiceId || "حساب مفتوح"} {viewItem.invoiceCoverAmount ? `(غطاء ${viewItem.invoiceCoverAmount.toLocaleString("ar-EG")})` : ""}</p>
              <p>البنك: {viewItem.bankName || "—"} {viewItem.bankAccount || ""}</p>
              <p>القناة: {viewItem.collectionChannel === "office" ? "المكتب" : "البنك"}</p>
              <p>الحالة: {statusLabels[viewItem.status]}</p>
              {noteRemaining(viewItem) > 0 && viewItem.status !== "cancelled" ? (
                <div>
                  <Label>مبلغ التحصيل (جزئي أو كامل)</Label>
                  <Input type="number" value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} placeholder={String(noteRemaining(viewItem))} />
                </div>
              ) : null}
            </div>
          )}
          {viewItem && noteRemaining(viewItem) > 0 && viewItem.status !== "cancelled" && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setRows((p) => p.map((r) => r.id === viewItem.id ? { ...r, status: "bounced" } : r))}>ارتجاع</Button>
              <Button onClick={() => collect(viewItem, collectAmount)}>
                <Wallet className="h-4 w-4 ml-1" /> تحصيل
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={() => setDeleteItem(null)}
        title="حذف الكمبيالة"
        description="هل تريد الحذف؟"
        onConfirm={() => {
          if (deleteItem) {
            setRows(rows.filter((r) => r.id !== deleteItem.id));
            setDeleteItem(null);
            toast.success("تم الحذف");
          }
        }}
      />

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={overpayAsk?.row.partyName}
        partyKind={overpayAsk?.row.partyKind === "supplier" ? "supplier" : "customer"}
        onChoose={(choice) => {
          if (!overpayAsk) return;
          const { row, raw } = overpayAsk;
          setOverpayAsk(null);
          collect(row, raw, choice);
        }}
      />
    </div>
  );
}
