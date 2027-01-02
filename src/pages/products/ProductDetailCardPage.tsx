import { useMemo } from "react";
import { useCachedErpRows } from "@/lib/db/queries";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/StatusBadge";
import { ArrowRight, Edit, Package } from "lucide-react";
import {
  DEFAULT_CATALOG,
  resolveSupplierLinks,
  resolveSaleUnits,
  resolveStockWarehouseIds,
  branchStockRowKey,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { getItemCard } from "@/lib/stockMovementsStorage";
import { DataTable } from "@/components/DataTable";
import {
  loadSalesGroups,
  getProductTierPrice,
  getProductTierPurchasePrice,
} from "@/lib/salesGroupsStorage";
import { getBranchById } from "@/lib/activityBranchesStorage";
import { loadUnits, unitLabelsForIds } from "@/lib/productMetaStorage";
import { loadWarehouses } from "@/lib/warehouses";

function Field({ label, value }: { label: string; value?: string | number | boolean | null }) {
  const display =
    value === undefined || value === null || value === ""
      ? "—"
      : typeof value === "boolean"
        ? value
          ? "نعم"
          : "لا"
        : String(value);
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <p className="text-sm font-medium break-words">{display}</p>
    </div>
  );
}

function money(n?: number) {
  if (n === undefined || n === null || Number.isNaN(n)) return "—";
  return `${Math.round(n).toLocaleString("ar-EG")} ج.م`;
}

