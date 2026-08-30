import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  MousePointerClick,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useContainerModule } from "@/hooks/useContainerModule";
import {
  ContainerViewer,
  DEFAULT_VIEWER_SETTINGS,
  type ViewerSettings,
} from "@/components/container3d/ContainerViewer";
import { ViewerToolbar } from "@/components/container3d/ViewerToolbar";
import { ProductLinesPanel } from "@/components/container3d/ProductLinesPanel";
import { ContainerChat } from "@/components/container3d/ContainerChat";
import { EmptySpacePanel } from "@/components/container3d/EmptySpacePanel";
import { ContainerStatsPanel } from "@/components/container3d/ContainerStatsPanel";
import { computeShipmentStats, linesFromSelection } from "@/lib/container/shipmentMath";
import { allowedOrientations } from "@/lib/container/geometry";
import { validateManualPlacement } from "@/lib/container/validation";
import { buildContainerLoad } from "@/lib/container/allocation";
import {
  analyzeEmptySpaces,
  computeFreeSpaces,
  suggestPositions,
  type AnalyzedSpace,
} from "@/lib/container/emptySpace";
import { assignLoadingSequence } from "@/lib/container/sequence";
import type { PackedBlock, ShipmentLine } from "@/lib/container/engineTypes";
import {
  latestPlanForShipment,
  nextPlanId,
  savePlan,
  upsertLoadingShipment,
} from "@/lib/container/loadPlanStorage";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

const GRID = 50;

