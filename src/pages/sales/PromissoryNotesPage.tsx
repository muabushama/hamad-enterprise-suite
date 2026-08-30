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
  type PromissoryNote,
  type PromissoryPartyKind,
  type PromissoryStatus,
} from "@/lib/promissoryNotesStorage";
import { listSalesParties, listPurchaseParties } from "@/lib/partyOptions";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { createCustomerReceiptJournal, createSupplierPaymentJournal } from "@/lib/journalEntries";

const statusLabels: Record<PromissoryStatus, string> = {
  issued: "محررة",
  accepted: "مقبولة",
  collected: "محصلة",
  bounced: "مرتدة",
  cancelled: "ملغاة",
};

export default function PromissoryNotesPage() {
  const [rows, setRows] = useState<PromissoryNote[]>(() => loadPromissoryNotes());
  const [open, setOpen] = useState(false);
  const [viewItem, setViewItem] = useState<PromissoryNote | null>(null);
  const [deleteItem, setDeleteItem] = useState<PromissoryNote | null>(null);
  const [form, setForm] = useState({
    partyKind: "customer" as PromissoryPartyKind,
    partyId: "",
    amount: "",
    issueDate: new Date().toISOString().split("T")[0],
    dueDate: "",
    guarantor: "",
    invoiceId: "",
    notes: "",
  });

  useEffect(() => {
    savePromissoryNotes(rows);
  }, [rows]);

  const parties = useMemo(() => {
    if (form.partyKind === "supplier") return listPurchaseParties().map((p) => ({ id: p.id, name: p.name }));
    return listSalesParties().map((p) => ({ id: p.id, name: p.name }));
  }, [form.partyKind]);

  const invoices = useMemo(() => {
    if (form.partyKind === "supplier") {
      return loadPurchaseInvoiceRows().map((i) => ({ id: i.id, label: `${i.id} · ${i.supplier}` }));
    }
    return loadSalesInvoiceRows().map((i) => ({ id: i.id, label: `${i.id} · ${i.customer}` }));
  }, [form.partyKind]);

  const handleSave = () => {
    const party = parties.find((p) => p.id === form.partyId);
    const amount = Number(form.amount);
    if (!party || !amount || !form.dueDate) {
      toast.error("أدخل الطرف والقيمة وتاريخ الاستحقاق");
      return;
    }
    const row: PromissoryNote = {
      id: nextPromissoryId(rows),
      number: nextPromissoryId(rows),
      partyKind: form.partyKind,
      partyId: party.id,
      partyName: party.name,
      amount,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      guarantor: form.guarantor || undefined,
      invoiceId: form.invoiceId || undefined,
      invoiceKind: form.partyKind === "supplier" ? "purchase" : "sales",
      status: "issued",
      notes: form.notes || undefined,
    };
    setRows([row, ...rows]);
    setOpen(false);
    toast.success("تم تحرير الكمبيالة");
  };

  const collect = (row: PromissoryNote) => {
    if (row.status === "collected" || row.status === "cancelled") {
      toast.info("لا يمكن التحصيل");
      return;
    }
    try {
      if (row.partyKind === "supplier") {
        createSupplierPaymentJournal({
          supplier: { id: row.partyId, name: row.partyName },
          amount: row.amount,
          payFrom: "bank",
          reference: row.id,
        });
      } else {
        createCustomerReceiptJournal({
          customer: { id: row.partyId, name: row.partyName },
          amount: row.amount,
          payTo: "bank",
          reference: row.id,
          date: new Date().toISOString().split("T")[0],
        });
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "collected", collectedAt: new Date().toISOString() } : r)));
    setViewItem(null);
    toast.success("تم تحصيل الكمبيالة وتسجيل القيد");
  };

  const columns = [
    { key: "id", label: "رقم الكمبيالة" },
    { key: "partyName", label: "الطرف" },
    { key: "amount", label: "القيمة", render: (v: number) => `${v.toLocaleString("ar-EG")} ج.م` },
    { key: "issueDate", label: "التحرير" },
    { key: "dueDate", label: "الاستحقاق" },
    { key: "guarantor", label: "الضامن", render: (v: string) => v || "—" },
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
        subtitle="كمبيالات العملاء والموردين وعميل مورد — التحصيل يُسمّع في القيود"
        actionLabel="كمبيالة جديدة"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "الكمبيالات", columns, data: rows })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="محررة" value={String(rows.filter((r) => r.status === "issued").length)} icon={FileText} iconColor="bg-info/10 text-info" />
        <StatCard title="مستحقة" value={String(rows.filter((r) => r.status === "accepted" || r.status === "issued").length)} icon={Clock} iconColor="bg-warning/10 text-warning" />
        <StatCard title="محصلة" value={String(rows.filter((r) => r.status === "collected").length)} icon={CheckCircle} iconColor="bg-success/10 text-success" />
      </div>
      <DataTable columns={columns} data={rows} onRowClick={(r) => setViewItem(r)} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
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
              <Label>الطرف</Label>
              <Select value={form.partyId} onValueChange={(v) => setForm({ ...form, partyId: v })}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>
                  {parties.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>القيمة</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></div>
            <div><Label>تاريخ التحرير</Label><Input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} /></div>
            <div><Label>الاستحقاق</Label><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></div>
            <div><Label>الضامن</Label><Input value={form.guarantor} onChange={(e) => setForm({ ...form, guarantor: e.target.value })} /></div>
            <div className="col-span-2">
              <Label>الفاتورة المرتبطة</Label>
              <Select value={form.invoiceId || "none"} onValueChange={(v) => setForm({ ...form, invoiceId: v === "none" ? "" : v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون</SelectItem>
                  {invoices.map((i) => <SelectItem key={i.id} value={i.id}>{i.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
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
              <p>القيمة: {viewItem.amount.toLocaleString("ar-EG")} ج.م</p>
              <p>الاستحقاق: {viewItem.dueDate}</p>
              <p>الحالة: {statusLabels[viewItem.status]}</p>
            </div>
          )}
          {viewItem && viewItem.status !== "collected" && viewItem.status !== "cancelled" && (
            <DialogFooter>
              <Button variant="outline" onClick={() => setRows((p) => p.map((r) => r.id === viewItem.id ? { ...r, status: "bounced" } : r))}>ارتجاع</Button>
              <Button onClick={() => collect(viewItem)}>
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
    </div>
  );
}
