import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { ContainerLoad } from "@/lib/container/engineTypes";
import { buildLoadingSequence } from "@/lib/container/sequence";
import { fmtKg, fmtNum } from "@/lib/container/units";

export function LoadingSequencePanel({
  load,
  step,
  onStepChange,
  onSelectBlock,
  selectedBlockId,
}: {
  load: ContainerLoad;
  step: number;
  onStepChange: (step: number) => void;
  onSelectBlock?: (id: string) => void;
  selectedBlockId?: string | null;
}) {
  const steps = buildLoadingSequence(load);
  const max = steps.length;
  const [playing, setPlaying] = useState(false);

  // المحاكاة: نزيد الخطوة كل 450ms حتى النهاية
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      onStepChange(Math.min(max, step + 1));
      if (step + 1 >= max) setPlaying(false);
    }, 450);
    return () => window.clearInterval(id);
  }, [playing, step, max, onStepChange]);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">ترتيب التحميل</CardTitle>
        <p className="text-xs text-muted-foreground">
          {fmtNum(max)} خطوة — شغّل المحاكاة لعرض المنتجات بالترتيب الفعلي داخل الحاوية
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => setPlaying((p) => !p)}>
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? "إيقاف" : "محاكاة التحميل"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => {
              setPlaying(false);
              onStepChange(0);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            من البداية
          </Button>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => onStepChange(max)}>
            عرض الكل
          </Button>
          <span className="ms-auto text-xs text-muted-foreground">
            {fmtNum(Math.min(step, max))} / {fmtNum(max)}
          </span>
        </div>

        <Slider
          value={[Math.min(step, max)]}
          min={0}
          max={max}
          step={1}
          onValueChange={(v) => {
            setPlaying(false);
            onStepChange(v[0] ?? 0);
          }}
        />

        <ScrollArea className="h-56">
          <ol className="space-y-1 pe-2 text-xs">
            {steps.map((s) => {
              const active = s.order <= step;
              return (
                <li key={s.blockId}>
                  <button
                    type="button"
                    onClick={() => onSelectBlock?.(s.blockId)}
                    className={`flex w-full items-start gap-2 rounded-md border p-2 text-right transition ${
                      selectedBlockId === s.blockId
                        ? "border-primary bg-primary/5"
                        : active
                          ? "bg-muted/50"
                          : "opacity-50"
                    }`}
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold">
                      {s.order}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.name}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {s.sku} · {fmtNum(s.count)} قطعة · {s.zone} · {fmtKg(s.weightKg)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
