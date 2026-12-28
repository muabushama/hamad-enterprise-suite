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
import { Edit, Trash2, CheckCircle2, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { SearchableSelect } from "@/components/SearchableSelect";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import { useAuth } from "@/hooks/useAuth";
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
  nextReceiptId,
  DEFAULT_RECEIPTS,
  type ReceiptRow,
} from "@/lib/receiptsStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { type Warehouse } from "@/lib/warehouses";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import {
  loadPurchaseInvoiceRows,
  savePurchaseInvoiceRows,
  type PurchaseInvoiceRow,
} from "@/lib/purchaseInvoicesStorage";
import { receiveStock } from "@/lib/stockMovementsStorage";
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
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { upsertInvoiceVoucherTasks } from "@/lib/invoiceVoucherTasks";
import { ensureGoodsReceiptForVoucher } from "@/lib/goodsReceiptsStorage";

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

/** بلد المنشأ الأكثر تكرارًا في أصناف الفاتورة (من السطر أو من كارت المنتج) */
function originFromInvoiceProducts(po?: PurchaseInvoiceRow | null): string {
  if (!po?.items?.length) return "";
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const origins: string[] = [];
  for (const it of po.items) {
    let raw = String(it.originCountry || "").trim();
    if (!raw) {
      const product = catalog.find(
        (p) =>
          (it.productId && p.id === it.productId) ||
          (it.sku && (p.warehouseSku === it.sku || p.sku === it.sku || p.id === it.sku)),
      );
      raw = String(product?.originCountry || "").trim();
    }
    if (raw) origins.push(raw);
  }
  if (!origins.length) return "";
  const counts = new Map<string, number>();
  for (const origin of origins) counts.set(origin, (counts.get(origin) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ar"))[0][0];
}

/** مخازن فرع النشاط المختار في فاتورة الشراء فقط */
function warehousesForInvoiceBranch(
  warehouses: Warehouse[],
  invoice?: PurchaseInvoiceRow | null
): Warehouse[] {
  const branchId = String(invoice?.branchId || "").trim();
  if (!branchId) return [];
  const br = loadActivityBranches().find((b) => b.id === branchId);
  return warehouses.filter(
    (w) => br?.warehouseIds.includes(w.id) || w.branchId === branchId
  );
}

function activeEmployees() {
  return loadEmployees(DEFAULT_EMPLOYEES).filter((e) => e.status !== "inactive");
}

function pickWarehouseOnInvoice(
  warehouses: Warehouse[],
  invoice?: PurchaseInvoiceRow | null,
  keepName?: string
): Warehouse | undefined {
  const list = warehousesForInvoiceBranch(warehouses, invoice);
  if (keepName) {
    const keep = list.find((w) => w.name === keepName);
    if (keep) return keep;
  }
  const lineId = invoice?.items?.find((it) => it.warehouseId)?.warehouseId;
  const lineName = invoice?.items?.find((it) => it.warehouseName)?.warehouseName;
  return (
    list.find((w) => w.id === lineId) ||
    list.find((w) => w.name === lineName) ||
    list[0]
  );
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
  const w = pickWarehouseOnInvoice(warehouseStructure, po);
  const manager = w?.managerName ?? "";
  return {
    supplier: po?.supplier || supplier,
    countryOfOrigin: product.originCountry || originFromInvoiceProducts(po) || "",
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
    receivedBy: "",
    warehouseManager: manager,
  };
}

export default function ReceiptsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAdmin, accessScope } = useAuth();
  const warehouseStructure = useWarehouseStructure();
  const fromInvoiceOpened = useRef(false);
  const fromProductOpened = useRef(false);
  const suppliers = useMemo(() => loadSuppliers(), []);
  const purchaseInvoices = useMemo(() => loadPurchaseInvoiceRows(), []);
  const employees = useMemo(() => activeEmployees(), []);
  const [receipts, setReceipts] = useState<ReceiptRow[]>(() =>
    loadReceipts(DEFAULT_RECEIPTS)
  );
  const receiptsHydrated = useRef(false);
  const applyingCloudReceipts = useRef(false);
  const persistReceipts = (updater: (prev: ReceiptRow[]) => ReceiptRow[]) => {
    setReceipts((prev) => {
      const next = updater(prev);
      saveReceipts(next);
      return next;
    });
  };
  const visibleReceipts = useMemo(() => {
    if (isAdmin || !Array.isArray(accessScope.warehouseIds)) return receipts;
    const names = new Set(warehouseStructure.map((w) => w.name));
    return receipts.filter((r) => names.has(r.warehouseName));
  }, [receipts, warehouseStructure, isAdmin, accessScope]);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<ReceiptRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<ReceiptRow | null>(null);
  const selectedInvoice = useMemo(
    () => purchaseInvoices.find((p) => p.id === form.purchaseInvoiceRef),
    [purchaseInvoices, form.purchaseInvoiceRef]
  );
  const invoiceBranch = useMemo(
    () => loadActivityBranches().find((b) => b.id === selectedInvoice?.branchId),
    [selectedInvoice?.branchId]
  );
  const warehousesInInvoiceBranch = useMemo(() => {
    const list = warehousesForInvoiceBranch(warehouseStructure, selectedInvoice);
    if (form.warehouseName && !list.some((w) => w.name === form.warehouseName) && editItem) {
      const extra = warehouseStructure.find((w) => w.name === form.warehouseName);
      if (extra) return [extra, ...list];
    }
    return list;
  }, [warehouseStructure, selectedInvoice, form.warehouseName, editItem]);

  useEffect(() => {
    const refresh = () => {
      applyingCloudReceipts.current = true;
      setReceipts(loadReceipts(DEFAULT_RECEIPTS));
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    if (!receiptsHydrated.current) {
      receiptsHydrated.current = true;
      return;
    }
    if (applyingCloudReceipts.current) {
      applyingCloudReceipts.current = false;
      return;
    }
    saveReceipts(receipts);
  }, [receipts]);

  useEffect(() => {
    const inv = searchParams.get("fromInvoice");
    if (!inv || !warehouseStructure.length || fromInvoiceOpened.current) return;
    fromInvoiceOpened.current = true;
    const po = loadPurchaseInvoiceRows().find((p) => p.id === inv);
    const w = pickWarehouseOnInvoice(warehouseStructure, po);
    const manager = w?.managerName ?? "";
    const lineQty = (po?.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    setEditItem(null);
    setForm({
      ...emptyForm(),
      supplier: po?.supplier || "",
      countryOfOrigin: originFromInvoiceProducts(po),
      serialRef: "",
      purchaseInvoiceRef: inv,
      warehouseName: w?.name ?? "",
      roomName: "",
      bayName: "",
      columnName: "",
      shelfName: "",
      items: String(po?.items?.length || ""),
      qty: String(lineQty || ""),
      receivedBy: "",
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
    toast.success(`تم تعبئة إذن الفاتورة من بيانات «${product.nameAr}»`);
  }, [searchParams, warehouseStructure]);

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
      columnName: row.columnName,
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
      toast.info("إذن الفاتورة معتمد بالفعل");
      return;
    }
    let stocked = 0;
    if (row.purchaseInvoiceRef?.trim()) {
      const po = loadPurchaseInvoiceRows().find((p) => p.id === row.purchaseInvoiceRef?.trim());
      if (!po) {
        toast.error(`فاتورة الشراء ${row.purchaseInvoiceRef} غير موجودة`);
        return;
      }
      if (!po.confirmed) {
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
          invoiceKind: po.invoiceKind || (po.shippingType ? "import" : "local"),
        });
      }
    }
    const completed: ReceiptRow = { ...row, status: "completed" };
    persistReceipts((prev) => prev.map((r) => (r.id === row.id ? completed : r)));
    ensureGoodsReceiptForVoucher(completed);
    upsertInvoiceVoucherTasks(completed);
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
      row.purchaseInvoiceRef?.trim()
        ? "تم اعتماد إذن الفاتورة — التالي إذن الاستلام لإضافة المخزون"
        : stocked
          ? `تم اعتماد الإذن وإضافة ${stocked} صنف للمخزون — التالي: التسكين`
          : "تم اعتماد إذن الفاتورة"
    );
    if (!row.purchaseInvoiceRef?.trim() && (row.productId || stocked)) {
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
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            title="إذن استلام"
            onClick={(e) => {
              e.stopPropagation();
              if (row.status !== "completed") {
                toast.error("اعتمد إذن الفاتورة أولاً عشان يظهر في إذن الاستلام");
                return;
              }
              navigate(`/warehouse/goods-receipts?fromVoucher=${encodeURIComponent(row.id)}`);
            }}
          >
            <ClipboardCheck className="h-4 w-4" />
          </Button>
          {row.status !== "completed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-success"
              title="اعتماد إذن الفاتورة"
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
      setForm((f) => ({
        ...f,
        purchaseInvoiceRef: invoiceId,
        warehouseName: "",
        roomName: "",
        bayName: "",
        columnName: "",
        shelfName: "",
      }));
      return;
    }
    const lineQty = (po.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
    const origin = originFromInvoiceProducts(po);
    setForm((f) => {
      const w = pickWarehouseOnInvoice(warehouseStructure, po, f.warehouseName);
      return {
        ...f,
        purchaseInvoiceRef: po.id,
        supplier: po.supplier || f.supplier,
        countryOfOrigin: origin || f.countryOfOrigin,
        items: String(po.items?.length || f.items || "0"),
        qty: String(lineQty || f.qty || ""),
        warehouseName: w?.name ?? "",
        roomName: "",
        bayName: "",
        columnName: "",
        shelfName: "",
        warehouseManager: w?.managerName ?? "",
      };
    });
  };

  const handleSave = () => {
    if (!form.supplier || !form.receivedBy) {
      toast.error("اختر المورد ومستلم البضاعة من الموظفين");
      return;
    }
    if (form.warehouseName) {
      const selectedWh = warehouseStructure.find((w) => w.name === form.warehouseName);
      if (selectedWh && !String(selectedWh.managerName || "").trim()) {
        toast.error("عيّن مسؤول المخزن من إدارة المخازن أولاً");
        return;
      }
    }
    if (!form.purchaseInvoiceRef && !form.productId) {
      toast.error("اختر فاتورة الشراء أو افتح الإذن من منتج جديد");
      return;
    }
    const po = purchaseInvoices.find((p) => p.id === form.purchaseInvoiceRef);
    const branchWarehouses = warehousesForInvoiceBranch(warehouseStructure, po);
    if (po?.branchId && branchWarehouses.length && form.warehouseName) {
      if (!branchWarehouses.some((w) => w.name === form.warehouseName)) {
        toast.error("اختار مخزن تابع لفرع النشاط في فاتورة الشراء");
        return;
      }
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
      columnName: form.columnName,
      shelfName: form.shelfName,
      items: Number(form.items) || (form.productId ? 1 : 0),
      qty: Number(form.qty) || Number(form.items) || 0,
      receivedBy: form.receivedBy,
      warehouseManager: form.warehouseManager,
    };
    if (editItem) {
      const saved: ReceiptRow = { ...editItem, ...payload };
      persistReceipts((prev) => prev.map((r) => (r.id === editItem.id ? saved : r)));
      const tasked = upsertInvoiceVoucherTasks(saved);
      toast.success(
        tasked
          ? "تم تعديل إذن الفاتورة — المهمة ظاهرة عند الموظفين المستلمين"
          : "تم تعديل إذن الفاتورة"
      );
    } else {
      const saved: ReceiptRow = {
        id: nextReceiptId(receipts),
        date: new Date().toISOString().split("T")[0],
        ...payload,
        status: "pending",
      };
      persistReceipts((prev) => [saved, ...prev]);
      const tasked = upsertInvoiceVoucherTasks(saved);
      toast.success(
        tasked
          ? "تم إضافة إذن الفاتورة — المهمة ظاهرة عند الموظفين المستلمين"
          : "تم إضافة إذن الفاتورة"
      );
    }
    setOpen(false);
    setEditItem(null);
    setForm(emptyForm());
  };

  const openAdd = () => {
    setEditItem(null);
    setForm(emptyForm());
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إذن فاتورة"
        subtitle="اختر فاتورة الشراء ثم اعتمد الاستلام قبل التسكين"
        actionLabel="إذن فاتورة جديد"
        onAction={openAdd}
        onPrint={() =>
          printTable({ title: "إذن فاتورة", columns, data: visibleReceipts })
        }
      />
      <DataTable columns={columns} data={visibleReceipts} />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            setEditItem(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editItem ? "تعديل إذن فاتورة" : "إذن فاتورة جديد"}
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
            {form.purchaseInvoiceRef ? (
              <div className="rounded-lg border bg-muted/30">
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <p className="text-sm font-semibold">منتجات فاتورة {form.purchaseInvoiceRef}</p>
                  <span className="text-xs text-muted-foreground">
                    {(selectedInvoice?.items || []).length} صنف
                  </span>
                </div>
                {(selectedInvoice?.items || []).length ? (
                  <div className="max-h-48 divide-y overflow-y-auto">
                    {(selectedInvoice?.items || []).map((it, i) => (
                      <div
                        key={`${it.productId || it.sku || it.name}-${i}`}
                        className="flex items-start justify-between gap-3 px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium leading-snug">{it.name || "—"}</div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {[it.sku, it.originCountry].filter(Boolean).join(" · ") || "بدون كود"}
                          </p>
                        </div>
                        <div className="shrink-0 text-end text-xs">
                          <div className="font-semibold tabular-nums">
                            {it.qty} {it.unit || "قطعة"}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="px-3 py-3 text-xs text-muted-foreground">
                    الفاتورة المختارة مفيهاش أصناف محفوظة
                  </p>
                )}
              </div>
            ) : null}
            <div>
              <Label>بلد المنشأ</Label>
              <OriginCountrySelect
                value={form.countryOfOrigin}
                onChange={(countryOfOrigin) =>
                  setForm({ ...form, countryOfOrigin: countryOfOrigin || "" })
                }
                placeholder="ابحث عن بلد المنشأ…"
              />
              {form.purchaseInvoiceRef && form.countryOfOrigin ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  اتعبّت تلقائيًا من بلد المنشأ لمنتجات فاتورة {form.purchaseInvoiceRef}
                </p>
              ) : form.purchaseInvoiceRef && !form.countryOfOrigin ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  أصناف الفاتورة مفيهاش بلد منشأ محفوظ — اختار البلد يدويًا
                </p>
              ) : null}
            </div>
            <div>
              <Label>اسم المخزن</Label>
              <Select
                value={form.warehouseName || undefined}
                disabled={!form.purchaseInvoiceRef}
                onValueChange={(v) => {
                  const w = warehousesInInvoiceBranch.find((x) => x.name === v);
                  setForm({
                    ...form,
                    warehouseName: v,
                    roomName: "",
                    bayName: "",
                    columnName: "",
                    shelfName: "",
                    warehouseManager: w?.managerName || "",
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={
                      !form.purchaseInvoiceRef
                        ? "اختار فاتورة الشراء أولاً"
                        : !selectedInvoice?.branchId
                          ? "فاتورة الشراء مفيهاش فرع نشاط"
                          : warehousesInInvoiceBranch.length
                            ? "اختار المخزن"
                            : "مفيش مخازن مربوطة بالفرع"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {warehousesInInvoiceBranch.map((w) => (
                    <SelectItem key={w.id} value={w.name}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.purchaseInvoiceRef && invoiceBranch ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  مخازن فرع النشاط «{invoiceBranch.name}» فقط
                </p>
              ) : form.purchaseInvoiceRef && !selectedInvoice?.branchId ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  حدد فرع النشاط في فاتورة الشراء عشان تظهر المخازن المرتبطة بيه
                </p>
              ) : null}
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
              <SearchableSelect
                multiple
                selectAllLabel="اختيار الكل"
                options={[
                  ...form.receivedBy
                    .split(/[,،|]/)
                    .map((n) => n.trim())
                    .filter(Boolean)
                    .filter((n) => !employees.some((e) => e.name === n))
                    .map((n) => ({ value: n, label: n, hint: "محفوظ سابقاً" })),
                  ...employees.map((e) => ({
                    value: e.name,
                    label: e.name,
                    hint: [e.position, e.department].filter(Boolean).join(" · "),
                  })),
                ]}
                value={form.receivedBy}
                onChange={(receivedBy) => setForm({ ...form, receivedBy })}
                placeholder="اختر موظف أو أكثر..."
                emptyText="لا يوجد موظفين"
              />
            </div>
            <div>
              <Label>مسؤول المخزن</Label>
              <Input
                value={form.warehouseManager}
                readOnly
                disabled
                placeholder={
                  form.warehouseName
                    ? "لم يُعيَّن مسؤول لهذا المخزن"
                    : "يظهر تلقائي بعد اختيار المخزن"
                }
              />
              {form.warehouseName && form.warehouseManager ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  معيّن على المخزن — للتغيير عدّل بيانات المخزن من إدارة المخازن
                </p>
              ) : form.warehouseName ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  عيّن المسؤول من إدارة المخازن (إضافة أو تعديل المخزن)
                </p>
              ) : null}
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
        description="هل أنت متأكد من حذف إذن الفاتورة؟"
        onConfirm={() => {
          if (deleteItem) {
            persistReceipts((prev) => prev.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
