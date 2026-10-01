import { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Edit, Trash2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { SearchableSelect } from "@/components/SearchableSelect";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadReceipts,
  saveReceipts,
  DEFAULT_RECEIPTS,
  type ReceiptRow,
} from "@/lib/receiptsStorage";
import { DEFAULT_COLUMN_NAME } from "@/lib/warehouses";
import { loadPurchaseInvoiceRows, savePurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { receiveStock, getMovementsByRef } from "@/lib/stockMovementsStorage";
import { applyPurchaseInvoiceStock } from "@/lib/invoiceStockOps";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { findPostedJournal, repostPurchaseInvoiceJournal } from "@/lib/journalEntries";
import { getExchangeRate, toEGP } from "@/lib/currencyRatesStorage";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  catalogUnitCost,
  resolveSupplierLinks,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { resolveProductSku } from "@/lib/inventorySync";

function emptyForm() {
  return {
    supplier: "",
    countryOfOrigin: "",
    serialRef: "",
    purchaseInvoiceRef: "",
    productId: "",
    productName: "",
    warehouseName: "",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    items: "",
    qty: "",
    receivedBy: "",
    warehouseManager: "",
  };
}

function findPurchaseInvoiceForProduct(product: CatalogProduct): string {
  const sku = resolveProductSku(product);
  const codes = new Set(
    [sku, product.sku, product.warehouseSku, product.id, ...(product.barcodes || [])]
      .map((c) => String(c || "").trim())
      .filter(Boolean)
  );
  const invoices = loadPurchaseInvoiceRows();
  for (const po of invoices) {
    for (const it of po.items || []) {
      const hit =
        (it.sku && codes.has(it.sku)) ||
        (it.productId && it.productId === product.id) ||
        (it.name && it.name === product.nameAr);
      if (hit) return po.id;
    }
  }
  return "";
}

function prefillFromProduct(
  product: CatalogProduct,
  warehouseStructure: ReturnType<typeof useWarehouseStructure>
) {
  const links = resolveSupplierLinks(product);
  const primary = links.find((l) => l.primary) || links[0];
  const suppliers = loadSuppliers();
  const supplier =
    primary?.supplierName ||
    suppliers.find((s) => s.id === primary?.supplierId)?.name ||
    "";
  const invoiceRef = findPurchaseInvoiceForProduct(product);
  const po = invoiceRef ? loadPurchaseInvoiceRows().find((p) => p.id === invoiceRef) : undefined;
  const qty = Math.max(1, Number(product.openingQty) || 1);
  const w = warehouseStructure[0];
  const manager = w?.managerName ?? "";
  return {
    supplier: po?.supplier || supplier,
    countryOfOrigin: product.originCountry || "",
    serialRef: product.sku || product.warehouseSku || product.barcodes?.[0] || "",
    purchaseInvoiceRef: invoiceRef,
    productId: product.id,
    productName: product.nameAr,
    // المخزن فقط — الموقع يبقى «غير محدد» حتى التسكين
    warehouseName: w?.name ?? "",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    items: "1",
    qty: String(qty),
    receivedBy: manager || "استلام منتج",
    warehouseManager: manager,
  };
}

export default function ReceiptsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const warehouseStructure = useWarehouseStructure();
  const fromInvoiceOpened = useRef(false);
  const fromProductOpened = useRef(false);
  const suppliers = useMemo(() => loadSuppliers(), []);
  const purchaseInvoices = useMemo(() => loadPurchaseInvoiceRows(), []);
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() =>
    loadReceipts(DEFAULT_RECEIPTS)
  );
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<ReceiptRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<ReceiptRow | null>(null);

  useEffect(() => {
    saveReceipts(receipts);
  }, [receipts]);

  useEffect(() => {
    const inv = searchParams.get("fromInvoice");
    if (!inv || !warehouseStructure.length || fromInvoiceOpened.current) return;
    fromInvoiceOpened.current = true;
    const po = loadPurchaseInvoiceRows().find((p) => p.id === inv);
    const w = warehouseStructure[0];
    const manager = w?.managerName ?? "";
    const lineQty = (po?.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    setEditItem(null);
    setForm({
      ...emptyForm(),
      supplier: po?.supplier || "",
      countryOfOrigin: "",
      serialRef: "",
      purchaseInvoiceRef: inv,
      warehouseName: w?.name ?? "",
      roomName: "",
      bayName: "",
      columnName: "",
      shelfName: "",
      items: String(po?.items?.length || ""),
      qty: String(lineQty || ""),
      receivedBy: manager || "",
      warehouseManager: manager,
    });
    setOpen(true);
  }, [searchParams, warehouseStructure]);

  useEffect(() => {
    const pid = searchParams.get("productId");
    if (!pid || !warehouseStructure.length || fromProductOpened.current) return;
    fromProductOpened.current = true;
    const product = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === pid);
    if (!product) return;
    setEditItem(null);
    setForm(prefillFromProduct(product, warehouseStructure));
    setOpen(true);
    toast.success(`تم تعبئة إذن الاستلام من بيانات «${product.nameAr}»`);
  }, [searchParams, warehouseStructure]);

  const wh = warehouseStructure.find((w) => w.name === form.warehouseName);
  const room = wh?.rooms.find((r) => r.name === form.roomName);
  const bay = room?.bays.find((b) => b.name === form.bayName);
  const columnObj =
    bay?.columns.find((c) => c.name === form.columnName) ?? bay?.columns[0];

  const openEdit = (row: ReceiptRow) => {
    setEditItem(row);
    setForm({
      supplier: row.supplier,
      countryOfOrigin: row.countryOfOrigin,
      serialRef: row.serialRef,
      purchaseInvoiceRef: row.purchaseInvoiceRef ?? "",
      productId: row.productId ?? "",
      productName: row.productName ?? "",
      warehouseName: row.warehouseName,
      roomName: row.roomName,
      bayName: row.bayName,
      columnName: row.columnName || DEFAULT_COLUMN_NAME,
      shelfName: row.shelfName,
      items: String(row.items),
      qty: String(row.qty ?? row.items ?? ""),
      receivedBy: row.receivedBy,
      warehouseManager: row.warehouseManager,
    });
    setOpen(true);
  };

  const confirmReceipt = (row: ReceiptRow) => {
    if (row.status === "completed") {
      toast.info("إذن الاستلام معتمد بالفعل");
      return;
    }
    let stocked = 0;
    if (row.purchaseInvoiceRef?.trim()) {
      const po = loadPurchaseInvoiceRows().find((p) => p.id === row.purchaseInvoiceRef?.trim());
      if (!po) {
        toast.error(`فاتورة الشراء ${row.purchaseInvoiceRef} غير موجودة`);
        return;
      }
      const alreadyStocked = getMovementsByRef(po.id, "purchase_invoice").length > 0 || po.confirmed;
      if (!alreadyStocked) {
        try {
          stocked = applyPurchaseInvoiceStock({
            invoiceId: po.id,
            items: (po.items || []).map((it) => ({
              ...it,
              warehouseName: row.warehouseName || it.warehouseName,
              bayName: row.bayName || it.bayName,
              shelfName: row.shelfName || it.shelfName,
            })),
            note: `استلام ${row.id}`,
            date: row.date,
          });
        } catch (err) {
          toast.error((err as Error).message);
          return;
        }
        const allPo = loadPurchaseInvoiceRows();
        savePurchaseInvoiceRows(
          allPo.map((p) => (p.id === po.id ? { ...p, confirmed: true } : p))
        );
      }
      const poSupplier =
        loadSuppliers().find((s) => s.id === po.supplierId) ||
        loadSuppliers().find((s) => s.name === po.supplier);
      if (poSupplier && !findPostedJournal(po.id, "purchase_invoice")) {
        const discount = Number(po.discountEGP) || Number(po.discount) || 0;
        repostPurchaseInvoiceJournal({
          invoiceId: po.id,
          supplier: { id: poSupplier.id, name: poSupplier.name },
          subtotal: po.subtotalEGP,
          discount,
          tax: 0,
          date: po.date || row.date,
          statement: po.statement || `فاتورة شراء ${po.id}`,
          currency: po.currency,
          exchangeRate: po.exchangeRate,
          amountForeign: Number(String(po.amountForeign || "").replace(/,/g, "")) || undefined,
        });
      }
    }
    setReceipts((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, status: "completed" } : r))
    );
    // منتج كتالوج جديد
    if (!stocked && row.productId) {
      const product = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === row.productId);
      if (product) {
        try {
          const qty = Math.max(1, Number(row.qty) || Number(product.openingQty) || 1);
          receiveStock({
            sku: resolveProductSku(product),
            productName: product.nameAr,
            qty,
            refType: "opening",
            refId: row.id,
            date: row.date,
            warehouseName: row.warehouseName,
            roomName: row.roomName,
            bayName: row.bayName,
            columnName: row.columnName,
            shelfName: row.shelfName,
            note: `استلام منتج جديد ${row.id}`,
            category: product.categoryPath || "غير مصنف",
            unit: product.unitPiece || "قطعة",
            salePrice: product.openingUnitCost,
          });
          stocked = 1;
        } catch (err) {
          toast.error((err as Error).message);
          return;
        }
      }
    }
    if (!row.purchaseInvoiceRef?.trim()) {
      const supplier = loadSuppliers().find((s) => s.name === row.supplier || s.id === row.supplier);
      const product = row.productId
        ? loadCatalog(DEFAULT_CATALOG).find((p) => p.id === row.productId)
        : undefined;
      const qty = Math.max(0, Number(row.qty) || Number(product?.openingQty) || 0);
      const unit = product ? catalogUnitCost(product) : 0;
      const foreign = qty * unit;
      if (supplier && foreign > 0 && !findPostedJournal(row.id, "purchase_invoice")) {
        try {
          const currency = supplier.currency || "EGP";
          repostPurchaseInvoiceJournal({
            invoiceId: row.id,
            supplier: { id: supplier.id, name: supplier.name },
            subtotal: toEGP(foreign, currency),
            tax: 0,
            date: row.date,
            statement: `استلام بضاعة ${row.id}${product ? ` — ${product.nameAr}` : ""}`,
            currency,
            exchangeRate: getExchangeRate(currency),
            amountForeign: foreign,
          });
        } catch (err) {
          toast.error((err as Error).message);
          return;
        }
      }
    }
    toast.success(
      stocked
        ? `تم اعتماد الاستلام وإضافة ${stocked} صنف للمخزون — التالي: التسكين`
        : "تم اعتماد إذن الاستلام (بدون حركة مخزون إضافية)"
    );
    if (row.productId || stocked) {
      navigate("/warehouse/placement");
    }
  };

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "date", label: "التاريخ" },
    {
      key: "productName",
      label: "المنتج",
      render: (v: string) => v || "—",
    },
    { key: "supplier", label: "المورد" },
    { key: "countryOfOrigin", label: "بلد المنشأ" },
    { key: "serialRef", label: "الرقم التسلسلي" },
    {
      key: "purchaseInvoiceRef",
      label: "فاتورة شراء",
      render: (v: string) => v || "—",
    },
    { key: "warehouseName", label: "المخزن" },
    {
      key: "qty",
      label: "الكمية",
      render: (v: number | undefined, row: ReceiptRow) =>
        String(v ?? row.items ?? "—"),
    },
    { key: "items", label: "عدد الأصناف" },
    { key: "receivedBy", label: "مستلم البضاعة" },
    { key: "warehouseManager", label: "مسؤول المخزن" },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: ReceiptRow) => (
        <div className="flex gap-1">
          {row.status !== "completed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-success"
              title="اعتماد الاستلام"
              onClick={(e) => {
                e.stopPropagation();
                confirmReceipt(row);
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-info"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
            }}
          >
            <Edit className="h-4 w-4" />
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

  const pickSupplier = (supplierId: string) => {
    const s = suppliers.find((x) => x.id === supplierId);
    if (!s) return;
    setForm((f) => ({
      ...f,
      supplier: s.name,
      countryOfOrigin: f.countryOfOrigin || s.country || "",
    }));
  };

  const pickPurchaseInvoice = (invoiceId: string) => {
    const po = purchaseInvoices.find((p) => p.id === invoiceId);
    if (!po) {
      setForm((f) => ({ ...f, purchaseInvoiceRef: invoiceId }));
      return;
    }
    const lineQty = (po.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    setForm((f) => ({
      ...f,
      purchaseInvoiceRef: po.id,
      supplier: po.supplier || f.supplier,
      items: String(po.items?.length || f.items || "0"),
      qty: String(lineQty || f.qty || ""),
    }));
  };

  const handleSave = () => {
    if (!form.supplier || !form.receivedBy) {
      toast.error("اختر المورد وأدخل مستلم البضاعة");
      return;
    }
    if (!form.purchaseInvoiceRef && !form.productId) {
      toast.error("اختر فاتورة الشراء أو افتح الإذن من منتج جديد");
      return;
    }
    const payload = {
      supplier: form.supplier,
      countryOfOrigin: form.countryOfOrigin,
      serialRef: form.serialRef,
      purchaseInvoiceRef: form.purchaseInvoiceRef.trim() || undefined,
      productId: form.productId || undefined,
      productName: form.productName || undefined,
      warehouseName: form.warehouseName,
      roomName: form.roomName,
      bayName: form.bayName,
      columnName: form.columnName.trim() || DEFAULT_COLUMN_NAME,
      shelfName: form.shelfName,
      items: Number(form.items) || (form.productId ? 1 : 0),
      qty: Number(form.qty) || Number(form.items) || 0,
      receivedBy: form.receivedBy,
      warehouseManager: form.warehouseManager,
    };
    if (editItem) {
      setReceipts(
        receipts.map((r) => (r.id === editItem.id ? { ...r, ...payload } : r))
      );
      toast.success("تم تعديل إذن الاستلام");
    } else {
      setReceipts([
        {
          id: `REC-${String(receipts.length + 1).padStart(3, "0")}`,
          date: new Date().toISOString().split("T")[0],
          ...payload,
          status: "pending",
        },
        ...receipts,
      ]);
      toast.success("تم إضافة إذن الاستلام");
    }
    setOpen(false);
    setEditItem(null);
    setForm(emptyForm());
  };

  const openAdd = () => {
    setEditItem(null);
    const w = warehouseStructure[0];
    setForm({
      ...emptyForm(),
      warehouseName: w?.name ?? "",
      roomName: "",
      bayName: "",
      columnName: "",
      shelfName: "",
      warehouseManager: w?.managerName ?? "",
    });
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="أذون الاستلام"
        subtitle="من منتج جديد تتعبأ البيانات تلقائياً — ثم اعتمد الاستلام قبل التسكين"
        actionLabel="إذن استلام جديد"
        onAction={openAdd}
        onPrint={() =>
          printTable({ title: "أذون الاستلام", columns, data: receipts })
        }
      />
      <DataTable columns={columns} data={receipts} />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            setEditItem(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editItem ? "تعديل إذن الاستلام" : "إذن استلام جديد"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {form.productId ? (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <div className="font-semibold text-foreground">{form.productName || form.productId}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  البيانات معبّأة من المنتج — راجع الكمية ورقم الفاتورة ثم احفظ
                </p>
              </div>
            ) : null}
            <div>
              <Label>المورد</Label>
              <SearchableSelect
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: s.name,
                  hint: s.country || s.phone,
                }))}
                value={suppliers.find((s) => s.name === form.supplier)?.id || ""}
                onChange={pickSupplier}
                placeholder="اختر المورد..."
              />
              {form.supplier ? (
                <p className="text-xs text-muted-foreground mt-1">المختار: {form.supplier}</p>
              ) : null}
            </div>
            <div>
              <Label>فاتورة الشراء {form.productId ? "(اختياري)" : ""}</Label>
              <SearchableSelect
                options={purchaseInvoices
                  .filter((p) => !form.supplier || p.supplier === form.supplier)
                  .map((p) => ({
                    value: p.id,
                    label: p.id,
                    hint: `${p.supplier} · ${p.amountEGP} · ${(p.items || []).length} صنف`,
                  }))}
                value={form.purchaseInvoiceRef}
                onChange={pickPurchaseInvoice}
                placeholder="اختر فاتورة الشراء إن وُجدت..."
              />
              {form.productId && !form.purchaseInvoiceRef ? (
                <p className="text-xs text-muted-foreground mt-1">
                  لا توجد فاتورة مرتبطة — الاستلام من مخزون الافتتاح
                </p>
              ) : null}
            </div>
            <div>
              <Label>بلد المنشأ</Label>
              <OriginCountrySelect
                value={form.countryOfOrigin}
                onChange={(countryOfOrigin) =>
                  setForm({ ...form, countryOfOrigin: countryOfOrigin || "" })
                }
                placeholder="ابحث عن بلد المنشأ…"
              />
            </div>
            <div>
              <Label>الرقم التسلسلي / كود المنتج</Label>
              <Input
                value={form.serialRef}
                onChange={(e) =>
                  setForm({ ...form, serialRef: e.target.value })
                }
              />
            </div>
            <div>
              <Label>اسم المخزن</Label>
              <Select
                value={form.warehouseName}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    warehouseName: v,
                    roomName: "",
                    bayName: "",
                    columnName: "",
                    shelfName: "",
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {warehouseStructure.map((w) => (
                    <SelectItem key={w.id} value={w.name}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>غرفة</Label>
                <Select
                  value={form.roomName}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      roomName: v,
                      bayName: "",
                      columnName: "",
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {wh?.rooms.map((r) => (
                      <SelectItem key={r.id} value={r.name}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>باكية</Label>
                <Select
                  value={form.bayName}
                  onValueChange={(v) => {
                    const nb = room?.bays.find((b) => b.name === v);
                    const c0 = nb?.columns?.[0];
                    const s0 = c0?.slots[0];
                    setForm({
                      ...form,
                      bayName: v,
                      columnName: c0?.name ?? DEFAULT_COLUMN_NAME,
                      shelfName: s0?.name ?? "",
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {room?.bays.map((b) => (
                      <SelectItem key={b.id} value={b.name}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>عمود</Label>
              <Select
                value={form.columnName}
                onValueChange={(v) => {
                  const c = bay?.columns.find((x) => x.name === v);
                  const s0 = c?.slots[0];
                  setForm({
                    ...form,
                    columnName: v,
                    shelfName: s0?.name ?? "",
                  });
                }}
                disabled={!bay?.columns?.length}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {(bay?.columns ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>رف</Label>
              <Select
                value={form.shelfName}
                onValueChange={(v) => setForm({ ...form, shelfName: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {(columnObj?.slots ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.name}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>الكمية</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.qty}
                  onChange={(e) => setForm({ ...form, qty: e.target.value })}
                />
              </div>
              <div>
                <Label>عدد الأصناف</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.items}
                  onChange={(e) => setForm({ ...form, items: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>مستلم البضاعة</Label>
              <Input
                value={form.receivedBy}
                onChange={(e) =>
                  setForm({ ...form, receivedBy: e.target.value })
                }
              />
            </div>
            <div>
              <Label>مسؤول المخزن</Label>
              <Input
                value={form.warehouseManager}
                onChange={(e) =>
                  setForm({ ...form, warehouseManager: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>
              {editItem ? "حفظ التعديلات" : "إضافة"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف إذن الاستلام؟"
        onConfirm={() => {
          if (deleteItem) {
            setReceipts(receipts.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
