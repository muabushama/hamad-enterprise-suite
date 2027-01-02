import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Edit, Eye, ImageIcon, LayoutGrid, LayoutList, Trash2, Upload } from "lucide-react";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  deleteCatalogProduct,
  CATALOG_UPDATED_EVENT,
  resolveSupplierLinks,
  resolveSaleUnits,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { applyCatalogSheetBuffer, downloadCatalogXlsx } from "@/lib/productCatalogSheetIo";
import { useCatalog } from "@/lib/db/queries";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { loadWarehouses } from "@/lib/warehouses";
import { loadUnits, unitLabelsForIds } from "@/lib/productMetaStorage";
import {
  buildInventoryReport,
  inventoryByWarehouse,
  LOW_STOCK_DEFAULT,
  type InventoryFilters,
  type InventoryReportRow,
} from "@/lib/inventoryReport";

const VIEW_KEY = "erp_products_all_view_v1";
type ViewMode = "table" | "cards";

function loadViewMode(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (v === "cards" || v === "table") return v;
  } catch {
    /* ignore */
  }
  return "table";
}

function productCode(p: CatalogProduct): string {
  return p.warehouseSku || p.sku || p.id || "—";
}

export default function AllProductsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const fileRef = useRef<HTMLInputElement>(null);
  const catalogQuery = useCatalog();
  const [tick, setTick] = useState(0);
  const [importing, setImporting] = useState(false);
  const [deleteItem, setDeleteItem] = useState<CatalogProduct | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const [filters, setFilters] = useState<InventoryFilters>({ stockState: "all" });
  const setFilter = <K extends keyof InventoryFilters>(key: K, value: InventoryFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    setTick((t) => t + 1);
  }, [location.key]);

  useEffect(() => {
    const refresh = () => {
      setTick((t) => t + 1);
    };
    window.addEventListener(CATALOG_UPDATED_EVENT, refresh);
    window.addEventListener("erp-cloud-data-updated", refresh);
    return () => {
      window.removeEventListener(CATALOG_UPDATED_EVENT, refresh);
      window.removeEventListener("erp-cloud-data-updated", refresh);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, viewMode);
    } catch {
      /* ignore */
    }
  }, [viewMode]);

  const catalog = useMemo(
    () => (catalogQuery.data?.rows as CatalogProduct[] | undefined) ?? loadCatalog(DEFAULT_CATALOG),
    [catalogQuery.data, tick],
  );
  const report = useMemo(() => buildInventoryReport(filters, catalog), [filters, catalog]);
  const reportById = useMemo(
    () => new Map(report.rows.map((r) => [r.id, r] as const)),
    [report.rows]
  );
  const rows = useMemo(
    () => catalog.filter((p) => reportById.has(p.id)),
    [catalog, reportById]
  );
  const warehouseTotals = useMemo(() => inventoryByWarehouse(report.rows), [report.rows]);
  const warehouseOptions = useMemo(() => loadWarehouses(), [tick]);
  const unitCatalog = useMemo(() => loadUnits(), [tick]);
  const brandOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of catalog) {
      const b = p.brandPath || p.brand;
      if (b) set.add(b);
    }
    return [...set].sort();
  }, [catalog]);
  const originOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of catalog) if (p.originCountry) set.add(p.originCountry);
    return [...set].sort();
  }, [catalog]);

  const viewFor = (row: CatalogProduct): InventoryReportRow | undefined => reportById.get(row.id);
  const availableQtyFor = (row: CatalogProduct) => viewFor(row)?.availableQty ?? 0;

  const openCard = (row: CatalogProduct) => navigate(`/products/${row.id}/card`);
  const openEdit = (row: CatalogProduct) => navigate(`/products/${row.id}/edit`);

  const exportCatalogSheet = () => {
    downloadCatalogXlsx(loadCatalog(DEFAULT_CATALOG), "المنتجات.xlsx");
  };

  const importCatalogSheet = async (file: File) => {
    setImporting(true);
    try {
      const result = applyCatalogSheetBuffer(await file.arrayBuffer());
      const ok: string[] = [];
      if (result.added) ok.push(`أُضيف ${result.added.toLocaleString("ar-EG")}`);
      if (result.updated) ok.push(`اتحدّث ${result.updated.toLocaleString("ar-EG")}`);
      if (ok.length) toast.success(`${ok.join(" · ")} — اتعمل mapping على أعمدة الشيت`);
      else if (!result.rejected.length) toast.message("لا تغييرات في الشيت");
      if (result.rejected.length) {
        const sample = result.rejected
          .slice(0, 3)
          .map((r) => `صف ${r.row}${r.sku ? ` (${r.sku})` : ""}: ${r.message}`)
          .join(" — ");
        toast.error(`اترفض ${result.rejected.length.toLocaleString("ar-EG")} صف. ${sample}`);
      }
      if (result.warnings.length) {
        toast.warning(result.warnings.slice(0, 2).join(" — "));
      }
      setTick((t) => t + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر قراءة ملف الإكسل");
    } finally {
      setImporting(false);
    }
  };

  const actionButtons = (row: CatalogProduct) => (
    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        title="كارت التفاصيل"
        onClick={() => openCard(row)}
      >
        <Eye className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        title="تعديل"
        onClick={() => openEdit(row)}
      >
        <Edit className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 text-muted-foreground hover:text-destructive"
        title="حذف المنتج"
        onClick={() => setDeleteItem(row)}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );

  const columns = [
    { key: "nameAr", label: "اسم المنتج" },
    { key: "sku", label: "كود المنتج" },
    {
      key: "availableQty",
      label: "المتاح للبيع",
      render: (_: unknown, row: CatalogProduct) => {
        const v = viewFor(row);
        const available = v?.availableQty ?? 0;
        return (
          <span
            className={
              available <= 0
                ? "font-semibold text-destructive"
                : available <= LOW_STOCK_DEFAULT
                  ? "font-semibold text-warning"
                  : "font-semibold"
            }
          >
            {available.toLocaleString("ar-EG")}
            {v?.heldQty ? (
              <span className="text-[11px] text-muted-foreground"> (محجوز {v.heldQty})</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: "openingQty",
      label: "الافتتاحي",
      render: (_: unknown, row: CatalogProduct) => (viewFor(row)?.openingQty ?? 0).toLocaleString("ar-EG"),
    },
    {
      key: "costValue",
      label: "قيمة المخزون (تكلفة)",
      render: (_: unknown, row: CatalogProduct) => (viewFor(row)?.costValue ?? 0).toLocaleString("ar-EG"),
    },
    {
      key: "saleValue",
      label: "قيمة المخزون (بيع)",
      render: (_: unknown, row: CatalogProduct) => (viewFor(row)?.saleValue ?? 0).toLocaleString("ar-EG"),
    },
    {
      key: "warehouses",
      label: "توزيع المخازن",
      render: (_: unknown, row: CatalogProduct) => {
        const slices = viewFor(row)?.warehouses || [];
        if (!slices.length) return "—";
        return (
          <span className="text-xs">
            {slices.map((w) => `${w.warehouseName}: ${w.qty.toLocaleString("ar-EG")}`).join(" · ")}
          </span>
        );
      },
    },
    {
      key: "brandPath",
      label: "العلامة / التفريعات",
      render: (_: unknown, row: CatalogProduct) => row.brandPath || row.brand || "—",
    },
    { key: "originCountry", label: "بلد المنشأ" },
    {
      key: "suppliers",
      label: "المورد · وحدات المورد",
      render: (_: unknown, row: CatalogProduct) => {
        const links = resolveSupplierLinks(row);
        if (!links.length) return "—";
        return (
          <span className="text-xs">
            {links
              .map((l) => {
                const units = unitLabelsForIds(l.unitIds, unitCatalog);
                return units.length
                  ? `${l.supplierName || l.supplierId}: ${units.join("، ")}`
                  : l.supplierName || l.supplierId;
              })
              .join(" · ")}
          </span>
        );
      },
    },
    {
      key: "unitPiece",
      label: "وحدات المنتج",
      render: (_: unknown, row: CatalogProduct) => {
        const units = resolveSaleUnits(row);
        return units.length ? units.map((u) => u.unitName).join(" · ") : row.unitPiece || "—";
      },
    },
    { key: "categoryPath", label: "التصنيف" },
    {
      key: "saleMode",
      label: "نوع البيع",
      render: (v: string) => (v === "assembly" ? "تجميع" : "بيع نهائي"),
    },
    {
      key: "showInSales",
      label: "في المبيعات",
      render: (v: boolean) => <StatusBadge status={v ? "active" : "inactive"} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: CatalogProduct) => actionButtons(row),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="جميع المنتجات"
        subtitle="كل منتجات الكتالوج مع الكمية المتاحة للبيع — التصدير والرفع نفس شيت الإكسل"
        actionLabel="إضافة منتج"
        onAction={() => navigate("/products/new")}
        onPrint={() => printTable({ title: "جميع المنتجات", columns, data: rows })}
        onExportExcel={exportCatalogSheet}
      />
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importCatalogSheet(file);
        }}
      />

      <div className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-1">
          <Label className="text-xs">بحث</Label>
          <Input
            value={filters.search || ""}
            onChange={(e) => setFilter("search", e.target.value)}
            placeholder="اسم أو كود أو علامة"
          />
        </div>
        <div>
          <Label className="text-xs">حالة المخزون</Label>
          <Select
            value={filters.stockState || "all"}
            onValueChange={(v) => setFilter("stockState", v as InventoryFilters["stockState"])}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">الكل</SelectItem>
              <SelectItem value="in">متوفر</SelectItem>
              <SelectItem value="low">منخفض ({LOW_STOCK_DEFAULT} أو أقل)</SelectItem>
              <SelectItem value="out">نافد</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">المخزن</Label>
          <Select
            value={filters.warehouseId || "all"}
            onValueChange={(v) => setFilter("warehouseId", v === "all" ? undefined : v)}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل المخازن</SelectItem>
              {warehouseOptions.map((w) => (
                <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">العلامة</Label>
          <Select
            value={filters.brand || "all"}
            onValueChange={(v) => setFilter("brand", v === "all" ? undefined : v)}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل العلامات</SelectItem>
              {brandOptions.map((b) => (
                <SelectItem key={b} value={b}>{b}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">بلد المنشأ</Label>
          <Select
            value={filters.originCountry || "all"}
            onValueChange={(v) => setFilter("originCountry", v === "all" ? undefined : v)}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل البلدان</SelectItem>
              {originOptions.map((o) => (
                <SelectItem key={o} value={o}>{o}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "منتجات", value: report.totals.products.toLocaleString("ar-EG") },
          { label: "الكمية الفعلية", value: report.totals.qty.toLocaleString("ar-EG") },
          { label: "المتاح للبيع", value: report.totals.availableQty.toLocaleString("ar-EG") },
          { label: "الافتتاحي", value: report.totals.openingQty.toLocaleString("ar-EG") },
          { label: "قيمة التكلفة", value: `${report.totals.costValue.toLocaleString("ar-EG")} ج.م` },
          { label: "قيمة البيع", value: `${report.totals.saleValue.toLocaleString("ar-EG")} ج.م` },
        ].map((card) => (
          <div key={card.label} className="rounded-lg border bg-card p-3">
            <div className="text-xs text-muted-foreground">{card.label}</div>
            <div className="text-lg font-bold">{card.value}</div>
          </div>
        ))}
      </div>

      {warehouseTotals.length > 0 ? (
        <div className="flex flex-wrap gap-2 text-xs">
          {warehouseTotals.map((w) => (
            <span key={w.warehouseId} className="rounded-full border bg-muted/40 px-3 py-1">
              {w.warehouseName}: {w.qty.toLocaleString("ar-EG")}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length.toLocaleString("ar-EG")} منتج
          {report.totals.outOfStock > 0
            ? ` · ${report.totals.outOfStock.toLocaleString("ar-EG")} نافد`
            : ""}
          {report.totals.lowStock > 0
            ? ` · ${report.totals.lowStock.toLocaleString("ar-EG")} منخفض`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 gap-1.5"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            {importing ? "جاري الرفع…" : "رفع شيت"}
          </Button>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
          <Button
            type="button"
            size="sm"
            variant={viewMode === "table" ? "default" : "ghost"}
            className="h-9 gap-1.5 px-3"
            onClick={() => setViewMode("table")}
          >
            <LayoutList className="h-4 w-4" />
            جدول
          </Button>
          <Button
            type="button"
            size="sm"
            variant={viewMode === "cards" ? "default" : "ghost"}
            className="h-9 gap-1.5 px-3"
            onClick={() => setViewMode("cards")}
          >
            <LayoutGrid className="h-4 w-4" />
            كروت
          </Button>
          </div>
        </div>
      </div>

      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={rows}
          onRowClick={(row) => openCard(row)}
          emptyMessage="لا توجد منتجات بعد"
        />
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed py-16 text-center text-muted-foreground">
          لا توجد منتجات بعد
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {rows.map((row) => {
            const img = row.imageUrl || row.imageUrl2;
            return (
              <article
                key={row.id}
                role="button"
                tabIndex={0}
                onClick={() => openCard(row)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openCard(row);
                  }
                }}
                className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card shadow-sm transition hover:border-primary hover:shadow-md"
              >
                <div className="flex aspect-square items-center justify-center bg-muted/40 p-3">
                  {img ? (
                    <img
                      src={img}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <ImageIcon className="h-12 w-12 text-muted-foreground/40" />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <h3 className="line-clamp-2 text-sm font-bold leading-snug">{row.nameAr}</h3>
                  <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                    {productCode(row)}
                  </p>
                  <p className="line-clamp-1 text-[11px] text-muted-foreground">
                    {row.brandPath || row.brand || "—"}
                    {row.originCountry ? ` · ${row.originCountry}` : ""}
                  </p>
                  <p className="line-clamp-1 text-[11px] text-muted-foreground">
                    {row.categoryPath || "بدون تصنيف"}
                  </p>
                  <p className="text-xs font-bold text-primary">
                    الكمية المتاحة: {availableQtyFor(row).toLocaleString("ar-EG")}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-1 pt-2">
                    <StatusBadge status={row.showInSales !== false ? "active" : "inactive"} />
                    {actionButtons(row)}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={(v) => {
          if (!v) setDeleteItem(null);
        }}
        title="تأكيد حذف المنتج"
        description={
          deleteItem
            ? `هل أنت متأكد من حذف المنتج «${deleteItem.nameAr}»؟ لا يمكن التراجع عن الحذف.`
            : "هل أنت متأكد من حذف هذا المنتج؟"
        }
        onConfirm={() => {
          if (!deleteItem) return;
          try {
            const ok = deleteCatalogProduct(deleteItem.id);
            if (ok) {
              toast.success(`تم حذف «${deleteItem.nameAr}»`);
              setTick((t) => t + 1);
            } else {
              toast.error("تعذر حذف المنتج");
            }
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "تعذر حذف المنتج");
          }
          setDeleteItem(null);
        }}
      />
    </div>
  );
}