export default function ProductDetailCardPage() {
  const { productId } = useParams();
  const navigate = useNavigate();

  const catalog = useCachedErpRows<CatalogProduct>("erp_product_catalog_v1", DEFAULT_CATALOG);
  const product = useMemo(() => {
    return catalog.find((r) => r.id === productId) ?? null;
  }, [catalog, productId]);

  const sku = product?.warehouseSku || product?.sku || "";
  const stockCard = useMemo(() => (sku ? getItemCard(sku) : null), [sku]);
  const unitCatalog = useMemo(() => loadUnits(), [productId]);
  const warehouses = useMemo(() => loadWarehouses(), [productId]);

  if (!product) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-muted-foreground">المنتج غير موجود</p>
        <Button variant="outline" onClick={() => navigate("/products/all")}>
          رجوع لجميع المنتجات
        </Button>
      </div>
    );
  }

  const movementColumns = [
    { key: "date", label: "التاريخ" },
    { key: "refId", label: "المرجع" },
    { key: "qtyIn", label: "إضافة" },
    { key: "qtyOut", label: "صرف" },
    { key: "balance", label: "الرصيد" },
    { key: "note", label: "بيان" },
  ];

  return (
    <div className="space-y-6">
      <Button variant="outline" size="sm" asChild>
        <Link to="/products/all">
          <ArrowRight className="h-4 w-4 ml-1" />
          رجوع لجميع المنتجات
        </Link>
      </Button>

      <PageHeader
        title={`كارت المنتج — ${product.nameAr}`}
        subtitle={`كود: ${product.sku || product.id}`}
        actionLabel="تعديل المنتج"
        onAction={() => navigate(`/products/${product.id}/edit`)}
      />

      <div className="flex flex-wrap gap-2">
        {(product.brandLinks?.length
          ? product.brandLinks.map((b) => b.brandPath || b.brand).filter(Boolean)
          : [product.brandPath || product.brand].filter(Boolean)
        ).map((label, i) => (
          <Badge key={`brand-badge-${i}`} variant="secondary">
            {label}
          </Badge>
        ))}
        {product.originCountry && <Badge variant="outline">{product.originCountry}</Badge>}
        <StatusBadge status={product.showInSales ? "active" : "inactive"} />
        {product.saleMode === "assembly" && <Badge>تجميع</Badge>}
        {product.productType === "combo" && <Badge variant="outline">Combo</Badge>}
      </div>

      <Tabs defaultValue="basic" className="w-full">
        <TabsList className="w-full justify-start flex-wrap h-auto gap-1">
          <TabsTrigger value="basic">البيانات الأساسية</TabsTrigger>
          <TabsTrigger value="codes">الأكواد والباركود</TabsTrigger>
          <TabsTrigger value="units">الوحدات والتصنيف</TabsTrigger>
          <TabsTrigger value="pricing">التسعير</TabsTrigger>
          <TabsTrigger value="stock">المخزون والحركة</TabsTrigger>
          {product.assemblyLines?.length ? (
            <TabsTrigger value="assembly">مكوّنات التجميع</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="basic" className="pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="الاسم بالعربية" value={product.nameAr} />
            <Field label="الاسم بالإنجليزية" value={product.nameEn} />
            <Field
              label="العلامات التجارية"
              value={
                product.brandLinks?.length
                  ? product.brandLinks.map((b) => b.brandPath || b.brand).filter(Boolean).join(" · ")
                  : product.brandPath || product.brand
              }
            />
            <Field label="بلد المنشأ" value={product.originCountry} />
            <Field label="نوع المنتج" value={product.productType} />
            <Field label="طريقة البيع" value={product.saleMode === "assembly" ? "تجميع" : "بيع نهائي"} />
            <Field label="يظهر في المبيعات" value={product.showInSales} />
            <Field label="ليس للبيع" value={product.notForSale} />
            <Field label="تنبيه الكمية" value={product.minQtyAlert} />
            <Field label="الوحدة المفضلة" value={product.preferredUnit} />
            <Field label="وزن المنتج" value={product.weight} />
          </div>
          {(product.imageUrl || product.imageUrl2) && (
            <div className="flex flex-wrap gap-3 mt-4">
              {product.imageUrl ? (
                <img src={product.imageUrl} alt="صورة المنتج" className="h-28 w-28 object-cover rounded border" />
              ) : null}
              {product.imageUrl2 ? (
                <img src={product.imageUrl2} alt="صورة المنتج 2" className="h-28 w-28 object-cover rounded border" />
              ) : null}
            </div>
          )}
          {(product.description || product.statement || product.specs) && (
            <Card className="mt-4">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">الوصف والبيان والمواصفات</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {product.description && <p className="whitespace-pre-wrap">{product.description}</p>}
                {product.statement && (
                  <p className="whitespace-pre-wrap border-t pt-3">
                    <span className="text-muted-foreground text-xs block mb-1">بيان المنتج</span>
                    {product.statement}
                  </p>
                )}
                {product.specs && (
                  <p className="text-muted-foreground whitespace-pre-wrap border-t pt-3">{product.specs}</p>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="codes" className="pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="كود المنتج (SKU)" value={product.sku} />
            <Field label="كود المخزن" value={product.warehouseSku} />
            <Field label="نوع الباركود" value={product.barcodeType} />
          </div>
          <div className="grid gap-4 mt-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">الموردون ووحدات المورد</CardTitle>
              </CardHeader>
              <CardContent>
                {resolveSupplierLinks(product).length ? (
                  <ul className="text-sm space-y-2">
                    {resolveSupplierLinks(product).map((l) => (
                      <li key={l.supplierId}>
                        <span className="font-medium">{l.supplierName || l.supplierId}</span>
                        {l.productCode ? (
                          <span className="font-mono text-xs text-muted-foreground mr-2" dir="ltr">
                            {l.productCode}
                          </span>
                        ) : null}
                        {unitLabelsForIds(l.unitIds, unitCatalog).length ? (
                          <span className="block text-xs text-muted-foreground">
                            وحدات المورد: {unitLabelsForIds(l.unitIds, unitCatalog).join(" · ")}
                          </span>
                        ) : (
                          <span className="block text-xs text-muted-foreground">بدون وحدات مورد</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : product.supplierCodes.length ? (
                  <ul className="text-sm space-y-1">
                    {product.supplierCodes.map((c) => (
                      <li key={c} className="font-mono">{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">الباركود</CardTitle>
              </CardHeader>
              <CardContent>
                {product.barcodes.length ? (
                  <ul className="text-sm space-y-1">
                    {product.barcodes.map((c) => (
                      <li key={c} className="font-mono" dir="ltr">{c}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="units" className="pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              label="وحدات المنتج"
              value={
                resolveSaleUnits(product)
                  .map((u) => `${u.unitName} (${u.piecesPerUnit})`)
                  .join(" · ") || product.unitPiece
              }
            />
            <Field label="وحدة القطعة" value={product.unitPiece} />
            <Field label="وحدة الجوز" value={product.unitInner} />
            <Field label="وحدة الكرتونة" value={product.unitCarton} />
            <Field label="الوحدة المفضلة" value={product.preferredUnit} />
            <Field label="مسار التصنيف" value={product.categoryPath} />
            <Field label="تصنيف فرعي 1" value={product.subCategory} />
            <Field label="تصنيف فرعي 2" value={product.subCategory2} />
            <Field
              label="فروع النشاط"
              value={
                product.branchIds?.length
                  ? product.branchIds
                      .map((id) => {
                        const br = getBranchById(id);
                        return br ? `${br.code} — ${br.name}` : id;
                      })
                      .join(" · ")
                  : product.activityBranches
              }
            />
            {product.branchStocks && product.branchStocks.length > 0 ? (
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground mb-1">فروع النشاط والمخازن</p>
                <ul className="text-sm space-y-0.5">
                  {product.branchStocks.map((s) => {
                    const br = getBranchById(s.branchId);
                    const names = resolveStockWarehouseIds(s)
                      .map((id) => warehouses.find((w) => w.id === id)?.name || s.warehouseName || id)
                      .filter(Boolean);
                    return (
                      <li key={branchStockRowKey(s)}>
                        {br ? `${br.code} — ${br.name}` : s.branchId}
                        {names.length ? ` · ${names.join("، ")}` : ""}
                        : <strong>{s.qty}</strong>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="pricing" className="pt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="سعر البيع الافتراضي" value={money(product.defaultSalePrice)} />
            <Field label="سعر الشراء الافتراضي" value={money(product.defaultPurchasePrice)} />
            <Field label="هامش الربح %" value={product.marginPct} />
            {loadSalesGroups()
              .filter((g) => g.active)
              .map((g) => (
                <Field
                  key={g.id}
                  label={g.name}
                  value={`بيع ${money(getProductTierPrice(product, g))} · شراء ${money(
                    getProductTierPurchasePrice(product, g)
                  )}`}
                />
              ))}
          </div>
          {product.multiSalePrices && product.salePrices && product.salePrices.length > 0 ? (
            <div className="rounded-lg border p-3 space-y-2">
              <p className="text-sm font-semibold">أسعار البيع المتعددة</p>
              <ul className="text-sm space-y-1">
                {product.salePrices.map((pr) => (
                  <li key={pr.id} className="flex justify-between gap-2 border-b border-border/40 pb-1 last:border-0">
                    <span>
                      {pr.label || "بدون اسم"}
                      {pr.isDefault ? (
                        <Badge className="mr-2" variant="secondary">افتراضي</Badge>
                      ) : null}
                    </span>
                    <strong>{money(pr.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {product.multiPurchasePrices && product.purchasePrices && product.purchasePrices.length > 0 ? (
            <div className="rounded-lg border p-3 space-y-2">
              <p className="text-sm font-semibold">أسعار الشراء المتعددة</p>
              <ul className="text-sm space-y-1">
                {product.purchasePrices.map((pr) => (
                  <li key={pr.id} className="flex justify-between gap-2 border-b border-border/40 pb-1 last:border-0">
                    <span>
                      {pr.label || "بدون اسم"}
                      {pr.isDefault ? (
                        <Badge className="mr-2" variant="secondary">افتراضي</Badge>
                      ) : null}
                    </span>
                    <strong>{money(pr.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            لتعديل القوائم والافتراضي: اضغط «تعديل المنتج» بالأسفل.
          </p>
        </TabsContent>

        <TabsContent value="stock" className="pt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardContent className="pt-4 flex items-center gap-3">
                <Package className="h-8 w-8 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">الرصيد الحالي</p>
                  <p className="text-xl font-bold">
                    {stockCard ? stockCard.balance.toLocaleString("ar-EG") : "0"}{" "}
                    {product.unitPiece}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Field label="كمية افتتاحية" value={product.openingQty} />
            <Field label="تكلفة الوحدة الافتتاحية" value={money(product.openingUnitCost)} />
          </div>
          {stockCard && stockCard.rows.length > 0 ? (
            <DataTable columns={movementColumns} data={stockCard.rows} />
          ) : (
            <p className="text-sm text-muted-foreground">لا توجد حركات مخزون مسجّلة لهذا المنتج بعد</p>
          )}
        </TabsContent>

        {product.assemblyLines?.length ? (
          <TabsContent value="assembly" className="pt-4">
            <div className="space-y-2">
              {product.assemblyLines.map((line, i) => (
                <div key={i} className="flex justify-between items-center rounded border p-3 text-sm">
                  <span>{line.name} ({line.sku})</span>
                  <Badge>{line.qty} وحدة</Badge>
                </div>
              ))}
            </div>
          </TabsContent>
        ) : null}
      </Tabs>

      <div className="flex gap-2">
        <Button onClick={() => navigate(`/products/${product.id}/edit`)}>
          <Edit className="h-4 w-4 ml-1" />
          تعديل المنتج
        </Button>
      </div>
    </div>
  );
}
