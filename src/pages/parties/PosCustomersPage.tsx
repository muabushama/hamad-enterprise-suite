import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  type Customer,
} from "@/lib/customersStorage";
import { loadPosInvoiceRows, POS_WALK_IN_ID, POS_INVOICES_UPDATED_EVENT, markPosWalkInRemoved, posInvoiceAmount } from "@/lib/posInvoicesStorage";
import { getJournalEntries } from "@/lib/journalEntries";
import { StatusBadge } from "@/components/StatusBadge";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Eye, Pencil, Trash2 } from "lucide-react";

export default function PosCustomersPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [deleteItem, setDeleteItem] = useState<Customer | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", email: "" });

  useEffect(() => {
    saveCustomers(customers);
  }, [customers]);

  const [invoiceTick, setInvoiceTick] = useState(0);
  useEffect(() => {
    const refresh = () => setInvoiceTick((t) => t + 1);
    window.addEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
    return () => window.removeEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
  }, []);
  const invoices = useMemo(() => loadPosInvoiceRows(), [customers, invoiceTick]);

  const posIds = useMemo(() => {
    const ids = new Set<string>();
    for (const inv of invoices) {
      if (inv.customerId) ids.add(inv.customerId);
    }
    return ids;
  }, [invoices]);

  const rows = customers
    .filter((c) => c.source === "pos" || posIds.has(c.id))
    .map((c) => {
      const theirs = invoices.filter((inv) => inv.customerId === c.id || inv.customer === c.name);
      const last = theirs[0];
      const total = theirs.reduce((s, inv) => s + posInvoiceAmount(inv), 0);
      return {
        ...c,
        invoicesCount: theirs.length,
        lastInvoice: last?.date || "—",
        salesTotal: total.toLocaleString("ar-EG"),
        kind: c.id === POS_WALK_IN_ID ? "عميل نقدي" : "عميل POS",
      };
    });

  const handleSave = () => {
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error("أدخل الاسم والهاتف");
      return;
    }
    if (editing) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === editing.id
            ? { ...c, name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() }
            : c,
        ),
      );
      setOpen(false);
      setEditing(null);
      toast.success("تم تعديل العميل");
      return;
    }
    const reservedIds = getJournalEntries()
      .filter((e) => e.partyType === "customer" && e.partyId)
      .map((e) => e.partyId as string);
    const row: Customer = {
      id: nextCustomerId(customers, reservedIds),
      name: form.name.trim(),
      type: "B2C",
      category: "قطاعي",
      phone: form.phone.trim(),
      email: form.email.trim(),
      balance: "0",
      openingBalance: "0",
      status: "active",
      salesperson: "نقطة البيع",
      source: "pos",
    };
    setCustomers([row, ...customers]);
    setOpen(false);
    setForm({ name: "", phone: "", email: "" });
    toast.success("تمت إضافة عميل نقطة البيع");
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", phone: "", email: "" });
    setOpen(true);
  };

  const openEdit = (row: Customer) => {
    setEditing(row);
    setForm({ name: row.name, phone: row.phone || "", email: row.email || "" });
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "الكود" },
    { key: "name", label: "الاسم" },
    { key: "kind", label: "النوع" },
    { key: "phone", label: "الهاتف" },
    { key: "invoicesCount", label: "عدد الفواتير" },
    { key: "salesTotal", label: "إجمالي المبيعات" },
    { key: "lastInvoice", label: "آخر فاتورة" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: Customer & { kind?: string }) => (
        <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="عرض" onClick={() => setViewing(row)}>
            <Eye className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="كشف الحساب" onClick={() => navigate(`/parties/customers/${row.id}/ledger`)}>
            كشف
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" title="تعديل" onClick={() => openEdit(row)}>
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" title="حذف" onClick={() => setDeleteItem(row)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="عملاء نقاط البيع"
        subtitle="عملاء الكاشير والفواتير المسجّلة من نقطة البيع — يمكن إضافتهم سريعاً أثناء البيع"
        actionLabel="عميل POS سريع"
        onAction={openCreate}
        onPrint={() => printTable({ title: "عملاء نقاط البيع", columns, data: rows })}
      />
      <Button variant="outline" size="sm" className="-mt-2" onClick={() => navigate("/sales/pos")}>
        فتح نقطة البيع
      </Button>
      <DataTable columns={columns} data={rows} onRowClick={(row) => setViewing(row)} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editing ? "تعديل عميل نقطة البيع" : "عميل نقطة بيع سريع"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>الاسم</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><Label>البريد</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>{editing ? "حفظ التعديل" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!viewing} onOpenChange={(v) => { if (!v) setViewing(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>بيانات العميل</DialogTitle></DialogHeader>
          {viewing ? (
            <div className="space-y-2 text-sm">
              <p><span className="text-muted-foreground">الاسم: </span>{viewing.name}</p>
              <p><span className="text-muted-foreground">الهاتف: </span>{viewing.phone || "—"}</p>
              <p><span className="text-muted-foreground">البريد: </span>{viewing.email || "—"}</p>
              <p><span className="text-muted-foreground">الكود: </span>{viewing.id}</p>
              <Button type="button" onClick={() => navigate(`/parties/customers/${viewing.id}/ledger`)}>كشف الحساب</Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={(v) => { if (!v) setDeleteItem(null); }}
        title="حذف عميل نقطة البيع"
        description={deleteItem ? `حذف «${deleteItem.name}» من قائمة العملاء؟ الفواتير القديمة تبقى في السجل.` : ""}
        onConfirm={() => {
          if (!deleteItem) return;
          if (deleteItem.id === POS_WALK_IN_ID) markPosWalkInRemoved();
          setCustomers((prev) => prev.filter((c) => c.id !== deleteItem.id));
          setDeleteItem(null);
          toast.success("تم حذف العميل");
        }}
      />
    </div>
  );
}
