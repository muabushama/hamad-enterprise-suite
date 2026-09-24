import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Edit, Eye, ImageIcon, LayoutGrid, LayoutList, Trash2 } from "lucide-react";
import {
  loadCatalog,
  DEFAULT_CATALOG,
  deleteCatalogProduct,
  CATALOG_UPDATED_EVENT,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { toast } from "sonner";
import { getAvailableQty } from "@/lib/stockMovementsStorage";

function availableQtyFor(p: CatalogProduct): number {
  const keys = [p.warehouseSku, p.sku, p.id].map((x) => String(x || "").trim()).filter(Boolean);
  let qty = 0;
  for (const key of keys) {
    qty = Math.max(qty, getAvailableQty(key));
  }
  if (qty > 0) return qty;
  return Math.max(0, Number(p.openingQty) || 0);
}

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
  const [tick, setTick] = useState(0);
  const [deleteItem, setDeleteItem] = useState<CatalogProduct | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());

  useEffect(() => {
    setTick((t) => t + 1);
  }, [location.key]);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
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

  const rows = useMemo(() => loadCatalog(DEFAULT_CATALOG), [tick]);

  const openCard = (row: CatalogProduct) => navigate(`/products/${row.id}/card`);
  const openEdit = (row: CatalogProduct) => navigate(`/products/${row.id}/edit`);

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
      label: "الكمية المتاحة",
      render: (_: unknown, row: CatalogProduct) => availableQtyFor(row).toLocaleString("ar-EG"),
    },
    {
      key: "brandPath",
      label: "العلامة / التفريعات",
      render: (_: unknown, row: CatalogProduct) => row.brandPath || row.brand || "—",
    },
    { key: "originCountry", label: "بلد المنشأ" },
    { key: "unitPiece", label: "الوحدة" },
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
        subtitle="كل منتجات الكتالوج مع الكمية المتاحة للبيع"
        actionLabel="إضافة منتج"
        onAction={() => navigate("/products/new")}
        onPrint={() => printTable({ title: "جميع المنتجات", columns, data: rows })}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {rows.length.toLocaleString("ar-EG")} منتج
        </p>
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
