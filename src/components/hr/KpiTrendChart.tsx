import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { KpiTrendPoint } from "@/lib/hrKpiEngine";

export function KpiTrendChart({ points, height = 260 }: { points: KpiTrendPoint[]; height?: number }) {
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 10, right: 12, left: 0, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-25} height={56} />
          <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} width={36} />
          <Tooltip
            formatter={(v: number) => [v.toLocaleString("ar-EG", { maximumFractionDigits: 1 }), "الدرجة"]}
            contentStyle={{ fontSize: 12, direction: "rtl" }}
          />
          <Line
            type="monotone"
            dataKey="score"
            name="الدرجة"
            stroke="#0ea5e9"
            strokeWidth={3}
            dot={{ r: 3, fill: "#0ea5e9" }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
