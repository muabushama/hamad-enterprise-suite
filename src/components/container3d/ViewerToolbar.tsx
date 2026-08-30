import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  Box,
  Boxes,
  Eye,
  EyeOff,
  Flame,
  Grid3x3,
  Maximize2,
  Move3d,
  Scissors,
  Tag,
} from "lucide-react";
import type { ViewerSettings, ViewPreset, WallMode } from "@/components/container3d/ContainerViewer";

const VIEWS: Array<{ id: ViewPreset; label: string }> = [
  { id: "iso", label: "منظور" },
  { id: "top", label: "أعلى" },
  { id: "front", label: "أمامي" },
  { id: "side", label: "جانبي" },
];

const WALLS: Array<{ id: WallMode; label: string; icon: typeof Eye }> = [
  { id: "solid", label: "جدران معتمة", icon: Box },
  { id: "transparent", label: "جدران شفافة", icon: Eye },
  { id: "hidden", label: "إخفاء الجدران", icon: EyeOff },
  { id: "cutaway", label: "قطع مقطعي", icon: Scissors },
];

export function ViewerToolbar({
  settings,
  onChange,
  onFullscreen,
  extra,
}: {
  settings: ViewerSettings;
  onChange: (next: ViewerSettings) => void;
  onFullscreen?: () => void;
  extra?: React.ReactNode;
}) {
  const set = <K extends keyof ViewerSettings>(key: K, value: ViewerSettings[K]) =>
    onChange({ ...settings, [key]: value });

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-card p-2">
      <div className="flex items-center gap-1 rounded-md border p-0.5">
        {VIEWS.map((v) => (
          <Button
            key={v.id}
            size="sm"
            variant={settings.view === v.id ? "default" : "ghost"}
            className="h-7 px-2 text-xs"
            onClick={() => set("view", v.id)}
          >
            {v.label}
          </Button>
        ))}
      </div>

      <div className="flex items-center gap-1 rounded-md border p-0.5">
        {WALLS.map((w) => {
          const Icon = w.icon;
          return (
            <Button
              key={w.id}
              size="sm"
              variant={settings.wallMode === w.id ? "default" : "ghost"}
              className="h-7 px-2 text-xs gap-1"
              title={w.label}
              onClick={() => set("wallMode", w.id)}
            >
              <Icon className="h-3.5 w-3.5" />
            </Button>
          );
        })}
      </div>

      <Toggle
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        pressed={settings.wireframe}
        onPressedChange={(v) => set("wireframe", v)}
        title="شبكي"
      >
        <Grid3x3 className="h-3.5 w-3.5" />
        شبكي
      </Toggle>

      <Toggle
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        pressed={settings.showHeatmap}
        onPressedChange={(v) => set("showHeatmap", v)}
        title="خريطة حرارة الوزن"
      >
        <Flame className="h-3.5 w-3.5" />
        حرارة الوزن
      </Toggle>

      <Toggle
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        pressed={settings.showSpaces}
        onPressedChange={(v) => set("showSpaces", v)}
        title="إظهار الفراغات"
      >
        <Boxes className="h-3.5 w-3.5" />
        الفراغات
      </Toggle>

      <Toggle
        size="sm"
        className="h-7 gap-1 px-2 text-xs"
        pressed={settings.showLabels}
        onPressedChange={(v) => set("showLabels", v)}
        title="أكواد الأصناف"
      >
        <Tag className="h-3.5 w-3.5" />
        الأكواد
      </Toggle>

      {extra}

      {onFullscreen && (
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={onFullscreen}>
          <Maximize2 className="h-3.5 w-3.5" />
          شاشة كاملة
        </Button>
      )}

      <span className="ms-auto flex items-center gap-1 text-[11px] text-muted-foreground">
        <Move3d className="h-3.5 w-3.5" />
        عجلة للتقريب · سحب للدوران · زر أوسط للتحريك
      </span>
    </div>
  );
}
