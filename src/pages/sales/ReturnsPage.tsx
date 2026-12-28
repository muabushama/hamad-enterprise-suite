import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
} from "@/lib/salesInvoicesStorage";
import { applySalesReturnStock, reverseSalesReturnStock } from "@/lib/invoiceStockOps";
import { catalogSkuForName } from "@/lib/inventorySync";
import { loadInventory } from "@/lib/inventoryStorage";
import { loadCatalog, catalogUnitCost, resolveSaleUnits, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { resolvePiecesPerUnit } from "@/lib/unitPricing";
import { parseAmount as parseMoney } from "@/lib/invoiceFormUtils";

type ReturnLine = {
  sku?: string;
  name: string;
  qty: number;
  unit?: string;
  salePrice: number;
  costPrice: number;
  side?: "a" | "b" | "pair";
  sideKind?: string;
};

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
  /** good = يرجع للمخزون بسعر البيع، damaged = مرتجعات تالف بسعر الشراء */
  kind?: "good" | "damaged";
  lines?: ReturnLine[];
};

type DraftLine = {
  key: string;
  sku: string;
  name: string;
  unit: string;
  soldQty: number;
  already: number;
  qty: string;
  selected: boolean;
  damaged: boolean;
  salePrice: number;
  costPrice: number;
  side?: "a" | "b" | "pair";
  sideKind?: string;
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
  return parseMoney(s);
}

function unitPurchasePrice(sku: string | undefined, unit: string, storedCost?: number): number {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const cat = catalog.find(
    (p) =>
      (sku && (p.sku === sku || p.warehouseSku === sku || p.id === sku)) ||
      p.supplierCodes?.includes(sku || "")
  );
  const perPiece = storedCost && storedCost > 0 ? storedCost : cat ? catalogUnitCost(cat) : 0;
  const pieces = cat ? Math.max(1, resolvePiecesPerUnit(unit, resolveSaleUnits(cat))) : 1;
  return Math.round(perPiece * pieces * 1000) / 1000;
}

