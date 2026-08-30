import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, Boxes, Info, Sparkles, XCircle } from "lucide-react";
import {
  ContainerViewer,
  DEFAULT_VIEWER_SETTINGS,
  type ViewerSettings,
} from "@/components/container3d/ContainerViewer";
import { ViewerToolbar } from "@/components/container3d/ViewerToolbar";
import { ContainerStatsPanel } from "@/components/container3d/ContainerStatsPanel";
import { LoadingSequencePanel } from "@/components/container3d/LoadingSequencePanel";
import { ProductLinesPanel } from "@/components/container3d/ProductLinesPanel";
import { ContainerChat } from "@/components/container3d/ContainerChat";
import { EmptySpacePanel } from "@/components/container3d/EmptySpacePanel";
import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type {
  OptimizationResult,
  OptimizationStrategy,
  ShipmentLine,
} from "@/lib/container/engineTypes";
import { analyzeEmptySpaces, type AnalyzedSpace } from "@/lib/container/emptySpace";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

export function PlanWorkspace({
  lines,
  containerTypes,
  result,
  strategy,
  onApplyResult,
  headerExtra,
}: {
  lines: ShipmentLine[];
  containerTypes: ContainerType[];
  result: OptimizationResult;
  strategy: OptimizationStrategy;
  onApplyResult?: (result: OptimizationResult) => void;
  headerExtra?: React.ReactNode;
}) {
  const [activeIndex, setActiveIndex] = useState(result.containers[0]?.index ?? 1);
  const [settings, setSettings] = useState<ViewerSettings>(DEFAULT_VIEWER_SETTINGS);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [selectedSpace, setSelectedSpace] = useState<AnalyzedSpace | null>(null);
  const [step, setStep] = useState<number>(Number.MAX_SAFE_INTEGER);
  const viewerRef = useRef<HTMLDivElement>(null);

  const load = useMemo(
    () => result.containers.find((c) => c.index === activeIndex) ?? result.containers[0],
    [result, activeIndex]
  );

  const spaceAnalysis = useMemo(() => (load ? analyzeEmptySpaces(load) : null), [load]);

  const loadedBySku = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of result.containers) {
      for (const b of c.blocks) map[b.sku] = (map[b.sku] ?? 0) + b.count;
    }
    return map;
  }, [result]);

  const selectedBlock = load?.blocks.find((b) => b.id === selectedBlockId) ?? null;

  if (!load) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          الخطة لا تحتوي أي حاوية محمّلة.
        </CardContent>
      </Card>
    );
  }

  const scrollToViewer = () =>
    viewerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });

  return (
    <div className="space-y-3">
      {/* ملخص الخطة */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-sm">خطة التحميل المثلى</CardTitle>
            <p className="text-xs text-muted-foreground">
              {fmtNum(result.containers.length)} حاوية · {fmtNum(result.loadedPieces)} من {fmtNum(result.totalPieces)}{" "}
              قطعة · استغلال مساحة {fmtPct(result.volumeUtilization)} · استغلال وزن {fmtPct(result.weightUtilization)} ·
              زمن الحساب {result.elapsedMs} ms
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {headerExtra}
            <Badge variant="secondary" className="text-[11px]">
              أقل عدد نظري: {fmtNum(result.theoreticalMin)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {result.reductionReason && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              <div>
                <p className="font-medium">تعذر تقليل عدد الحاويات</p>
                <p className="text-muted-foreground">{result.reductionReason.message}</p>
              </div>
            </div>
          )}
          {result.unloaded.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
              <p className="flex items-center gap-1 font-medium text-destructive">
                <XCircle className="h-3.5 w-3.5" />
                أصناف لم يتم تحميلها
              </p>
              <ul className="mt-1 space-y-0.5 text-muted-foreground">
                {result.unloaded.map((u) => (
                  <li key={u.sku}>
                    {u.name} — {fmtNum(u.qty)} قطعة · {u.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {result.containers.map((c) => (
              <Button
                key={c.index}
                size="sm"
                variant={c.index === activeIndex ? "default" : "outline"}
                className="h-8 gap-1 text-xs"
                onClick={() => {
                  setActiveIndex(c.index);
                  setSelectedBlockId(null);
                  setSelectedSpace(null);
                }}
              >
                <Boxes className="h-3.5 w-3.5" />
                حاوية {c.index} — {c.containerName}
                <span className="text-[10px] opacity-80">{fmtPct(c.volumeUtilization)}</span>
              </Button>
            ))}
          </div>

          {result.scenarios.length > 0 && (
            <details className="rounded-md border p-2 text-xs">
              <summary className="cursor-pointer font-medium">
                السيناريوهات المدروسة ({result.scenarios.length})
              </summary>
              <ul className="mt-1.5 space-y-1">
                {result.scenarios.map((s, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-1.5 border-b pb-1 last:border-0">
                    <Badge variant={s.feasible ? "default" : "secondary"} className="text-[10px]">
                      {s.containerCount} حاوية
                    </Badge>
                    <span>{s.label}</span>
                    {s.feasible ? (
                      <span className="text-muted-foreground">
                        مساحة {fmtPct(s.volumeUtilization)} · وزن {fmtPct(s.weightUtilization)} · فراغ{" "}
                        {fmtCbm(s.unusedCbm)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{s.reason}</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>

      {/* التخطيط الثلاثي */}
      <div className="grid gap-3 xl:grid-cols-[280px_minmax(0,1fr)_320px]">
        <div className="space-y-3">
          <ProductLinesPanel
            lines={lines}
            loadedBySku={loadedBySku}
            selectedProductId={selectedBlock?.productId ?? null}
            onSelect={(productId) => {
              const block = load.blocks.find((b) => b.productId === productId);
              if (block) setSelectedBlockId(block.id);
            }}
            title="أصناف الشحنة"
          />
        </div>

        <div className="space-y-2" ref={viewerRef}>
          <ViewerToolbar settings={settings} onChange={setSettings} />
          <ContainerViewer
            container={load.container}
            blocks={load.blocks}
            settings={settings}
            selectedBlockId={selectedBlockId}
            onSelectBlock={setSelectedBlockId}
            sequenceLimit={step === Number.MAX_SAFE_INTEGER ? undefined : step}
            spaces={spaceAnalysis?.spaces}
            selectedSpaceId={selectedSpace?.id ?? null}
            onSelectSpace={(s) => setSelectedSpace(s)}
            className="h-[520px] w-full rounded-xl border bg-slate-100"
          />
          {selectedBlock && (
            <Card>
              <CardContent className="grid gap-2 p-3 text-xs md:grid-cols-3">
                <div className="md:col-span-3">
                  <p className="font-semibold">{selectedBlock.name}</p>
                  <p className="text-[11px] text-muted-foreground" dir="ltr">
                    {selectedBlock.sku} · orientation {selectedBlock.orientation}
                  </p>
                </div>
                <Info2 label="الموضع (mm)" value={`X ${Math.round(selectedBlock.x)} · Y ${Math.round(selectedBlock.y)} · Z ${Math.round(selectedBlock.z)}`} />
                <Info2
                  label="أبعاد القطعة (mm)"
                  value={`${Math.round(selectedBlock.itemL)} × ${Math.round(selectedBlock.itemW)} × ${Math.round(selectedBlock.itemH)}`}
                />
                <Info2
                  label="الدوران"
                  value={`X ${selectedBlock.rotation.x}° · Y ${selectedBlock.rotation.y}° · Z ${selectedBlock.rotation.z}°`}
                />
                <Info2 label="عدد القطع" value={`${fmtNum(selectedBlock.count)} (${selectedBlock.nx}×${selectedBlock.ny}×${selectedBlock.nz})`} />
                <Info2 label="الوزن" value={`${fmtKg(selectedBlock.totalWeightKg)} · وزن فوقه ${fmtKg(selectedBlock.weightAboveKg)}`} />
                <Info2 label="ترتيب التحميل" value={`الخطوة ${selectedBlock.sequence}`} />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-3">
          <ContainerStatsPanel load={load} />
          <LoadingSequencePanel
            load={load}
            step={step === Number.MAX_SAFE_INTEGER ? load.blocks.length : step}
            onStepChange={setStep}
            selectedBlockId={selectedBlockId}
            onSelectBlock={setSelectedBlockId}
          />
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {spaceAnalysis && (
          <EmptySpacePanel
            load={load}
            lines={lines}
            analysis={spaceAnalysis}
            selectedSpace={selectedSpace}
            onSelectSpace={(s) => {
              setSelectedSpace(s);
              setSettings((prev) => ({ ...prev, showSpaces: true }));
            }}
          />
        )}
        <ContainerChat
          context={{
            lines,
            containerTypes,
            result,
            strategy,
            activeContainerIndex: activeIndex,
            selectedSpaceId: selectedSpace?.id ?? null,
          }}
          onApplyResult={onApplyResult}
          onFocusContainer={(index) => setActiveIndex(index)}
          onShowPlan={scrollToViewer}
        />
      </div>
    </div>
  );
}

function Info2({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/30 p-2">
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Info className="h-3 w-3" />
        {label}
      </p>
      <p className="font-medium" dir="ltr">
        {value}
      </p>
    </div>
  );
}
