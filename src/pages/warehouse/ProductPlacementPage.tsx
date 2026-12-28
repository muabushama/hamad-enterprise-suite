import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
import { Package, MapPin, Plus, Trash2, Sparkles, Hand } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { toast } from "sonner";
import {
  catalogProductsPendingPlacement,
  catalogUnplacedQty,
  loadCatalog,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import { resolveProductSku } from "@/lib/inventorySync";
import { placeCatalogProduct } from "@/lib/productPlacement";
import {
  DEFAULT_COLUMN_NAME,
  isSideBay,
  sideLocationFields,
  bayKindLabel,
} from "@/lib/warehouses";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { filterBranchesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SlottingWorkspace } from "@/components/slotting/SlottingWorkspace";

type PlaceLine = {
  key: string;
  warehouseName: string;
  roomName: string;
  bayName: string;
  columnName: string;
  shelfName: string;
  qty: string;
};

function emptyLine(key: string, qty = ""): PlaceLine {
  return { key, warehouseName: "", roomName: "", bayName: "", columnName: "", shelfName: "", qty };
}

export default function ProductPlacementPage() {
  const { isAdmin, accessScope } = useAuth();
  const [searchParams] = useSearchParams();
  const warehouseStructure = useWarehouseStructure();
  const [tab, setTab] = useState(() => (searchParams.get("tab") === "manual" || searchParams.get("productId") ? "manual" : "ai"));
  const [catalogTick, setCatalogTick] = useState(0);
  const [placeProduct, setPlaceProduct] = useState<CatalogProduct | null>(null);
  const [branchId, setBranchId] = useState("");
  const [lines, setLines] = useState<PlaceLine[]>([emptyLine("l-1")]);
  const branches = useMemo(
    () => filterBranchesByScope(loadActivityBranches().filter((b) => b.isActive), accessScope, isAdmin),
    [accessScope, isAdmin],
  );
  const warehousesInBranch = useMemo(() => {
    if (!branchId) return warehouseStructure;
    const br = branches.find((b) => b.id === branchId);
    if (!br) return warehouseStructure;
    return warehouseStructure.filter(
      (w) => br.warehouseIds.includes(w.id) || w.branchId === branchId
    );
  }, [branchId, branches, warehouseStructure]);

  const list = useMemo(() => catalogProductsPendingPlacement(), [catalogTick]);
  const pendingTotal = placeProduct ? catalogUnplacedQty(placeProduct) : 0;
  const allocated = lines.reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const leftover = Math.max(0, pendingTotal - allocated);

  const fillLineFromWarehouse = (warehouseName: string, qty: string): PlaceLine => {
    const w = warehousesInBranch.find((x) => x.name === warehouseName) || warehouseStructure.find((x) => x.name === warehouseName);
    const r = w?.rooms[0];
    const b = r?.bays[0];
    const side = isSideBay(b);
    const sideFields = sideLocationFields();
    const col0 = b?.columns?.[0];
    const s = col0?.slots[0];
    return {
      key: `l-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      warehouseName: w?.name ?? warehouseName,
      roomName: r?.name ?? "",
      bayName: b?.name ?? "",
      columnName: side ? sideFields.columnName : col0?.name ?? DEFAULT_COLUMN_NAME,
      shelfName: side ? sideFields.shelfName : s?.name ?? "",
      qty,
    };
  };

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
    const pendingQty = catalogUnplacedQty(p);
    const fallbackQty = Math.max(1, Number(p.openingQty) || 1);
    setPlaceProduct(p);
    setBranchId(preferredBranch);
    setLines([fillLineFromWarehouse(w?.name ?? "", String(pendingQty > 0 ? pendingQty : fallbackQty))]);
  };

  const autoOpenedId = useRef<string | null>(null);
  useEffect(() => {
    const pid = searchParams.get("productId");
    if (searchParams.get("tab") === "manual" || pid) setTab("manual");
    if (!pid || autoOpenedId.current === pid) return;
    const hit =
      catalogProductsPendingPlacement().find((p) => p.id === pid) ||
      loadCatalog().find((p) => p.id === pid);
    if (!hit) return;
    autoOpenedId.current = pid;
    openPlace(hit);
  }, [searchParams]);

  const patchLine = (key: string, patch: Partial<PlaceLine>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const doPlace = () => {
    if (!placeProduct) return;
    const ready = lines
      .map((l) => ({ ...l, qty: Number(l.qty) || 0 }))
      .filter((l) => l.qty > 0);
    if (!ready.length || ready.some((l) => !l.warehouseName)) {
      toast.error("حدد المخزن وكمية صحيحة لكل مكان");
      return;
    }
    if (allocated > pendingTotal && pendingTotal > 0) {
      toast.error(`مجموع الكميات (${allocated}) أكبر من المتبقي للتسكين (${pendingTotal})`);
      return;
    }
    try {
      const result = placeCatalogProduct(
        placeProduct,
        ready.map((l) => {
          const wh = warehouseStructure.find((w) => w.name === l.warehouseName);
          const room = wh?.rooms.find((r) => r.name === l.roomName);
          const bay = room?.bays.find((b) => b.name === l.bayName);
          const side = isSideBay(bay);
          const sideFields = sideLocationFields();
          const columnName = side ? sideFields.columnName : l.columnName;
          const shelfName = side ? sideFields.shelfName : l.shelfName;
          return {
            warehouseName: l.warehouseName,
            warehouseId: wh?.id,
            warehouseCode: wh?.code || wh?.id,
            roomName: l.roomName,
            bayName: l.bayName,
            columnName,
            shelfName,
            qty: l.qty,
          };
        }),
      );
      toast.success(
        result.stillUnplaced > 0
          ? `تم تسكين ${result.placed} من «${placeProduct.nameAr}» — متبقي ${result.stillUnplaced} بانتظار التسكين`
          : `تم تسكين «${placeProduct.nameAr}» بالكامل وخرج من قائمة الانتظار`
      );
      setPlaceProduct(null);
      setCatalogTick((t) => t + 1);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="تسكين المنتجات"
        subtitle="حدد مكان كل صنف في المخزن — بالذكاء الاصطناعي أو يدوياً حسب الغرفة والباكية والرف"
      />
      <Tabs value={tab} onValueChange={setTab} dir="rtl" className="space-y-5">
        <TabsList>
          <TabsTrigger value="ai" className="gap-2">
            <Sparkles className="h-4 w-4" />
            تسكين بالذكاء الاصطناعي
          </TabsTrigger>
          <TabsTrigger value="manual" className="gap-2">
            <Hand className="h-4 w-4" />
            تسكين يدوي
          </TabsTrigger>
        </TabsList>
        <TabsContent value="ai" className="mt-0">
          <SlottingWorkspace onRequestManual={() => setTab("manual")} />
        </TabsContent>
        <TabsContent value="manual" className="mt-0 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard title="منتجات بانتظار التسكين" value={String(list.length)} icon={Package} />
            <StatCard
              title="إجمالي الكمية المنتظرة"
              value={list.reduce((s, p) => s + catalogUnplacedQty(p), 0).toLocaleString("ar-EG")}
              icon={MapPin}
            />
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold">اختر منتجاً وحدد مكانه في المخزن</h2>
            {list.length === 0 ? (
              <Card className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)]">
                <CardContent className="py-12 text-center text-sm text-muted-foreground">
                  <Package className="mx-auto mb-3 h-10 w-10 opacity-40" />
                  مفيش منتجات بانتظار التسكين.{" "}
                  <Link to="/purchases/invoices/local" className="text-primary underline">
                    فواتير الشراء
                  </Link>
                  {" · "}
                  <Link to="/products/new" className="text-primary underline">
                    أضف منتجاً جديداً
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((p) => {
                  const pendingQty = catalogUnplacedQty(p);
                  return (
                    <Card key={p.id} className="border-border/70 shadow-[0_8px_30px_rgba(15,40,80,0.05)] transition-shadow hover:shadow-[0_14px_36px_rgba(15,40,80,0.09)]">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base">{p.nameAr}</CardTitle>
                        <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                          {p.sku || p.id}
                        </p>
                        <p className="mt-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
                          كمية بانتظار التسكين: {pendingQty.toLocaleString("ar-EG")}
                        </p>
                        {p.supplierCodes?.length ? (
                          <p className="text-[11px] text-muted-foreground" dir="ltr">
                            أكواد الموردين: {p.supplierCodes.join(" · ")}
                          </p>
                        ) : null}
                      </CardHeader>
                      <CardContent>
                        <Button size="sm" className="w-full rounded-full gap-1" onClick={() => openPlace(p)}>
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
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>تسكين — {placeProduct?.nameAr}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                  {placeProduct ? resolveProductSku(placeProduct) : ""}
                </p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-sky-50 px-3 py-2 dark:bg-sky-950/20">
                    <p className="text-[11px] text-muted-foreground">بانتظار التسكين</p>
                    <p className="text-lg font-extrabold text-sky-600">{pendingTotal.toLocaleString("ar-EG")}</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 px-3 py-2 dark:bg-emerald-950/20">
                    <p className="text-[11px] text-muted-foreground">الموزّع</p>
                    <p className="text-lg font-extrabold text-emerald-600">{allocated.toLocaleString("ar-EG")}</p>
                  </div>
                  <div className="rounded-2xl bg-amber-50 px-3 py-2 dark:bg-amber-950/20">
                    <p className="text-[11px] text-muted-foreground">المتبقي</p>
                    <p className="text-lg font-extrabold text-amber-600">{leftover.toLocaleString("ar-EG")}</p>
                  </div>
                </div>
                <div>
                  <Label>فرع النشاط</Label>
                  <Select
                    value={branchId || "all"}
                    onValueChange={(v) => {
                      const next = v === "all" ? "" : v;
                      const listWh =
                        next
                          ? warehouseStructure.filter(
                              (w) =>
                                branches.find((b) => b.id === next)?.warehouseIds.includes(w.id) ||
                                w.branchId === next
                            )
                          : warehouseStructure;
                      setBranchId(next);
                      const first = listWh[0]?.name ?? "";
                      setLines((prev) =>
                        prev.map((l) =>
                          first && !listWh.some((w) => w.name === l.warehouseName)
                            ? { ...l, warehouseName: first, roomName: "", bayName: "", columnName: "", shelfName: "" }
                            : l
                        )
                      );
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

                {lines.map((line, idx) => {
                  const wh = warehousesInBranch.find((w) => w.name === line.warehouseName);
                  const room = wh?.rooms.find((r) => r.name === line.roomName);
                  const bay = room?.bays.find((b) => b.name === line.bayName);
                  const bayIsSide = isSideBay(bay);
                  const columnObj = bayIsSide
                    ? undefined
                    : bay?.columns.find((c) => c.name === line.columnName) ?? bay?.columns[0];
                  return (
                    <div key={line.key} className="space-y-3 rounded-2xl border border-border/70 bg-muted/20 p-4">
                      <div className="flex items-center justify-between">
                        <Label>المكان {idx + 1}</Label>
                        {lines.length > 1 && (
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setLines((p) => p.filter((x) => x.key !== line.key))}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div>
                          <Label className="text-xs">المخزن</Label>
                          <Select
                            value={line.warehouseName}
                            onValueChange={(v) =>
                              patchLine(line.key, { warehouseName: v, roomName: "", bayName: "", columnName: "", shelfName: "" })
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
                          <Label className="text-xs">الكمية في المكان ده</Label>
                          <Input
                            type="number"
                            min={1}
                            value={line.qty}
                            onChange={(e) => patchLine(line.key, { qty: e.target.value })}
                          />
                        </div>
                        <div>
                          <Label className="text-xs">الغرفة</Label>
                          <Select
                            value={line.roomName}
                            onValueChange={(v) =>
                              patchLine(line.key, { roomName: v, bayName: "", columnName: "", shelfName: "" })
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
                          <Label className="text-xs">الباكية أو الجانب</Label>
                          <Select
                            value={line.bayName}
                            onValueChange={(v) => {
                              const selected = room?.bays.find((b) => b.name === v);
                              if (isSideBay(selected)) {
                                const side = sideLocationFields();
                                patchLine(line.key, { bayName: v, columnName: side.columnName, shelfName: side.shelfName });
                              } else {
                                patchLine(line.key, { bayName: v, columnName: "", shelfName: "" });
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
                        {!bayIsSide && (
                          <>
                            <div>
                              <Label className="text-xs">العمود</Label>
                              <Select
                                value={line.columnName}
                                onValueChange={(v) => patchLine(line.key, { columnName: v, shelfName: "" })}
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
                              <Label className="text-xs">الرف</Label>
                              <Select
                                value={line.shelfName}
                                onValueChange={(v) => patchLine(line.key, { shelfName: v })}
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
                      </div>
                      {bayIsSide && (
                        <p className="text-xs text-muted-foreground">جانب — التخزين مباشر بدون عمود أو رف.</p>
                      )}
                    </div>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    const first = lines[0];
                    setLines((prev) => [
                      ...prev,
                      fillLineFromWarehouse(first?.warehouseName || warehousesInBranch[0]?.name || "", leftover ? String(leftover) : ""),
                    ]);
                  }}
                >
                  <Plus className="h-4 w-4 ml-1" />
                  مكان تاني بكمية مختلفة
                </Button>
              </div>
              <DialogFooter>
                <Button variant="outline" className="rounded-full" onClick={() => setPlaceProduct(null)}>
                  إلغاء
                </Button>
                <Button className="rounded-full" onClick={doPlace}>تأكيد التسكين</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>
      </Tabs>
    </div>
  );
}
