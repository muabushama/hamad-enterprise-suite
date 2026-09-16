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
import { loadPosInvoiceRows, POS_WALK_IN_ID, ensurePosWalkInCustomer } from "@/lib/posInvoicesStorage";
import { getJournalEntries } from "@/lib/journalEntries";
import { StatusBadge } from "@/components/StatusBadge";

export default function PosCustomersPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<Customer[]>(() => {
    ensurePosWalkInCustomer();
    return loadCustomers();
  });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "" });

  useEffect(() => {
    saveCustomers(customers);
  }, [customers]);

  const invoices = useMemo(() => loadPosInvoiceRows(), [customers]);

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
      const total = theirs.reduce((s, inv) => s + (Number(String(inv.amount).replace(/,/g, "")) || 0), 0);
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
    const reservedIds = getJournalEntries()
      .filter((e) => e.partyType === "customer" && e.partyId)
      .map((e) => e.partyId as string);
    const row: Customer = {
      id: nextCustomerId(customers, reservedIds),
      name: form.name.trim(),
      type: "B2C",
      category: "قطاعي",
      phone: form.phone.trim(),
      balance: "0",
      openingBalance: "0",
      status: "active",
      salesperson: "نقطة البيع",
      source: "pos",
    };
    setCustomers([row, ...customers]);
    setOpen(false);
    setForm({ name: "", phone: "" });
    toast.success("تمت إضافة عميل نقطة البيع");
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
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="عملاء نقاط البيع"
        subtitle="عملاء الكاشير والفواتير المسجّلة من نقطة البيع — يمكن إضافتهم سريعاً أثناء البيع"
        actionLabel="عميل POS سريع"
        onAction={() => setOpen(true)}
        onPrint={() => printTable({ title: "عملاء نقاط البيع", columns, data: rows })}
      />
      <Button variant="outline" size="sm" className="-mt-2" onClick={() => navigate("/sales/pos")}>
        فتح نقطة البيع
      </Button>
      <DataTable columns={columns} data={rows} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>عميل نقطة بيع سريع</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>الاسم</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
