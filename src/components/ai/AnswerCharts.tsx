import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartSpec, TableSpec } from "@/lib/ai/questionEngine";

const COLORS = ["#0ea5e9", "#f97316", "#22c55e", "#8b5cf6"];

const compact = (v: number) =>
  Math.abs(v) >= 1_000_000
    ? `${(v / 1_000_000).toFixed(1)}م`
    : Math.abs(v) >= 1000
      ? `${Math.round(v / 1000)}ألف`
      : String(Math.round(v));

export function AnswerChart({ spec }: { spec: ChartSpec }) {
  return (
    <div className="rounded-lg border bg-card p-2">
      <div className="mb-1 text-xs font-semibold">{spec.title}</div>
      <div className="h-56 w-full" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          {spec.kind === "bar" ? (
            <BarChart data={spec.data} margin={{ top: 6, right: 10, left: 0, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} interval={0} angle={-18} height={52} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={compact} width={52} />
              <Tooltip formatter={(v: number) => Math.round(v).toLocaleString("ar-EG")} />
              {spec.series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} name={s.name} fill={COLORS[i % COLORS.length]} radius={[3, 3, 0, 0]} />
              ))}
            </BarChart>
          ) : (
            <LineChart data={spec.data} margin={{ top: 6, right: 10, left: 0, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} tickFormatter={compact} width={52} />
              <Tooltip formatter={(v: number) => Math.round(v).toLocaleString("ar-EG")} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {spec.series.map((s, i) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.name}
                  stroke={COLORS[i % COLORS.length]}
                  strokeWidth={2}
                  strokeDasharray={s.key === "متوقع" ? "5 4" : undefined}
                  dot={{ r: 2 }}
                  connectNulls
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function AnswerTable({ spec }: { spec: TableSpec }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="border-b bg-muted/50 px-2 py-1 text-xs font-semibold">{spec.title}</div>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-[11px]">
          <thead className="sticky top-0 bg-muted/70">
            <tr>
              {spec.columns.map((c) => (
                <th key={c} className="whitespace-nowrap p-1.5 text-right font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {spec.rows.map((row, i) => (
              <tr key={i} className="border-b last:border-0">
                {row.map((cell, j) => (
                  <td key={j} className="whitespace-nowrap p-1.5 text-right">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
