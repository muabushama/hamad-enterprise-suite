import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Eye, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { SearchableSelect } from "@/components/SearchableSelect";
import { loadCustomers } from "@/lib/customersStorage";
import { createSalesReturnJournal } from "@/lib/journalEntries";
import { applySalesReturnToInvoice } from "@/lib/invoiceOutstanding";
import { loadSalesReturns, saveSalesReturns } from "@/lib/commercialStorage";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import {
  loadSalesInvoiceRows,
  saveSalesInvoiceRows,
  upsertSalesInvoiceDoc,
  type SalesInvoiceRow,
} from "@/lib/salesInvoicesStorage";
import { applySalesReturnStock, reverseSalesReturnStock } from "@/lib/invoiceStockOps";
import { catalogSkuForName } from "@/lib/inventorySync";
import { loadInventory } from "@/lib/inventoryStorage";

type ReturnRow = {
  id: string;
  invoice: string;
  customerId?: string;
  customer: string;
  amount: string;
  date: string;
  reason: string;
  description?: string;
  productName?: string;
  sku?: string;
  qty?: number;
  status: string;
};

const KEY = "erp_sales_returns_rows_v1";
const SEED: ReturnRow[] = [];

function loadRows(): ReturnRow[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      if (isSeedDataDisabled()) return [];
      localStorage.setItem(KEY, JSON.stringify(SEED));
      return SEED;
    }
    const parsed = JSON.parse(raw) as ReturnRow[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : SEED;
  } catch {
    return isSeedDataDisabled() ? [] : SEED;
  }
}

function parseAmount(s: string): number {
  return Number(String(s).replace(/[^\d.]/g, "")) || 0;
}

function findInvLocation(sku: string) {
  const rows = loadInventory([]);
  const hit = rows.find(
    (r) =>
      (r.productCode || r.id).toLowerCase() === sku.toLowerCase() ||
      r.id.toLowerCase() === sku.toLowerCase()
  );
  if (!hit) return {};
  return {
    warehouseId: hit.warehouseCode,
    warehouseName: hit.warehouseName,
    roomName: hit.roomName,
    bayName: hit.bayName,
    columnName: hit.columnName,
    shelfName: hit.shelfName,
  };
}

