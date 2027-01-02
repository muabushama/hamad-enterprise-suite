import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { PosSaleWorkspace } from "@/components/pos/PosSaleWorkspace";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  type Customer,
} from "@/lib/customersStorage";
import { createSalesInvoiceJournal } from "@/lib/journalEntries";
import {
  loadPendingSales,
  savePendingSales,
  loadSalesInvoiceRows,
  saveSalesInvoiceRows,
  upsertSalesInvoiceDoc,
  type SalesInvoiceRow,
} from "@/lib/salesInvoicesStorage";
import { usePosSaleWorkspace } from "@/hooks/usePosSaleWorkspace";
import { catalogPriceForSaleType, inventorySalePrice } from "@/lib/invoicePricing";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { activeSalesGroupNames } from "@/lib/salesGroupsStorage";
import { listSalesParties } from "@/lib/partyOptions";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import {
  formatMoney,
  linesToStored,
  storedToLines,
} from "@/lib/invoiceFormUtils";

const emptyForm = {
  customerId: "",
  customer: "",
  type: "جملة",
  salesperson: "",
  statement: "",
  branch: "",
  warehouse: "",
};

function repriceLines(lines: InvoiceLine[], saleType: string): InvoiceLine[] {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const inventory = loadInventory(DEFAULT_INVENTORY);
  return lines.map((l) => {
    const cat = catalog.find(
      (p) => p.id === l.sku || p.sku === l.sku || p.warehouseSku === l.sku || p.nameAr === l.name
    );
    if (cat) return { ...l, price: catalogPriceForSaleType(cat, saleType) };
    const inv = inventory.find((i) => i.id === l.sku || i.productCode === l.sku || i.name === l.name);
    if (inv) return { ...l, price: inventorySalePrice(inv) };
    return l;
  });
}