function alreadyReturned(rows: ReturnRow[], invoiceId: string, sku: string, name: string): number {
  return rows
    .filter((row) => row.invoice === invoiceId)
    .reduce((sum, row) => {
      const lines = row.lines?.length
        ? row.lines
        : row.productName && row.productName !== "كل الأصناف"
          ? [{ sku: row.sku, name: row.productName, qty: row.qty || 0, salePrice: 0, costPrice: 0 }]
          : [];
      return (
        sum +
        lines
          .filter((line) => (sku && line.sku === sku) || line.name === name)
          .reduce((s, line) => s + (Number(line.qty) || 0), 0)
      );
    }, 0);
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
  const [tab, setTab] = useState<"good" | "damaged">("good");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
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
    const lines: DraftLine[] = (inv.invoiceItems || []).map((item, index) => {
      const sku = item.sku || "";
      const already = alreadyReturned(returns, inv.id, sku, item.name);
      const left = Math.max(0, item.qty - already);
      return {
        key: `${sku || item.name}-${index}`,
        sku,
        name: item.name,
        unit: item.unit || "قطعة",
        soldQty: item.qty,
        already,
        qty: left > 0 ? String(left) : "0",
        selected: left > 0,
        damaged: false,
        salePrice: parseMoney(item.price),
        costPrice: unitPurchasePrice(sku, item.unit || "قطعة", item.costPrice),
        side: item.side,
        sideKind: item.sideKind,
      };
    });
    setDraftLines(lines);
    setForm((f) => ({
      ...f,
      invoice: inv.id,
      customerId: inv.customerId || f.customerId,
      customer: inv.customer,
      amount: "",
      productName: "",
      sku: "",
      qty: "1",
    }));
  };

  const selectedDraft = draftLines.filter((line) => line.selected && Number(line.qty) > 0);
  const goodTotal = selectedDraft
    .filter((line) => !line.damaged)
    .reduce((sum, line) => sum + Number(line.qty) * line.salePrice, 0);
  const damagedTotal = selectedDraft
    .filter((line) => line.damaged)
    .reduce((sum, line) => sum + Number(line.qty) * line.costPrice, 0);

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
    { key: "productName", label: "الصنف", render: (v: string) => v || "—" },
    {
      key: "kind",
      label: "النوع",
      render: (v: string) => (v === "damaged" ? "تالف · سعر الشراء" : "عادي · سعر البيع"),
    },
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

  const handleSave = () => {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) {
      toast.error("اختر العميل");
      return;
    }
    if (!form.invoice) {
      toast.error("اختر فاتورة البيع");
      return;
    }
    const inv = loadSalesInvoiceRows().find((x) => x.id === form.invoice);
    if (!inv) {
      toast.error("الفاتورة غير موجودة");
      return;
    }
    if (inv.isReturn || inv.status === "returned") {
      toast.error("هذه الفاتورة مرتجعة بالكامل");
      return;
    }
    const picked = draftLines.filter((line) => line.selected);
    if (!picked.length) {
      toast.error("اختَر منتجاً واحداً على الأقل من الفاتورة");
      return;
    }
    for (const line of picked) {
      const qty = Number(line.qty);
      const left = line.soldQty - line.already;
      if (!Number.isFinite(qty) || qty <= 0 || qty > left + 0.001) {
        toast.error(`كمية «${line.name}» أكبر من المتبقي للمرتجع (${left})`);
        return;
      }
      if (line.damaged && line.costPrice <= 0) {
        toast.error(`«${line.name}» ليس له سعر شراء — سجّله على المنتج قبل مرتجع التالف`);
        return;
      }
    }
    const unresolved = picked.filter((line) => !(line.sku || catalogSkuForName(line.name) || "").trim());
    if (unresolved.length) {
      toast.error(`لا يمكن ربط «${unresolved[0].name}» بصنف في الكتالوج`);
      return;
    }

    const good = picked.filter((line) => !line.damaged);
    const damaged = picked.filter((line) => line.damaged);
    const goodAmount = good.reduce((sum, line) => sum + Number(line.qty) * line.salePrice, 0);
    const damagedAmount = damaged.reduce((sum, line) => sum + Number(line.qty) * line.costPrice, 0);
    if (goodAmount <= 0 && damagedAmount <= 0) {
      toast.error("مبلغ المرتجع صفر");
      return;
    }

    const stamp = Date.now().toString().slice(-4);
    const date = new Date().toISOString().split("T")[0];
    const created: ReturnRow[] = [];
    let stocked = 0;

    const toReturnLine = (line: DraftLine): ReturnLine => ({
      sku: (line.sku || catalogSkuForName(line.name) || "").trim(),
      name: line.name,
      qty: Number(line.qty),
      unit: line.unit,
      salePrice: line.salePrice,
      costPrice: line.costPrice,
      side: line.side,
      sideKind: line.sideKind,
    });

    try {
      if (good.length) {
        const id = `RET-${stamp}`;
        createSalesReturnJournal({
          returnId: id,
          customer: { id: customer.id, name: customer.name },
          amount: goodAmount,
          statement: `مرتجع فاتورة ${form.invoice}`,
        });
        stocked = applySalesReturnStock({
          returnId: id,
          items: good.map((line) => {
            const sku = (line.sku || catalogSkuForName(line.name) || "").trim();
            return {
              sku,
              name: line.name,
              qty: Number(line.qty),
              side: line.side,
              sideKind: line.sideKind,
              ...findInvLocation(sku),
            };
          }),
          note: `مرتجع فاتورة ${form.invoice} — ${customer.name}`,
          date,
        });
        created.push({
          id,
          invoice: form.invoice,
          customerId: customer.id,
          customer: customer.name,
          amount: `${Math.round(goodAmount).toLocaleString("ar-EG")} ج.م`,
          date,
          reason: form.reason,
          description: form.description.trim(),
          productName: good.map((line) => line.name).join("، "),
          qty: good.reduce((sum, line) => sum + Number(line.qty), 0),
          status: "completed",
          kind: "good",
          lines: good.map(toReturnLine),
        });
      }
      if (damaged.length) {
        const id = `RET-DMG-${stamp}`;
        createSalesReturnJournal({
          returnId: id,
          customer: { id: customer.id, name: customer.name },
          amount: damagedAmount,
          statement: `مرتجع تالف بسعر الشراء — فاتورة ${form.invoice}`,
          label: "مرتجع تالف بسعر الشراء",
        });
        created.push({
          id,
          invoice: form.invoice,
          customerId: customer.id,
          customer: customer.name,
          amount: `${Math.round(damagedAmount).toLocaleString("ar-EG")} ج.م`,
          date,
          reason: "تالف",
          description: form.description.trim(),
          productName: damaged.map((line) => line.name).join("، "),
          qty: damaged.reduce((sum, line) => sum + Number(line.qty), 0),
          status: "completed",
          kind: "damaged",
          lines: damaged.map(toReturnLine),
        });
      }
      applySalesReturnToInvoice(inv.id, created[0]?.id || "", goodAmount + damagedAmount);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }

    setReturns([...created, ...returns]);
    const docs = loadSalesReturns();
    saveSalesReturns([
      ...created.map((row) => ({
        id: row.id,
        invoiceId: form.invoice,
        amount: parseAmount(row.amount),
        taxIncluded: 0,
        date: row.date,
      })),
      ...docs,
    ]);
    toast.success(
      damaged.length
        ? `تم تسجيل المرتجع. التالف ${Math.round(damagedAmount).toLocaleString("ar-EG")} ج.م بسعر الشراء ولن يرجع لمخزون البيع`
        : stocked
          ? `تم المرتجع وإرجاع ${stocked} صنف لمخزون البيع`
          : "تم تسجيل المرتجع"
    );
    if (damaged.length) setTab("damaged");
    setOpen(false);
    setDraftLines([]);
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
    });
  };

  const openAdd = () => {
    setDraftLines([]);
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
    });
    setOpen(true);
  };

  const visibleReturns = returns.filter((row) => (tab === "damaged" ? row.kind === "damaged" : row.kind !== "damaged"));

  return (
    <div className="space-y-6">
      <PageHeader
        title="المرتجعات"
        subtitle="اختَر فاتورة بيع ثم المنتجات. السليم يرجع للمخزون بسعر البيع، والتالف يذهب لقسم مرتجعات تالف ويُقيَّد بسعر الشراء"
        actionLabel="مرتجع جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: tab === "damaged" ? "مرتجعات تالف" : "المرتجعات", columns, data: visibleReturns })}
      />
      <div className="flex gap-2">
        <Button type="button" variant={tab === "good" ? "default" : "outline"} onClick={() => setTab("good")}>
          مرتجعات عادي
        </Button>
        <Button type="button" variant={tab === "damaged" ? "default" : "outline"} onClick={() => setTab("damaged")}>
          مرتجعات تالف
        </Button>
      </div>
      <DataTable columns={columns} data={visibleReturns} onRowClick={(row) => setReviewItem(row)} />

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
                { label: "النوع", value: reviewItem.kind === "damaged" ? "مرتجع تالف بسعر الشراء" : "مرتجع عادي بسعر البيع" },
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
            <div className="rounded-md border p-3 space-y-2">
              <Label>منتجات الفاتورة</Label>
              {!form.invoice ? (
                <p className="text-xs text-muted-foreground">اختَر فاتورة البيع أولاً.</p>
              ) : draftLines.length === 0 ? (
                <p className="text-xs text-muted-foreground">الفاتورة ليس بها أصناف محفوظة.</p>
              ) : (
                draftLines.map((line) => {
                  const left = Math.max(0, line.soldQty - line.already);
                  return (
                    <div key={line.key} className="rounded-md border bg-muted/20 p-2 space-y-2">
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <Checkbox
                          checked={line.selected}
                          disabled={left <= 0}
                          onCheckedChange={(v) =>
                            setDraftLines((rows) =>
                              rows.map((row) => (row.key === line.key ? { ...row, selected: !!v } : row))
                            )
                          }
                        />
                        {line.name}
                        <span className="text-xs text-muted-foreground">
                          مباع {line.soldQty} {line.unit}
                          {line.already ? ` · مرتجع سابقاً ${line.already}` : ""}
                          {left <= 0 ? " · اكتمل" : ` · متبقي ${left}`}
                        </span>
                      </label>
                      {line.selected && left > 0 ? (
                        <div className="grid sm:grid-cols-3 gap-2">
                          <div>
                            <Label className="text-xs">الكمية المرتجعة</Label>
                            <Input
                              type="number"
                              min={1}
                              max={left}
                              value={line.qty}
                              onChange={(e) =>
                                setDraftLines((rows) =>
                                  rows.map((row) => (row.key === line.key ? { ...row, qty: e.target.value } : row))
                                )
                              }
                            />
                          </div>
                          <div className="text-xs text-muted-foreground pt-5">
                            بيع {line.salePrice.toLocaleString("ar-EG")} · شراء {line.costPrice.toLocaleString("ar-EG")}
                          </div>
                          <label className="flex items-center gap-2 text-sm pt-5">
                            <Checkbox
                              checked={line.damaged}
                              onCheckedChange={(v) =>
                                setDraftLines((rows) =>
                                  rows.map((row) => (row.key === line.key ? { ...row, damaged: !!v } : row))
                                )
                              }
                            />
                            تالف
                          </label>
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
              <p className="text-xs text-muted-foreground">
                عادي بسعر البيع: <strong>{Math.round(goodTotal).toLocaleString("ar-EG")} ج.م</strong>
                {" · "}
                تالف بسعر الشراء: <strong>{Math.round(damagedTotal).toLocaleString("ar-EG")} ج.م</strong>
              </p>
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
        description="حذف سجل المرتجع العادي يعكس الكميات اللي رجعت لمخزون البيع. مرتجع التالف لا يغيّر مخزون البيع. القيد المحاسبي المرحّل لا يُلغى من هنا."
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
