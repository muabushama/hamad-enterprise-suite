import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InvoiceLinesSection, getInvoiceTotalsFromLines } from "@/components/InvoiceLinesSection";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  type Customer,
} from "@/lib/customersStorage";
import { SearchableSelect } from "@/components/SearchableSelect";
import { createSalesInvoiceJournal, voidInvoiceWithRelatedPayments } from "@/lib/journalEntries";
import { applySalesInvoiceStock, assertSalesStockAvailable } from "@/lib/invoiceStockOps";
import {
  loadPendingSales,
  savePendingSales,
  loadSalesInvoiceRows,
  saveSalesInvoiceRows,
  upsertSalesInvoiceDoc,
  type SalesInvoiceRow,
} from "@/lib/salesInvoicesStorage";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import { catalogPriceForSaleType, inventorySalePrice } from "@/lib/invoicePricing";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import {
  formatMoney,
  linesToStored,
  storedToLines,
} from "@/lib/invoiceFormUtils";

const emptyForm = { customerId: "", customer: "", type: "جملة", amount: "", salesperson: "", statement: "" };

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
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [deleteItem, setDeleteItem] = useState<SalesInvoiceRow | null>(null);
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", category: "جملة" });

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
    const fromLines = lines.length > 0;
    const { subtotal, discount, tax, total } = getInvoiceTotalsFromLines(lines, form.amount);
    if (!subtotal) { toast.error("أضف أصنافاً أو أدخل مبلغ الفاتورة"); return; }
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
      items: fromLines ? lines.length : 1,
      salesperson: form.salesperson || "غير محدد",
      statement: form.statement,
      invoiceItems: fromLines ? linesToStored(lines) : undefined,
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
    setLines([]);
    setForm({ ...emptyForm });
  };

  const openEdit = (row: SalesInvoiceRow) => {
    setEditItem(row);
    setForm({
      customerId: row.customerId || "",
      customer: row.customer,
      type: row.type,
      amount: String(row.subtotal || 0),
      salesperson: row.salesperson,
      statement: row.statement || "",
    });
    setLines(storedToLines(row.invoiceItems));
    setOpen(true);
  };

  const doConfirm = (row: SalesInvoiceRow) => {
    const newId = row.id.replace("DRAFT", "INV");
    const items = row.invoiceItems || [];
    let dispensed = 0;
    try {
      assertSalesStockAvailable(items);
      createSalesInvoiceJournal({
        invoiceId: newId,
        customer: { id: row.customerId!, name: row.customer },
        subtotal: row.subtotal,
        discount: row.discount,
        tax: 0,
        statement: row.statement || `فاتورة بيع ${row.id}`,
      });
      try {
        dispensed = applySalesInvoiceStock({
          invoiceId: newId,
          items,
          note: row.customer,
          date: row.date,
        }).deducted;
      } catch (stockErr) {
        voidInvoiceWithRelatedPayments(newId, "sales");
        throw stockErr;
      }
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
    saveSalesInvoiceRows([confirmed, ...rows]);
    upsertSalesInvoiceDoc(confirmed);
    setPending(pending.filter((p) => p.id !== row.id));
    toast.success(
      dispensed
        ? `تم تأكيد الفاتورة وتسميعها وصرف ${dispensed} صنف من المخزون`
        : "تم تأكيد الفاتورة وتسميعها في حساب العميل"
    );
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
    const next = [newCustomer, ...customers];
    setCustomers(next);
    saveCustomers(next);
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
        onAction={() => { setEditItem(null); setForm({ ...emptyForm }); setLines([]); setOpen(true); }}
        onPrint={() => printTable({ title: "المبيعات المنتظرة", columns, data: pending })}
      />
      <DataTable columns={columns} data={pending} onRowClick={openEdit} />

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); setLines([]); } }}>
        <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل المسودة" : "مسودة بيع جديدة"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label>العميل</Label>
                <SearchableSelect
                  value={form.customerId}
                  onChange={(v) => {
                    const c = customers.find((x) => x.id === v);
                    setForm({ ...form, customerId: v, customer: c?.name || "" });
                  }}
                  options={customers.map((c) => ({
                    value: c.id,
                    label: c.name,
                    hint: `${c.phone || ""}${c.category ? ` · ${c.category}` : ""}`,
                  }))}
                  placeholder="اختر العميل"
                  emptyText="لا يوجد عميل مطابق"
                  onQuickAdd={() => setQuickCustomerOpen(true)}
                  quickAddLabel="إضافة عميل سريع"
                />
              </div>
              <div>
                <Label>نوع البيع</Label>
                <Select value={form.type} onValueChange={(v) => { setForm({ ...form, type: v }); if (lines.length) setLines(repriceLines(lines, v)); }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="جملة">جملة</SelectItem>
                    <SelectItem value="نصف جملة">نصف جملة</SelectItem>
                    <SelectItem value="جملة الجملة">جملة الجملة</SelectItem>
                    <SelectItem value="قطاعي">قطاعي</SelectItem>
                    <SelectItem value="ورش">الورش</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>البائع</Label><Input value={form.salesperson} onChange={(e) => setForm({ ...form, salesperson: e.target.value })} /></div>
            <InvoiceLinesSection
              saleType={form.type}
              lines={lines}
              onLinesChange={setLines}
              fallbackAmount={form.amount}
              onFallbackAmountChange={(v) => setForm({ ...form, amount: v })}
              customerId={form.customerId}
              customerName={form.customer}
              enforceStock
            />
            <div><Label>بيان</Label><Input value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSaveDraft}>{editItem ? "حفظ التعديلات" : "حفظ كمسودة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إضافة عميل سريع</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>اسم العميل</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={saveQuickCustomer}>حفظ واختيار</Button></DialogFooter>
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