export default function ManualLoadingPage() {
  const navigate = useNavigate();
  const { shipmentId } = useParams();
  const { shipments, catalog, activeTypes, refresh } = useContainerModule();

  const [selectedShipmentId, setSelectedShipmentId] = useState(shipmentId ?? "");
  const [containerTypeId, setContainerTypeId] = useState("");
  const [blocks, setBlocks] = useState<PackedBlock[]>([]);
  const [settings, setSettings] = useState<ViewerSettings>({ ...DEFAULT_VIEWER_SETTINGS, showLabels: true });
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedSpace, setSelectedSpace] = useState<AnalyzedSpace | null>(null);
  const [placeQty, setPlaceQty] = useState(1);
  const [status, setStatus] = useState<{ level: "valid" | "warning" | "invalid"; messages: string[] } | null>(null);

  useEffect(() => {
    if (!selectedShipmentId && shipments.length) setSelectedShipmentId(shipments[0].id);
  }, [shipments, selectedShipmentId]);

  useEffect(() => {
    if (!containerTypeId && activeTypes.length) setContainerTypeId(activeTypes[0].id);
  }, [activeTypes, containerTypeId]);

  const shipment = shipments.find((s) => s.id === selectedShipmentId);
  const container = activeTypes.find((t) => t.id === containerTypeId) ?? activeTypes[0];

  const lines = useMemo(
    () =>
      shipment
        ? linesFromSelection(
            shipment.lines.map((l) => ({ productId: l.productId, qty: l.qty })),
            catalog
          )
        : [],
    [shipment, catalog]
  );

  const stats = useMemo(() => computeShipmentStats(lines, activeTypes), [lines, activeTypes]);

  /* عند تغيير الشحنة نبدأ من آخر خطة محفوظة للحاوية الأولى إن وُجدت */
  useEffect(() => {
    if (!selectedShipmentId) {
      setBlocks([]);
      return;
    }
    const plan = latestPlanForShipment(selectedShipmentId);
    const first = plan?.result.containers[0];
    if (first) {
      setBlocks(first.blocks);
      setContainerTypeId(first.containerTypeId);
    } else {
      setBlocks([]);
    }
    setSelectedBlockId(null);
    setStatus(null);
  }, [selectedShipmentId]);

  const load = useMemo(
    () =>
      container ? buildContainerLoad(1, container, blocks, computeFreeSpaces(container, blocks)) : null,
    [container, blocks]
  );
  const analysis = useMemo(() => (load ? analyzeEmptySpaces(load) : null), [load]);

  const loadedBySku = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of blocks) map[b.sku] = (map[b.sku] ?? 0) + b.count;
    return map;
  }, [blocks]);

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;
  const selectedLine = lines.find((l) => l.productId === selectedProductId) ?? null;

  const validate = (next: PackedBlock[], moving: PackedBlock) => {
    if (!container) return;
    const res = validateManualPlacement({ blocks: next, moving, container });
    setStatus({ level: res.status, messages: res.messages });
    return res.status;
  };

  const makeBlock = (line: ShipmentLine, orientationCode: string, qty: number, at: { x: number; y: number; z: number }): PackedBlock => {
    const o = allowedOrientations(line).find((x) => x.code === orientationCode) ?? allowedOrientations(line)[0];
    const count = Math.max(1, qty);
    // نبني صفاً واحداً على الطول ثم نلتف على العرض
    const maxX = Math.max(1, Math.floor((container!.innerLengthMm - at.x) / o.l));
    const nx = Math.min(count, maxX);
    const ny = Math.max(1, Math.ceil(count / nx));
    return {
      id: `MB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      color: line.color,
      imageUrl: line.imageUrl,
      orientation: o.code,
      rotation: o.rotation,
      itemL: o.l,
      itemW: o.w,
      itemH: o.h,
      nx,
      ny,
      nz: 1,
      x: at.x,
      y: at.y,
      z: at.z,
      blockL: nx * o.l,
      blockW: ny * o.w,
      blockH: o.h,
      count: nx * ny,
      unitWeightKg: line.weightKg,
      totalWeightKg: nx * ny * line.weightKg,
      stackable: line.stackable,
      fragile: line.fragile,
      keepUpright: line.keepUpright,
      maxStackHeightMm: line.maxStackHeightMm,
      maxWeightAboveKg: line.maxWeightAboveKg,
      weightAboveKg: 0,
      sequence: blocks.length + 1,
    };
  };

  const addBlockAt = (line: ShipmentLine, at: { x: number; y: number; z: number }, orientation?: string) => {
    if (!container) return;
    const block = makeBlock(line, orientation ?? allowedOrientations(line)[0].code, placeQty, at);
    const next = [...blocks, block];
    const level = validate(next, block);
    if (level === "invalid") {
      toast({
        title: "لا يمكن الوضع هنا",
        description: "راجع رسائل التحقق على يمين الشاشة",
        variant: "destructive",
      });
      return;
    }
    setBlocks(assignLoadingSequence(next));
    setSelectedBlockId(block.id);
  };

  const placeAuto = (line: ShipmentLine) => {
    if (!load) return;
    const positions = suggestPositions({ line, load, limit: 1 });
    if (!positions.length) {
      toast({ title: "لا توجد مساحة مناسبة لهذا الصنف", variant: "destructive" });
      return;
    }
    const p = positions[0];
    addBlockAt(line, { x: p.x, y: p.y, z: p.z }, p.orientation);
  };

  const moveBlock = (blockId: string, next: { x: number; y: number; z: number }) => {
    setBlocks((prev) => {
      const moving = prev.find((b) => b.id === blockId);
      if (!moving) return prev;
      const updated = { ...moving, x: next.x, y: next.y, z: next.z };
      const list = prev.map((b) => (b.id === blockId ? updated : b));
      validate(list, updated);
      return list;
    });
  };

  const rotateBlock = () => {
    if (!selectedBlock || !container) return;
    const line = lines.find((l) => l.productId === selectedBlock.productId);
    if (!line) return;
    const options = allowedOrientations(line);
    const idx = options.findIndex((o) => o.code === selectedBlock.orientation);
    const nextO = options[(idx + 1) % options.length];
    const nx = Math.max(1, Math.floor(selectedBlock.count / Math.max(1, selectedBlock.ny)));
    const updated: PackedBlock = {
      ...selectedBlock,
      orientation: nextO.code,
      rotation: nextO.rotation,
      itemL: nextO.l,
      itemW: nextO.w,
      itemH: nextO.h,
      blockL: nx * nextO.l,
      blockW: selectedBlock.ny * nextO.w,
      blockH: selectedBlock.nz * nextO.h,
    };
    const list = blocks.map((b) => (b.id === updated.id ? updated : b));
    validate(list, updated);
    setBlocks(list);
  };

  const changeQty = (qty: number) => {
    if (!selectedBlock) return;
    const line = lines.find((l) => l.productId === selectedBlock.productId);
    if (!line) return;
    const count = Math.max(1, qty);
    const nx = Math.max(1, Math.min(count, selectedBlock.nx));
    const ny = Math.max(1, Math.ceil(count / nx));
    const updated: PackedBlock = {
      ...selectedBlock,
      nx,
      ny,
      count: nx * ny,
      blockL: nx * selectedBlock.itemL,
      blockW: ny * selectedBlock.itemW,
      totalWeightKg: nx * ny * selectedBlock.unitWeightKg,
    };
    const list = blocks.map((b) => (b.id === updated.id ? updated : b));
    validate(list, updated);
    setBlocks(list);
  };

  const removeBlock = () => {
    if (!selectedBlock) return;
    setBlocks((prev) => assignLoadingSequence(prev.filter((b) => b.id !== selectedBlock.id)));
    setSelectedBlockId(null);
    setStatus(null);
  };

  const duplicateBlock = () => {
    if (!selectedBlock || !container) return;
    const copy: PackedBlock = {
      ...selectedBlock,
      id: `MB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(container.innerLengthMm - selectedBlock.blockL, selectedBlock.x + selectedBlock.blockL),
    };
    const list = [...blocks, copy];
    const level = validate(list, copy);
    if (level === "invalid") {
      toast({ title: "لا توجد مساحة للنسخة", variant: "destructive" });
      return;
    }
    setBlocks(assignLoadingSequence(list));
    setSelectedBlockId(copy.id);
  };

  const savePlanNow = () => {
    if (!shipment || !load || !blocks.length) {
      toast({ title: "لا يوجد ما يُحفظ", variant: "destructive" });
      return;
    }
    const planId = nextPlanId();
    savePlan({
      id: planId,
      shipmentId: shipment.id,
      shipmentName: shipment.name,
      createdAt: new Date().toISOString(),
      strategy: "balanced",
      mode: "manual",
      baselineContainers: stats.expectedContainers,
      lines,
      result: {
        containers: [load],
        unloaded: lines
          .map((l) => {
            const loaded = loadedBySku[l.sku] ?? 0;
            return loaded >= l.qty
              ? null
              : { sku: l.sku, name: l.name, qty: l.qty - loaded, reason: "لم يوضع يدوياً" };
          })
          .filter(Boolean) as Array<{ sku: string; name: string; qty: number; reason: string }>,
        totalPieces: stats.pieces,
        loadedPieces: blocks.reduce((s, b) => s + b.count, 0),
        totalWeightKg: load.totalWeightKg,
        totalCbm: load.cargoCbm,
        volumeUtilization: load.volumeUtilization,
        weightUtilization: load.weightUtilization,
        strategy: "balanced",
        elapsedMs: 0,
        scenarios: [],
        theoreticalMin: 1,
      },
    });
    upsertLoadingShipment({ ...shipment, lastPlanId: planId });
    refresh();
    toast({ title: "تم حفظ خطة التحميل اليدوي" });
  };

  if (!container) {
    return (
      <Card>
        <CardContent className="p-10 text-center text-sm text-muted-foreground">
          لا توجد أنواع حاويات مفعّلة — فعّلها من صفحة «الحاويات».
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">التحميل اليدوي</h1>
          <p className="text-sm text-muted-foreground">
            اختر صنفاً ثم «ضعه بأفضل مكان» أو اسحب الكتل داخل الحاوية — التحقق من التصادم والوزن فوري
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" className="gap-1" onClick={() => navigate("/containers/ai")}>
            <Sparkles className="h-4 w-4" />
            التحميل بالذكاء الاصطناعي
          </Button>
          <Button size="sm" className="gap-1" onClick={savePlanNow}>
            <Save className="h-4 w-4" />
            حفظ الخطة
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-3 md:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">الشحنة</Label>
            <Select value={selectedShipmentId} onValueChange={setSelectedShipmentId}>
              <SelectTrigger className="h-9">
                <SelectValue placeholder="اختر شحنة" />
              </SelectTrigger>
              <SelectContent>
                {shipments.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">نوع الحاوية</Label>
            <Select value={containerTypeId} onValueChange={setContainerTypeId}>
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {activeTypes.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">الكمية عند الوضع</Label>
            <Input
              type="number"
              min={1}
              value={placeQty}
              onChange={(e) => setPlaceQty(Math.max(1, Number(e.target.value) || 1))}
              className="h-9"
            />
          </div>
          <div className="flex items-end">
            <Button
              variant="destructive"
              size="sm"
              className="h-9 w-full gap-1"
              onClick={() => {
                setBlocks([]);
                setSelectedBlockId(null);
                setStatus(null);
              }}
            >
              <Trash2 className="h-4 w-4" />
              تفريغ الحاوية
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)_320px]">
        <ProductLinesPanel
          lines={lines}
          loadedBySku={loadedBySku}
          selectedProductId={selectedProductId}
          onSelect={setSelectedProductId}
          title="المنتجات المتاحة"
          actionLabel="ضعه بأفضل مكان"
          onAction={(line) => placeAuto(line)}
        />

        <div className="space-y-2">
          <ViewerToolbar
            settings={settings}
            onChange={setSettings}
            extra={
              status ? (
                <Badge
                  variant={status.level === "valid" ? "default" : status.level === "warning" ? "secondary" : "destructive"}
                  className="gap-1 text-[11px]"
                >
                  {status.level === "valid" ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : status.level === "warning" ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <XCircle className="h-3 w-3" />
                  )}
                  {status.level === "valid" ? "صالح" : status.level === "warning" ? "تحذير" : "غير صالح"}
                </Badge>
              ) : null
            }
          />
          <ContainerViewer
            container={container}
            blocks={blocks}
            settings={settings}
            selectedBlockId={selectedBlockId}
            onSelectBlock={setSelectedBlockId}
            onMoveBlock={moveBlock}
            dragStatus={status?.level ?? null}
            spaces={analysis?.spaces}
            selectedSpaceId={selectedSpace?.id ?? null}
            onSelectSpace={setSelectedSpace}
            className="h-[520px] w-full rounded-xl border bg-slate-100"
          />

          <Card>
            <CardContent className="space-y-2 p-3">
              {selectedBlock ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold">{selectedBlock.name}</p>
                    <Badge variant="outline" className="text-[10px]">
                      {selectedBlock.orientation}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {fmtNum(selectedBlock.count)} قطعة
                    </Badge>
                    <div className="ms-auto flex gap-1">
                      <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={rotateBlock}>
                        <RotateCw className="h-3.5 w-3.5" />
                        تدوير
                      </Button>
                      <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={duplicateBlock}>
                        <Copy className="h-3.5 w-3.5" />
                        تكرار
                      </Button>
                      <Button size="sm" variant="destructive" className="h-7 gap-1 text-xs" onClick={removeBlock}>
                        <Trash2 className="h-3.5 w-3.5" />
                        إزالة
                      </Button>
                    </div>
                  </div>
                  <div className="grid gap-2 text-xs md:grid-cols-4">
                    <NumInput label="X (mm)" value={selectedBlock.x} onChange={(v) => moveBlock(selectedBlock.id, { x: v, y: selectedBlock.y, z: selectedBlock.z })} />
                    <NumInput label="Y (mm)" value={selectedBlock.y} onChange={(v) => moveBlock(selectedBlock.id, { x: selectedBlock.x, y: v, z: selectedBlock.z })} />
                    <NumInput label="Z (mm)" value={selectedBlock.z} onChange={(v) => moveBlock(selectedBlock.id, { x: selectedBlock.x, y: selectedBlock.y, z: v })} />
                    <NumInput label="الكمية" value={selectedBlock.count} onChange={changeQty} step={1} />
                  </div>
                </>
              ) : (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MousePointerClick className="h-3.5 w-3.5" />
                  اختر كتلة من داخل الحاوية للتحكم فيها، أو اختر منتجاً من اليسار واضغط «ضعه بأفضل مكان»
                </p>
              )}

              {status && (
                <ul className="space-y-0.5 rounded-md border p-2 text-[11px]">
                  {status.messages.map((m, i) => (
                    <li
                      key={i}
                      className={
                        status.level === "invalid"
                          ? "text-destructive"
                          : status.level === "warning"
                            ? "text-warning"
                            : "text-success"
                      }
                    >
                      {m}
                    </li>
                  ))}
                </ul>
              )}

              {selectedLine && load && (
                <SuggestedPositions
                  onPlace={(x, y, z, orientation) =>
                    addBlockAt(selectedLine, { x, y, z }, orientation)
                  }
                  suggestions={suggestPositions({ line: selectedLine, load, limit: 3 })}
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-3">
          {load && <ContainerStatsPanel load={load} />}
          {load && analysis && (
            <EmptySpacePanel
              load={load}
              lines={lines}
              analysis={analysis}
              selectedSpace={selectedSpace}
              onSelectSpace={(s) => {
                setSelectedSpace(s);
                setSettings((prev) => ({ ...prev, showSpaces: true }));
              }}
              onPlace={(space, productId, orientation, qty) => {
                const line = lines.find((l) => l.productId === productId);
                if (!line) return;
                setPlaceQty(qty);
                addBlockAt(line, { x: space.x, y: space.y, z: space.z }, orientation);
              }}
            />
          )}
        </div>
      </div>

      <ContainerChat
        context={{
          lines,
          containerTypes: activeTypes,
          result: load
            ? {
                containers: [load],
                unloaded: [],
                totalPieces: stats.pieces,
                loadedPieces: blocks.reduce((s, b) => s + b.count, 0),
                totalWeightKg: load.totalWeightKg,
                totalCbm: load.cargoCbm,
                volumeUtilization: load.volumeUtilization,
                weightUtilization: load.weightUtilization,
                strategy: "balanced",
                elapsedMs: 0,
                scenarios: [],
                theoreticalMin: 1,
              }
            : null,
          strategy: "balanced",
          activeContainerIndex: 1,
          selectedSpaceId: selectedSpace?.id ?? null,
        }}
      />

      {load && (
        <p className="text-xs text-muted-foreground">
          الوزن الحالي {fmtKg(load.totalWeightKg)} من {fmtKg(container.maxPayloadKg)} · الحجم {fmtCbm(load.cargoCbm)} ·
          استغلال المساحة {fmtPct(load.volumeUtilization)}
        </p>
      )}
    </div>
  );
}

function NumInput({
  label,
  value,
  onChange,
  step = GRID,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px]">{label}</Label>
      <Input
        type="number"
        step={step}
        value={Math.round(value)}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="h-7 text-xs"
      />
    </div>
  );
}

function SuggestedPositions({
  suggestions,
  onPlace,
}: {
  suggestions: ReturnType<typeof suggestPositions>;
  onPlace: (x: number, y: number, z: number, orientation: string) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <div className="rounded-md border p-2">
      <p className="text-xs font-semibold">أفضل أماكن مقترحة</p>
      <ul className="mt-1 space-y-1">
        {suggestions.map((s, i) => (
          <li key={`${s.space.id}-${s.orientation}`} className="flex items-center gap-2 text-[11px]">
            <Badge variant="secondary" className="text-[10px]">
              المكان {i + 1}
            </Badge>
            <span className="text-muted-foreground">
              {fmtPct(s.efficiencyPct)} كفاءة · {s.note}
            </span>
            <Button
              size="sm"
              variant="outline"
              className="ms-auto h-6 text-[11px]"
              onClick={() => onPlace(s.x, s.y, s.z, s.orientation)}
            >
              وضع المنتج هنا
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
