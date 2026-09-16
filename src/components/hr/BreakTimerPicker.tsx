import { cn } from "@/lib/utils";

export const BREAK_TIMER_PRESETS = [
  { label: "15 دقيقة", minutes: 15 },
  { label: "30 دقيقة", minutes: 30 },
  { label: "45 دقيقة", minutes: 45 },
  { label: "ساعة", minutes: 60 },
  { label: "ساعة ونص", minutes: 90 },
  { label: "ساعتين", minutes: 120 },
];

export function BreakTimerPicker({
  openTimer,
  minutes,
  onChange,
}: {
  openTimer: boolean;
  minutes: number;
  onChange: (next: { openTimer: boolean; minutes: number }) => void;
}) {
  return (
    <div className="space-y-3">
      <Labelish>مدة الراحة — تايمر، مش تقويم</Labelish>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BREAK_TIMER_PRESETS.map((p) => {
          const active = !openTimer && minutes === p.minutes;
          return (
            <button
              key={p.minutes}
              type="button"
              onClick={() => onChange({ openTimer: false, minutes: p.minutes })}
              className={cn(
                "rounded-xl border px-3 py-3 text-sm font-extrabold transition",
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-zinc-300 bg-white text-zinc-950 hover:border-primary/50",
              )}
            >
              {p.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange({ openTimer: true, minutes: 0 })}
          className={cn(
            "rounded-xl border px-3 py-3 text-sm font-extrabold transition sm:col-span-3",
            openTimer
              ? "border-amber-600 bg-amber-500 text-white"
              : "border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-500",
          )}
        >
          تايمر مفتوح — أبدأ الآن ومن غير مدة محددة
        </button>
      </div>
      <p className="text-xs font-bold text-zinc-800">
        {openTimer
          ? "التايمر المفتوح يبدأ اليوم ويفضل شغال لحد ما الإدارة تقفله أو ترجع من الراحة."
          : `المدة المختارة: ${BREAK_TIMER_PRESETS.find((p) => p.minutes === minutes)?.label || `${minutes} دقيقة`}.`}
      </p>
    </div>
  );
}

function Labelish({ children }: { children: string }) {
  return <p className="text-sm font-extrabold text-zinc-950 dark:text-white">{children}</p>;
}