export default function ReturnsPage() {
  const [returns, setReturns] = useState<ReturnRow[]>(() => loadRows());
  const [open, setOpen] = useState(false);
  const [reviewItem, setReviewItem] = useState<ReturnRow | null>(null);
  const [form, setForm] = useState({
    invoice: "",
    customerId: "",
    customer: "",
    amount: "",
    reason: "عيب صناعة",
    description: "",
    productName: "",
    sku: "",
    qty: "1",
    returnAll: true,
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<ReturnRow | null>(null);

  const customers = loadCustomers();
  const invoices = loadSalesInvoiceRows().filter((i) => !i.isReturn && i.status !== "returned");

  const invoiceOptions = useMemo(
    () =>
      invoices.map((inv) => ({
        value: inv.id,
        label: inv.id,
        hint: `${inv.customer} · ${inv.amount}`,
      })),
    [invoices]
  );

  useEffect(() => {
    if (returns.length > 0) markSystemDataActive();
    localStorage.setItem(KEY, JSON.stringify(returns));
  }, [returns]);

  const onPickInvoice = (invId: string) => {
    const inv = invoices.find((x) => x.id === invId);
    if (!inv) return;
    const firstItem = inv.invoiceItems?.[0];
    setForm((f) => ({
      ...f,
      invoice: inv.id,
      customerId: inv.customerId || f.customerId,
      customer: inv.customer,
      amount: String(inv.subtotal - inv.discount || parseAmount(inv.amount)),
      productName: firstItem?.name || f.productName,
      sku: firstItem?.sku || f.sku,
      qty: firstItem ? String(firstItem.qty) : f.qty,
      returnAll: true,
    }));
  };

  const columns = [
    { key: "id", label: "رقم المرتجع" },
    {
      key: "invoice",
      label: "رقم الفاتورة",
      render: (v: string) => (
        <span className="inline-flex items-center gap-2">
          {v || "—"}
          {v ? <StatusBadge status="returned" /> : null}
        </span>
      ),
    },
    { key: "customer", label: "العميل" },
    { key: "productName", label: "الصنف", render: (v: string) => v || "كل الأصناف" },
    { key: "amount", label: "المبلغ" },
    { key: "reason", label: "السبب" },
    { key: "date", label: "التاريخ" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: ReturnRow) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            onClick={(e) => {
              e.stopPropagation();
              setReviewItem(row);
            }}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteItem(row);
              setDeleteOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  const markInvoiceReturned = (inv: SalesInvoiceRow, returnId: string) => {
    const rows = loadSalesInvoiceRows();
    const next = rows.map((r) =>
      r.id === inv.id
        ? { ...r, isReturn: true, status: "returned", returnId }
        : r
    );
    saveSalesInvoiceRows(next);
    const updated = next.find((r) => r.id === inv.id);
    if (updated) upsertSalesInvoiceDoc(updated);
  };

  const handleSave = () => {
    const customer = customers.find((c) => c.id === form.customerId);
    const amountNum = Number(form.amount);
    if (!customer || !Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error("اختر العميل وأدخل مبلغاً صحيحاً");
      return;
    }
    if (!form.invoice) {
      toast.error("اختر الفاتورة المرتجعة");
      return;
    }
    const inv = loadSalesInvoiceRows().find((x) => x.id === form.invoice);
    if (!inv) {
      toast.error("الفاتورة غير موجودة");
      return;
    }
    if (inv.isReturn || inv.status === "returned") {
      toast.error("هذه الفاتورة مرتجعة بالفعل");
      return;
    }

    const returnItems =
      form.returnAll && inv.invoiceItems?.length
        ? inv.invoiceItems
        : form.productName.trim()
          ? [
              {
                sku: form.sku.trim() || catalogSkuForName(form.productName.trim()),
                name: form.productName.trim(),
                qty: Math.max(1, Number(form.qty) || 1),
                unit: "قطعة",
                price: "0",
                total: String(amountNum),
              },
            ]
          : [];
    // مرتجع لصنف مش موجود في الكتالوج كان بيتسجل مالياً والمخزون يفضل ناقص بدون تنبيه
    const unresolved = returnItems.filter(
      (it) => it.qty > 0 && !(it.sku || catalogSkuForName(it.name) || "").trim()
    );
    if (unresolved.length) {
      toast.error(
        `لا يمكن ربط «${unresolved[0].name}» بصنف في الكتالوج — أضف الصنف أو اكتب كوده قبل تسجيل المرتجع`
      );
      return;
    }

    const id = `RET-${String(returns.length + 1).padStart(3, "0")}-${Date.now().toString().slice(-4)}`;
    let stocked = 0;

    try {
      createSalesReturnJournal({
        returnId: id,
        customer: { id: customer.id, name: customer.name },
        amount: amountNum,
        statement: `مرتجع فاتورة ${form.invoice}`,
      });

      stocked = applySalesReturnStock({
        returnId: id,
        items: returnItems.map((it) => {
          const sku = (it.sku || catalogSkuForName(it.name) || "").trim();
          return {
            sku,
            name: it.name,
            qty: it.qty,
            side: it.side,
            sideKind: it.sideKind,
            ...findInvLocation(sku),
          };
        }),
        note: `مرتجع فاتورة ${form.invoice} — ${customer.name}`,
        date: new Date().toISOString().split("T")[0],
      });

      applySalesReturnToInvoice(inv.id, id, amountNum);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }

    const productLabel =
      form.returnAll && inv.invoiceItems?.length
        ? `كل الأصناف (${inv.invoiceItems.length})`
        : form.productName.trim() || undefined;

    const newRow: ReturnRow = {
      id,
      invoice: form.invoice,
      customerId: customer.id,
      customer: customer.name,
      amount: `${amountNum.toLocaleString("ar-EG")} ج.م`,
      date: new Date().toISOString().split("T")[0],
      reason: form.reason,
      description: form.description.trim(),
      productName: productLabel,
      sku: form.sku || undefined,
      qty: form.returnAll ? inv.items : Math.max(1, Number(form.qty) || 1),
      status: "completed",
    };
    setReturns([newRow, ...returns]);
    const docs = loadSalesReturns();
    saveSalesReturns([
      { id, invoiceId: form.invoice, amount: amountNum, taxIncluded: 0, date: newRow.date },
      ...docs,
    ]);
    toast.success(
      stocked
        ? `تم المرتجع وإرجاع ${stocked} صنف للمخزون — الفاتورة ${form.invoice} معلّمة كمرتجع`
        : "تم تسجيل المرتجع المالي ووسم الفاتورة كمرتجع"
    );
    setOpen(false);
    setForm({
      invoice: "",
      customerId: "",
      customer: "",
      amount: "",
      reason: "عيب صناعة",
      description: "",
      productName: "",
      sku: "",
      qty: "1",
      returnAll: true,
    });
  };

  const openAdd = () => {
    setForm({
      invoice: "",
      customerId: "",
      customer: "",
      amount: "",
      reason: "عيب صناعة",
      description: "",
      productName: "",
      sku: "",
      qty: "1",
      returnAll: true,
    });
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="المرتجعات"
        subtitle="مرتجع الفاتورة يرجع المخزون ويظهر شارة «مرتجع» بجانب الفاتورة في قائمة الفواتير"
        actionLabel="مرتجع جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: "المرتجعات", columns, data: returns })}
      />
      <DataTable columns={columns} data={returns} onRowClick={(row) => setReviewItem(row)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تفاصيل المرتجع - {reviewItem?.id}</DialogTitle>
          </DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "رقم المرتجع", value: reviewItem.id },
                { label: "رقم الفاتورة", value: reviewItem.invoice || "—" },
                { label: "العميل", value: reviewItem.customer },
                { label: "الصنف", value: reviewItem.productName || "—" },
                { label: "الكمية", value: reviewItem.qty ? String(reviewItem.qty) : "—" },
                { label: "المبلغ", value: reviewItem.amount },
                { label: "السبب", value: reviewItem.reason },
                { label: "الوصف", value: reviewItem.description || "—" },
                { label: "التاريخ", value: reviewItem.date },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>مرتجع جديد</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div>
              <Label>الفاتورة</Label>
              <SearchableSelect
                options={invoiceOptions}
                value={form.invoice}
                onChange={onPickInvoice}
                placeholder="اختر فاتورة بيع..."
              />
            </div>
            <div>
              <Label>العميل</Label>
              <SearchableSelect
                options={customers.map((c) => ({ value: c.id, label: c.name, hint: c.phone }))}
                value={form.customerId}
                onChange={(id) => {
                  const c = customers.find((x) => x.id === id);
                  setForm((f) => ({ ...f, customerId: id, customer: c?.name || "" }));
                }}
                placeholder="اختر العميل..."
              />
            </div>
            <div>
              <Label>مبلغ المرتجع</Label>
              <Input
                type="number"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </div>
            <div>
              <Label>السبب</Label>
              <Select value={form.reason} onValueChange={(v) => setForm({ ...form, reason: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["عيب صناعة", "خطأ في الطلب", "تغيير رأي", "أخرى"].map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.returnAll}
                onChange={(e) => setForm({ ...form, returnAll: e.target.checked })}
              />
              إرجاع كل أصناف الفاتورة للمخزن
            </label>
            {!form.returnAll && (
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label>اسم الصنف</Label>
                  <Input
                    value={form.productName}
                    onChange={(e) => setForm({ ...form, productName: e.target.value })}
                  />
                </div>
                <div>
                  <Label>الكود</Label>
                  <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                </div>
                <div>
                  <Label>الكمية المرتجعة</Label>
                  <Input
                    type="number"
                    min={1}
                    value={form.qty}
                    onChange={(e) => setForm({ ...form, qty: e.target.value })}
                  />
                </div>
              </div>
            )}
            <div>
              <Label>الوصف</Label>
              <Input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="تفاصيل إضافية عن المرتجع"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>تسجيل المرتجع</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="حذف سجل المرتجع يعكس الكميات اللي رجعت للمخزون، لكن لا يلغي القيد المحاسبي المرحّل."
        onConfirm={() => {
          if (deleteItem) {
            // الكمية كانت بتفضل في المخزون بعد حذف المرتجع فيبان رصيد أكبر من الحقيقي
            const reversed = reverseSalesReturnStock(deleteItem.id);
            setReturns(returns.filter((item) => item.id !== deleteItem.id));
            if (reversed) toast.success(`تم حذف المرتجع وعكس ${reversed} حركة مخزون`);
          }
          setDeleteOpen(false);
          setDeleteItem(null);
        }}
      />
    </div>
  );
}