export default function PendingSalesPage() {
  const [pending, setPending] = useState<SalesInvoiceRow[]>(() => loadPendingSales());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<SalesInvoiceRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [deleteItem, setDeleteItem] = useState<SalesInvoiceRow | null>(null);
  const [customers, setCustomers] = useState<Customer[]>(() => listSalesParties());
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", category: "جملة" });

  const saleTypes = activeSalesGroupNames();
  const branchOptions = useMemo(
    () => loadActivityBranches().filter((b) => b.isActive !== false).map((b) => b.name),
    [],
  );
  const warehouseOptions = useMemo(() => loadWarehouses().map((w) => w.name), []);

  const cart = usePosSaleWorkspace({
    saleType: form.type,
    branch: form.branch,
    warehouse: form.warehouse,
    enforceStock: true,
    holdStock: true,
    resetKey: open ? editItem?.id || "new" : "",
    seedLines: editItem ? storedToLines(editItem.invoiceItems) : [],
    seedDiscount: editItem?.discount || 0,
    seedPayment: editItem?.paymentMethod || "cash",
    seedNote: editItem?.statement || "",
  });

  useEffect(() => {
    savePendingSales(pending);
  }, [pending]);

  const columns = [
    { key: "id", label: "رقم المسودة" },
    { key: "customer", label: "العميل" },
    { key: "type", label: "نوع البيع" },
    { key: "items", label: "عدد الأصناف" },
    { key: "amount", label: "الإجمالي (ج.م)" },
    { key: "date", label: "التاريخ" },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: SalesInvoiceRow) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-success" title="تأكيد وتسميع في العميل" onClick={(e) => { e.stopPropagation(); doConfirm(row); }}><CheckCircle2 className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ),
    },
  ];

  const handleSaveDraft = () => {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) { toast.error("اختر العميل"); return; }
    if (!cart.lines.length) { toast.error("أضف أصنافاً إلى السلة"); return; }
    const { subtotal, discount, tax, total } = cart.totals;
    const row: SalesInvoiceRow = {
      id: editItem?.id || `DRAFT-${String(pending.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`,
      customerId: customer.id,
      customer: customer.name,
      type: form.type,
      subtotal,
      discount,
      tax,
      amount: formatMoney(total),
      date: editItem?.date || new Date().toISOString().split("T")[0],
      status: "pending",
      confirmed: false,
      items: fromLines ? cart.lines.length : 1,
      salesperson: form.salesperson || "غير محدد",
      statement: cart.note || form.statement,
      invoiceItems: fromLines ? linesToStored(cart.lines) : undefined,
      paymentMethod: cart.paymentMethod,
      paidAmount: cart.paidTowardInvoice,
      creditAmount: cart.creditAmount,
      branch: form.branch || undefined,
      warehouse: form.warehouse || undefined,
    };
    if (editItem) {
      setPending(pending.map((p) => (p.id === editItem.id ? row : p)));
      toast.success("تم تحديث المسودة");
    } else {
      setPending([row, ...pending]);
      toast.success("تم حفظ المسودة (لم تُسمّع في العميل بعد)");
    }
    setOpen(false);
    setEditItem(null);
    setForm({ ...emptyForm });
  };

  const openEdit = (row: SalesInvoiceRow) => {
    setEditItem(row);
    setForm({
      customerId: row.customerId || "",
      customer: row.customer,
      type: row.type,
      salesperson: row.salesperson,
      statement: row.statement || "",
      branch: row.branch || "",
      warehouse: row.warehouse || "",
    });
    setOpen(true);
  };

  const doConfirm = (row: SalesInvoiceRow) => {
    const newId = row.id.replace("DRAFT", "INV");
    void (async () => {
    try {
      await createSalesInvoiceJournal({
        invoiceId: newId,
        customer: { id: row.customerId!, name: row.customer },
        subtotal: row.subtotal,
        discount: row.discount,
        tax: 0,
        statement: row.statement || `فاتورة بيع ${row.id}`,
      });
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    const confirmed: SalesInvoiceRow = {
      ...row,
      id: newId,
      status: "unpaid",
      confirmed: true,
    };
    const rows = loadSalesInvoiceRows();
    await saveSalesInvoiceRows([confirmed, ...rows]);
    await upsertSalesInvoiceDoc(confirmed);
    setPending(pending.filter((p) => p.id !== row.id));
    toast.success("تم تأكيد الفاتورة وتسميعها — الصرف بعد إذن الصرف");
    })();
  };

  const saveQuickCustomer = () => {
    if (!quickCustomer.name.trim() || !quickCustomer.phone.trim()) {
      toast.error("أدخل اسم العميل والهاتف");
      return;
    }
    const newCustomer: Customer = {
      id: nextCustomerId(customers),
      name: quickCustomer.name.trim(),
      type: "B2C",
      category: quickCustomer.category,
      phone: quickCustomer.phone.trim(),
      balance: "0",
      openingBalance: "0",
      status: "active",
      salesperson: form.salesperson || "غير محدد",
    };
    const next = [newCustomer, ...loadCustomers()];
    saveCustomers(next);
    setCustomers(listSalesParties());
    setForm((f) => ({ ...f, customerId: newCustomer.id, customer: newCustomer.name }));
    setQuickCustomer({ name: "", phone: "", category: "جملة" });
    setQuickCustomerOpen(false);
    toast.success("تمت إضافة العميل واختياره");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="المبيعات المنتظرة / المسودات"
        subtitle="فاتورة كاملة تُحفظ كمسودة ولا تُسمّع في حساب العميل حتى تأكيدها"
        actionLabel="مسودة جديدة"
        onAction={() => { setEditItem(null); setForm({ ...emptyForm }); setOpen(true); }}
        onPrint={() => printTable({ title: "المبيعات المنتظرة", columns, data: pending })}
      />
      <DataTable columns={columns} data={pending} onRowClick={openEdit} />

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); } }}>
        <DialogContent className="max-h-[94vh] w-full max-w-[96vw] overflow-y-auto sm:max-w-6xl">
          <DialogHeader><DialogTitle>{editItem ? "تعديل المسودة" : "مسودة بيع جديدة"}</DialogTitle></DialogHeader>
          <PosSaleWorkspace
            cart={cart}
            branch={form.branch}
            onBranchChange={(v) => setForm({ ...form, branch: v })}
            warehouse={form.warehouse}
            onWarehouseChange={(v) => setForm({ ...form, warehouse: v })}
            saleType={form.type}
            onSaleTypeChange={(v) => {
              setForm({ ...form, type: v });
              if (cart.lines.length) cart.setLines(repriceLines(cart.lines, v));
            }}
            saleTypes={saleTypes.length ? saleTypes : ["جملة", "نصف جملة", "جملة الجملة", "قطاعي", "ورش"]}
            branchOptions={branchOptions}
            warehouseOptions={warehouseOptions}
            customers={customers}
            customerId={form.customerId}
            onCustomerChange={(v) => {
              const c = customers.find((x) => x.id === v);
              setForm({ ...form, customerId: v, customer: c?.name || "" });
            }}
            onQuickAddCustomer={() => setQuickCustomerOpen(true)}
            salesperson={form.salesperson}
            onSalespersonChange={(v) => setForm({ ...form, salesperson: v })}
            footer={
              <Button className="h-12 w-full" onClick={handleSaveDraft} disabled={!cart.lines.length}>
                {editItem ? "حفظ التعديلات" : "حفظ كمسودة"}
              </Button>
            }
          />
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إضافة عميل سريع</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>اسم العميل</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={saveQuickCustomer}>حفظ واختيار العميل</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={(o) => { if (!o) setDeleteItem(null); }}
        title="حذف المسودة"
        description="هل تريد حذف هذه المسودة؟"
        onConfirm={() => { if (deleteItem) setPending(pending.filter((p) => p.id !== deleteItem.id)); setDeleteItem(null); }}
      />
    </div>
  );
}
