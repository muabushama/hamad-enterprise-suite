import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InvoiceLinesSection, getInvoiceTotalsFromLines } from "@/components/InvoiceLinesSection";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  type Customer,
} from "@/lib/customersStorage";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import type { StoredInvoiceItem } from "@/lib/salesInvoicesStorage";
import { catalogPriceForSaleType, inventorySalePrice } from "@/lib/invoicePricing";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import {
  formatMoney,
  linesToStored,
  storedToLines,
  parseAmount,
} from "@/lib/invoiceFormUtils";

type QuoteRow = {
  id: string;
  customerId?: string;
  customer: string;
  type: string;
  subtotal: number;
  discount: number;
  tax: number;
  amount: string;
  date: string;
  validUntil: string;
  status: string;
  salesperson?: string;
  statement?: string;
  invoiceItems?: StoredInvoiceItem[];
  items: number;
};

const initialQuotes: QuoteRow[] = [];

const emptyForm = {
  customerId: "",
  customer: "",
  type: "جملة",
  amount: "",
  validUntil: "",
  salesperson: "",
  statement: "",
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

export default function QuotesPage() {
  const [quotes, setQuotes] = usePersistentRows<QuoteRow>("erp_quotes_v1", initialQuotes);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<QuoteRow | null>(null);
  const [reviewItem, setReviewItem] = useState<QuoteRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<QuoteRow | null>(null);
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", category: "جملة" });

  const openEdit = (row: QuoteRow) => {
    setEditItem(row);
    setForm({
      customerId: row.customerId || "",
      customer: row.customer,
      type: row.type || "جملة",
      amount: String(row.subtotal || parseAmount(row.amount)),
      validUntil: row.validUntil,
      salesperson: row.salesperson || "",
      statement: row.statement || "",
    });
    setLines(storedToLines(row.invoiceItems));
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "رقم العرض" },
    { key: "customer", label: "العميل" },
    { key: "type", label: "نوع البيع" },
    { key: "items", label: "عدد الأصناف" },
    { key: "amount", label: "الإجمالي" },
    { key: "date", label: "التاريخ" },
    { key: "validUntil", label: "صالح حتى" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: QuoteRow) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = () => {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) { toast.error("اختر العميل"); return; }
    const fromLines = lines.length > 0;
    const { subtotal, discount, tax, total } = getInvoiceTotalsFromLines(lines, form.amount);
    if (!subtotal) { toast.error("أضف أصنافاً أو أدخل مبلغ العرض"); return; }
    const validUntil = form.validUntil || new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0];
    const payload: QuoteRow = {
      id: editItem?.id || `Q-${String(quotes.length + 1).padStart(3, "0")}`,
      customerId: customer.id,
      customer: customer.name,
      type: form.type,
      subtotal,
      discount,
      tax,
      amount: `${formatMoney(total)} ج.م`,
      date: editItem?.date || new Date().toISOString().split("T")[0],
      validUntil,
      status: editItem?.status || "pending",
      salesperson: form.salesperson,
      statement: form.statement,
      invoiceItems: fromLines ? linesToStored(lines) : undefined,
      items: fromLines ? lines.length : 1,
    };
    if (editItem) {
      setQuotes(quotes.map((q) => (q.id === editItem.id ? payload : q)));
      toast.success("تم تعديل عرض السعر");
    } else {
      setQuotes([payload, ...quotes]);
      toast.success("تم إضافة عرض السعر");
    }
    setOpen(false);
    setEditItem(null);
    setLines([]);
    setForm({ ...emptyForm });
  };

  const openAdd = () => {
    setEditItem(null);
    setForm({ ...emptyForm });
    setLines([]);
    setOpen(true);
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
    toast.success("تمت إضافة العميل");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="عروض الأسعار" subtitle="عرض سعر كامل بأصناف وأسعار — لا يُسمّع في حساب العميل" actionLabel="عرض سعر جديد" onAction={openAdd} onPrint={() => printTable({ title: "عروض الأسعار", columns, data: quotes })} />
      <DataTable columns={columns} data={quotes} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تفاصيل عرض السعر - {reviewItem?.id}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم العرض", value: reviewItem.id },
                { label: "العميل", value: reviewItem.customer },
                { label: "نوع البيع", value: reviewItem.type },
                { label: "الإجمالي", value: reviewItem.amount },
                { label: "التاريخ", value: reviewItem.date },
                { label: "صالح حتى", value: reviewItem.validUntil },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              {reviewItem.invoiceItems?.length ? (
                <div className="pt-2">
                  <p className="text-sm font-medium mb-2">الأصناف</p>
                  <div className="space-y-1 text-sm">
                    {reviewItem.invoiceItems.map((it, i) => (
                      <div key={i} className="flex justify-between border-b border-border/30 py-1">
                        <span>{it.name} × {it.qty} {it.unit}</span>
                        <span>{it.total} ج.م</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); setLines([]); } }}>
        <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل عرض السعر" : "عرض سعر جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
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
                    hint: c.phone || "",
                  }))}
                  placeholder="اختر العميل"
                  emptyText="لا يوجد عميل"
                  onQuickAdd={() => setQuickCustomerOpen(true)}
                  quickAddLabel="إضافة عميل"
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label>البائع</Label><Input value={form.salesperson} onChange={(e) => setForm({ ...form, salesperson: e.target.value })} /></div>
              <div><Label>صالح حتى</Label><Input type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} /></div>
            </div>
            <InvoiceLinesSection
              saleType={form.type}
              lines={lines}
              onLinesChange={setLines}
              fallbackAmount={form.amount}
              onFallbackAmountChange={(v) => setForm({ ...form, amount: v })}
              customerId={form.customerId}
              customerName={form.customer}
            />
            <div><Label>بيان</Label><Input value={form.statement} onChange={(e) => setForm({ ...form, statement: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة العرض"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>إضافة عميل</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>الاسم</Label><Input value={quickCustomer.name} onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })} /></div>
            <div><Label>الهاتف</Label><Input value={quickCustomer.phone} onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })} /></div>
          </div>
          <DialogFooter><Button onClick={saveQuickCustomer}>حفظ</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setQuotes(quotes.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
