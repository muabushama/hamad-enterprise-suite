import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Package, MapPin } from "lucide-react";
import { toast } from "sonner";
import {
  loadCatalog,
  saveCatalog,
  DEFAULT_CATALOG,
  catalogProductsPendingPlacement,
  catalogUnplacedQty,
  markProductPlaced,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import { dispenseStock, getUnplacedQty, receiveStock } from "@/lib/stockMovementsStorage";
import { loadInventory } from "@/lib/inventoryStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";
import { resolveProductSku } from "@/lib/inventorySync";
import {
  DEFAULT_COLUMN_NAME,
  isSideBay,
  sideLocationFields,
  bayKindLabel,
} from "@/lib/warehouses";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";
import { upsertProductLocationFromPlacement } from "@/lib/slotting/layoutStorage";
import { getProductTierPrice, loadSalesGroups } from "@/lib/salesGroupsStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SlottingWorkspace } from "@/components/slotting/SlottingWorkspace";

function defaultSalePrice(p: CatalogProduct): string {
  const groups = loadSalesGroups().filter((g) => g.active);
  for (const g of groups) {
    const v = getProductTierPrice(p, g);
    if (v > 0) return String(v);
  }
  return String(p.priceRetail ?? p.priceWholesale ?? p.defaultSalePrice ?? "");
}

export default function ProductPlacementPage() {
  const warehouseStructure = useWarehouseStructure();
  const [tab, setTab] = useState("ai");
  const [catalogTick, setCatalogTick] = useState(0);
  const catalog = useMemo(() => loadCatalog(DEFAULT_CATALOG), [catalogTick]);
  const [pending, setPending] = useState<CatalogProduct[]>(() => catalogProductsPendingPlacement());
  const [placeProduct, setPlaceProduct] = useState<CatalogProduct | null>(null);
  const [form, setForm] = useState({
    branchId: "",
    warehouseName: "",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    qty: "1",
    salePrice: "",
  });
  const branches = useMemo(() => loadActivityBranches().filter((b) => b.isActive), []);
  const warehousesInBranch = useMemo(() => {
    if (!form.branchId) return warehouseStructure;
    const br = branches.find((b) => b.id === form.branchId);
    if (!br) return warehouseStructure;
    return warehouseStructure.filter(
      (w) => br.warehouseIds.includes(w.id) || w.branchId === form.branchId
    );
  }, [form.branchId, branches, warehouseStructure]);

  const wh = warehousesInBranch.find((w) => w.name === form.warehouseName);
  const room = wh?.rooms.find((r) => r.name === form.roomName);
  const bay = room?.bays.find((b) => b.name === form.bayName);
  const bayIsSide = isSideBay(bay);
  const columnObj = bayIsSide
    ? undefined
    : bay?.columns.find((c) => c.name === form.columnName) ?? bay?.columns[0];

  // كل المنتجات غير المسكنة ظاهرة للاختيار المباشر
  const unplaced = useMemo(() => catalogProductsPendingPlacement(), [catalog, catalogTick, pending]);

  const refreshPending = () => setPending(catalogProductsPendingPlacement());

  const openPlace = (p: CatalogProduct) => {
    const preferredBranch =
      (p.branchIds || []).find((id) => branches.some((b) => b.id === id)) ||
      branches[0]?.id ||
      "";
    const br = branches.find((b) => b.id === preferredBranch);
    const branchWh = preferredBranch
      ? warehouseStructure.filter(
          (w) => br?.warehouseIds.includes(w.id) || w.branchId === preferredBranch
        )
      : warehouseStructure;
    const w = branchWh[0] || warehouseStructure[0];
    const r = w?.rooms[0];
    const b = r?.bays[0];
    const side = isSideBay(b);
    const sideFields = sideLocationFields();
    const col0 = b?.columns?.[0];
    const s = col0?.slots[0];
    setPlaceProduct(p);
    const pendingQty = catalogUnplacedQty(p);
    const fallbackQty = Math.max(1, Number(p.openingQty) || 1);
    setForm({
      branchId: preferredBranch,
      warehouseName: w?.name ?? "",
      roomName: r?.name ?? "",
      bayName: b?.name ?? "",
      columnName: side ? sideFields.columnName : col0?.name ?? DEFAULT_COLUMN_NAME,
      shelfName: side ? sideFields.shelfName : s?.name ?? "",
      qty: String(pendingQty > 0 ? pendingQty : fallbackQty),
      salePrice: defaultSalePrice(p),
    });
  };

  const doPlace = () => {
    if (!placeProduct) return;
    const qty = Number(form.qty);
    if (!form.warehouseName || !qty || qty <= 0) {
      toast.error("اختر المخزن وأدخل كمية صحيحة");
      return;
    }
    const selectedBay = room?.bays.find((b) => b.name === form.bayName);
    const placingOnSide = isSideBay(selectedBay);
    const sideFields = sideLocationFields();
    const columnName = placingOnSide ? sideFields.columnName : form.columnName;
    const shelfName = placingOnSide ? sideFields.shelfName : form.shelfName;
    // الغرفة والباكية والعمود والرف كلهم اختياري — المخزن فقط مطلوب
    const sku = resolveProductSku(placeProduct);
    const refId = `PLACE-${placeProduct.id}-${Date.now().toString(36)}`;
    try {
      // لو الكمية جاية من استلام شراء (غير محدد) — انقلها للموقع بدل ما تضاعفها
      let remaining = qty;
      const unplacedRows = loadInventory().filter((r) => {
        const code = r.productCode || r.id;
        if (code !== sku && r.id !== sku) return false;
        return (Number(r.qty) || 0) > 0 && isUnplacedLocation(r.bayName, r.shelfName);
      });
      for (const row of unplacedRows) {
        if (remaining <= 0) break;
        const move = Math.min(remaining, Number(row.qty) || 0);
        if (move <= 0) continue;
        dispenseStock({
          sku,
          productName: placeProduct.nameAr,
          qty: move,
          refType: "transfer",
          refId: `${refId}-OUT`,
          warehouseId: row.warehouseCode,
          warehouseName: row.warehouseName,
          roomName: row.roomName,
          bayName: row.bayName,
          columnName: row.columnName,
          shelfName: row.shelfName,
          note: `نقل من استلام شراء إلى التسكين`,
        });
        remaining -= move;
      }
      // استلام في الرف: المنقول من «غير محدد» + أي كمية جديدة بدون شراء سابق
      receiveStock({
        sku,
        productName: placeProduct.nameAr,
        qty,
        refType: remaining < qty ? "transfer" : "opening",
        refId: `${refId}-IN`,
        warehouseId: wh?.code || wh?.id,
        warehouseName: form.warehouseName,
        roomName: form.roomName,
        bayName: form.bayName,
        columnName,
        shelfName,
        salePrice: form.salePrice ? Number(form.salePrice) : undefined,
        category: placeProduct.categoryPath || placeProduct.subCategory || "غير مصنف",
        unit: placeProduct.unitPiece || placeProduct.preferredUnit || "قطعة",
        note: placingOnSide
          ? `تسكين جانب: ${form.warehouseName} ← ${form.roomName} ← ${form.bayName}`
          : `تسكين: ${form.warehouseName} ← ${form.roomName} ← ${form.bayName} ← ${columnName} ← ${shelfName}`,
      });
      const stillUnplaced = getUnplacedQty(sku);
      const catalogRows = loadCatalog(DEFAULT_CATALOG);
      saveCatalog(
        catalogRows.map((p) => {
          if (p.id !== placeProduct.id) return p;
          return {
            ...p,
            showInSales: true,
            notForSale: false,
            pendingPlacement: stillUnplaced > 0,
          };
        })
      );
      if (stillUnplaced <= 0) markProductPlaced(placeProduct.id);
      upsertProductLocationFromPlacement({
        productId: placeProduct.id,
        sku,
        name: placeProduct.nameAr,
        warehouseId: wh?.id,
        warehouseName: form.warehouseName,
        roomName: form.roomName,
        bayName: form.bayName,
        columnName,
        shelfName,
        qty,
      });
      recomputeWarehouseOccupancy();
      window.dispatchEvent(new Event("erp-product-locations-updated"));
      toast.success(
        stillUnplaced > 0
          ? `تم تسكين جزء من «${placeProduct.nameAr}» — متبقي ${stillUnplaced} بانتظار التسكين`
          : `تم تسكين «${placeProduct.nameAr}» في ${form.warehouseName} ← ${form.bayName} ← ${form.shelfName}`
      );
      setPlaceProduct(null);
      setCatalogTick((t) => t + 1);
      refreshPending();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const list = unplaced.length ? unplaced : pending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="تسكين المنتجات"
        subtitle="مخزن ورفوف وباكيات وجوانب ظاهرة في مخطط ثلاثي الأبعاد — تسكين بالذكاء الاصطناعي أو يدوياً"
      />
      <Tabs value={tab} onValueChange={setTab} dir="rtl">
        <TabsList>
          <TabsTrigger value="ai">تسكين بالذكاء الاصطناعي</TabsTrigger>
          <TabsTrigger value="manual">تسكين يدوي</TabsTrigger>
        </TabsList>
        <TabsContent value="ai">
          <SlottingWorkspace onRequestManual={() => setTab("manual")} />
        </TabsContent>
        <TabsContent value="manual">

      <div>
        <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
          منتجات بانتظار التسكين
          <Badge variant="secondary">{list.length}</Badge>
        </h2>
        {list.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground text-sm">
              <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
              مفيش منتجات بانتظار التسكين.{" "}
              <Link to="/purchases/invoices" className="text-primary underline">
                فواتير الشراء
              </Link>
              {" · "}
              <Link to="/products/new" className="text-primary underline">
                أضف منتجاً جديداً
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => {
              const pendingQty = catalogUnplacedQty(p);
              return (
              <Card key={p.id} className="border-primary/20 hover:border-primary/50 transition-colors">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{p.nameAr}</CardTitle>
                  <p className="text-xs text-muted-foreground font-mono" dir="ltr">
                    {p.sku || p.id}
                  </p>
                  {pendingQty > 0 ? (
                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                      كمية بانتظار التسكين: {pendingQty.toLocaleString("ar-EG")}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground mt-1">منتج جديد — لم يُسكَّن بعد</p>
                  )}
                  {p.supplierCodes?.length ? (
                    <p className="text-[11px] text-muted-foreground" dir="ltr">
                      أكواد الموردين: {p.supplierCodes.join(" · ")}
                    </p>
                  ) : null}
                </CardHeader>
                <CardContent>
                  <Button size="sm" className="w-full gap-1" onClick={() => openPlace(p)}>
                    <MapPin className="h-4 w-4" />
                    تسكين في المخزن
                  </Button>
                </CardContent>
              </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!placeProduct} onOpenChange={(v) => !v && setPlaceProduct(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تسكين — {placeProduct?.nameAr}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground font-mono" dir="ltr">
              {placeProduct ? resolveProductSku(placeProduct) : ""}
            </p>
            <div>
              <Label>فرع النشاط</Label>
              <Select
                value={form.branchId || "all"}
                onValueChange={(v) => {
                  const branchId = v === "all" ? "" : v;
                  const list =
                    branchId
                      ? warehouseStructure.filter(
                          (w) =>
                            branches.find((b) => b.id === branchId)?.warehouseIds.includes(w.id) ||
                            w.branchId === branchId
                        )
                      : warehouseStructure;
                  const first = list[0];
                  setForm((f) => ({
                    ...f,
                    branchId,
                    warehouseName: first?.name ?? "",
                    roomName: "",
                    bayName: "",
                    columnName: "",
                    shelfName: "",
                  }));
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر فرع النشاط أولاً" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">كل الفروع</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>المخزن</Label>
              <Select
                value={form.warehouseName}
                onValueChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    warehouseName: v,
                    roomName: "",
                    bayName: "",
                    columnName: "",
                    shelfName: "",
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر المخزن" />
                </SelectTrigger>
                <SelectContent>
                  {warehousesInBranch.map((w) => (
                    <SelectItem key={w.id || w.name} value={w.name}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الغرفة</Label>
              <Select
                value={form.roomName}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, roomName: v, bayName: "", columnName: "", shelfName: "" }))
                }
                disabled={!wh}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الغرفة" />
                </SelectTrigger>
                <SelectContent>
                  {(wh?.rooms || []).map((r) => (
                    <SelectItem key={r.id || r.name} value={r.name}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الباكية أو الجانب</Label>
              <Select
                value={form.bayName}
                onValueChange={(v) => {
                  const selected = room?.bays.find((b) => b.name === v);
                  if (isSideBay(selected)) {
                    const side = sideLocationFields();
                    setForm((f) => ({
                      ...f,
                      bayName: v,
                      columnName: side.columnName,
                      shelfName: side.shelfName,
                    }));
                  } else {
                    setForm((f) => ({ ...f, bayName: v, columnName: "", shelfName: "" }));
                  }
                }}
                disabled={!room}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر باكية أو جانب" />
                </SelectTrigger>
                <SelectContent>
                  {(room?.bays || []).map((b) => (
                    <SelectItem key={b.id || b.name} value={b.name}>
                      {b.name} ({bayKindLabel(b.bayKind)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {bayIsSide ? (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
                تم اختيار <strong>جانب</strong> — التخزين مباشر بدون عمود أو رف.
              </div>
            ) : (
              <>
            <div>
              <Label>العمود</Label>
              <Select
                value={form.columnName}
                onValueChange={(v) => setForm((f) => ({ ...f, columnName: v, shelfName: "" }))}
                disabled={!bay}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر العمود" />
                </SelectTrigger>
                <SelectContent>
                  {(bay?.columns || []).map((c) => (
                    <SelectItem key={c.id || c.name} value={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الرف</Label>
              <Select
                value={form.shelfName}
                onValueChange={(v) => setForm((f) => ({ ...f, shelfName: v }))}
                disabled={!columnObj}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الرف" />
                </SelectTrigger>
                <SelectContent>
                  {(columnObj?.slots || []).map((s) => (
                    <SelectItem key={s.id || s.name} value={s.name}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
              </>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>الكمية</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.qty}
                  onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                />
              </div>
              <div>
                <Label>سعر البيع</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.salePrice}
                  onChange={(e) => setForm((f) => ({ ...f, salePrice: e.target.value }))}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlaceProduct(null)}>
              إلغاء
            </Button>
            <Button onClick={doPlace}>تأكيد التسكين</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
        </TabsContent>
      </Tabs>
    </div>
  );
}
