import { PolarAngleAxis, RadialBar, RadialBarChart, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import type { KpiGrade } from "@/lib/hrKpiSettings";

export function KpiScoreDial({
  score,
  grade,
  size = "lg",
  caption,
}: {
  score: number;
  grade: KpiGrade;
  size?: "sm" | "lg";
  caption?: string;
}) {
  const height = size === "lg" ? 220 : 132;
  const data = [{ name: "score", value: Math.max(0, Math.min(100, score)), fill: grade.hex }];

  return (
    <div className={cn("relative rounded-2xl border p-3", grade.tint)}>
      <div style={{ height }} dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <RadialBarChart
            data={data}
            innerRadius={size === "lg" ? "72%" : "66%"}
            outerRadius="100%"
            startAngle={90}
            endAngle={-270}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
            <RadialBar dataKey="value" background={{ fill: "hsl(var(--muted))" }} cornerRadius={12} />
          </RadialBarChart>
        </ResponsiveContainer>
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5">
        <span className={cn("font-extrabold tabular-nums", size === "lg" ? "text-5xl" : "text-3xl", grade.text)}>
          {score.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}
        </span>
        <span className={cn("font-bold", size === "lg" ? "text-base" : "text-xs", grade.text)}>{grade.label}</span>
        {caption && <span className="text-[10px] text-muted-foreground">{caption}</span>}
      </div>
    </div>
  );
}
