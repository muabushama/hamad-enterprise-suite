import { cn } from "@/lib/utils";
import { kpiOtherDeduction, type EmployeeKpiResult } from "@/lib/hrKpiEngine";
import type { KpiAttendancePolicy } from "@/lib/hrKpiSettings";

export type KpiBoardView = "sheet" | "cards" | "list";

const VIEW_KEY = "erp_kpi_board_view_v1";

export function loadKpiBoardView(): KpiBoardView {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (raw === "sheet" || raw === "cards" || raw === "list") return raw;
  } catch {
    /* ignore */
  }
  return "cards";
}

export function saveKpiBoardView(view: KpiBoardView) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* ignore */
  }
}

export function nf(v: number) {
  return v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

export function bandParts(row: EmployeeKpiResult, attW: number, punW: number, errW = 40, taskW = 30) {
  const other = kpiOtherDeduction(row);
  const attLeft = Math.max(0, attW - Math.min(attW, row.absenceDeduction));
  const punLeft = Math.max(0, punW - Math.min(punW, row.latePermissionDeduction));
  const errLeft = Math.max(0, errW - Math.min(errW, row.workErrorDeduction));
  const taskLeft = Math.max(0, taskW - Math.min(taskW, row.taskDeduction));
  return { other, attLeft, punLeft, errLeft, taskLeft, errW, taskW };
}

export function employeeFacts(row: EmployeeKpiResult, attW: number, punW: number, policy: KpiAttendancePolicy): string[] {
  const { other, attLeft, errLeft, taskLeft, errW, taskW } = bandParts(row, attW, punW);
  const freeDays = policy.absenceFreeDays;
  const freeHours = policy.latePermissionFreeHours;
  const absence =
    row.absenceDeduction <= 0
      ? `غياب ${nf(row.attendance.absenceDays)} أيام من أصل ${freeDays} مسموحة — لا خصم.`
      : row.attendance.absenceDays > freeDays + 2
        ? `غياب ${nf(row.attendance.absenceDays)} أيام: الخصم مجمّد عند اليوم السابع (−${policy.absenceDay6FromTotal}% ثم −${policy.absenceDay7FromTotal}% تراكمي). قاعدة ما بعد 7 أيام ستُحدَّد لاحقاً.`
        : row.attendance.absenceDays >= freeDays + 2
          ? `غياب ${nf(row.attendance.absenceDays)} أيام: الأيام الـ ${freeDays} الأولى مجاناً، اليوم السادس −${policy.absenceDay6FromTotal}% والسابع −${policy.absenceDay7FromTotal}% تراكمي.`
          : `غياب ${nf(row.attendance.absenceDays)} أيام: الأيام الـ ${freeDays} الأولى مجاناً، اليوم السادس −${policy.absenceDay6FromTotal}% من الإجمالي فيتبقى ${nf(attLeft)} من ${attW}.`;
  const late =
    row.latePermissionDeduction <= 0
      ? `تأخير + أذونات ${nf(row.totalDelayHours)} ساعة من أصل ${freeHours} — لا خصم.`
      : `تأخير ${nf(row.attendance.delayHours)} + أذونات ${nf(row.permissionHours)} = ${nf(row.totalDelayHours)} س. الزائد عن ${freeHours} × ${policy.latePermissionPerExtraHourFromTotal}% من الإجمالي.`;
  const errors =
    row.workErrorDeduction <= 0
      ? `أخطاء عمل: لا خصم يدوي — الوزن ${errW}% كامل.`
      : `أخطاء عمل: خصم يدوي ${nf(row.workErrorDeduction)}% من سقف ${errW}% (يتبقى ${nf(errLeft)}).`;
  const tasks =
    row.taskDeduction <= 0
      ? `إنجاز مهام: لا خصم يدوي — الوزن ${taskW}% كامل.`
      : `إنجاز مهام: خصم يدوي ${nf(row.taskDeduction)}% من سقف ${taskW}% (يتبقى ${nf(taskLeft)}).`;
  const formula = `المعادلة: 100 − ${nf(row.absenceDeduction)} − ${nf(row.latePermissionDeduction)} − ${nf(other)} = ${nf(row.score)}.`;
  return [absence, late, errors, tasks, formula];
}

const FACT_STYLES = [
  "border-sky-700/40 bg-sky-500/5 text-sky-950 dark:text-sky-200",
  "border-indigo-800/40 bg-indigo-500/5 text-indigo-950 dark:text-indigo-200",
  "border-rose-800/40 bg-rose-500/5 text-rose-950 dark:text-rose-200",
  "border-teal-800/40 bg-teal-500/5 text-teal-950 dark:text-teal-200",
  "border-stone-400 bg-stone-500/5 text-stone-800 dark:text-stone-200",
];

const VIEWS: {
  id: KpiBoardView;
  title: string;
  hint: string;
  idle: string;
  active: string;
  hintIdle: string;
  hintActive: string;
}[] = [
  {
    id: "sheet",
    title: "أ — الكشف",
    hint: "جدول واحد. كل خصم ظاهر في عموده. تضغط الصف فتدخل على صفحة الموظف.",
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground shadow-sm",
    hintIdle: "text-muted-foreground",
    hintActive: "text-primary-foreground/80",
  },
  {
    id: "cards",
    title: "ب — الكروت",
    hint: "بطاقة لكل موظف. الأوزان الأربعة والتفاصيل ظاهرة بدون ضغط.",
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground shadow-sm",
    hintIdle: "text-muted-foreground",
    hintActive: "text-primary-foreground/80",
  },
  {
    id: "list",
    title: "ج — القائمة",
    hint: "صف هادئ واسع. الدرجة كبيرة، والتفاصيل الأربع تحت الاسم مباشرة.",
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground shadow-sm",
    hintIdle: "text-muted-foreground",
    hintActive: "text-primary-foreground/80",
  },
];

export function KpiViewChooser({ value, onChange }: { value: KpiBoardView; onChange: (v: KpiBoardView) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {VIEWS.map((v) => {
        const on = value === v.id;
        return (
          <button
            key={v.id}
            type="button"
            onClick={() => onChange(v.id)}
            className={cn(
              "rounded-2xl border px-4 py-4 text-right transition hover:border-primary/40",
              on ? v.active : v.idle,
            )}
          >
            <span className="block text-lg font-extrabold tracking-tight">{v.title}</span>
            <span className={cn("mt-1 block text-xs font-medium leading-relaxed", on ? v.hintActive : v.hintIdle)}>
              {v.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function KpiWeightStrip({
  attW,
  punW,
  errW = 40,
  taskW = 30,
}: {
  attW: number;
  punW: number;
  errW?: number;
  taskW?: number;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-4">
      <div className="rounded-2xl border bg-sky-500/5 px-4 py-3 text-right">
        <p className="text-xs font-semibold text-muted-foreground">غياب</p>
        <p className="text-2xl font-extrabold text-sky-800 dark:text-sky-300">%{attW}</p>
      </div>
      <div className="rounded-2xl border bg-indigo-500/5 px-4 py-3 text-right">
        <p className="text-xs font-semibold text-muted-foreground">تأخير</p>
        <p className="text-2xl font-extrabold text-indigo-800 dark:text-indigo-300">%{punW}</p>
      </div>
      <div className="rounded-2xl border bg-rose-500/5 px-4 py-3 text-right">
        <p className="text-xs font-semibold text-muted-foreground">أخطاء عمل</p>
        <p className="text-2xl font-extrabold text-rose-800 dark:text-rose-300">%{errW}</p>
      </div>
      <div className="rounded-2xl border bg-teal-500/5 px-4 py-3 text-right">
        <p className="text-xs font-semibold text-muted-foreground">إنجاز مهام</p>
        <p className="text-2xl font-extrabold text-teal-800 dark:text-teal-300">%{taskW}</p>
      </div>
    </div>
  );
}

const SHEET_HEAD = [
  { h: "الموظف", cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-100" },
  { h: "الغياب", cls: "bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-100" },
  { h: "خصم الغياب", cls: "bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100" },
  { h: "تأخير + أذن", cls: "bg-indigo-50 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100" },
  { h: "خصم التأخير", cls: "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-100" },
  { h: "أخطاء عمل", cls: "bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100" },
  { h: "مهام", cls: "bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-100" },
  { h: "النهائي", cls: "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100" },
  { h: "التقدير", cls: "bg-slate-50 text-slate-700 dark:bg-slate-800/80 dark:text-slate-100" },
];

export function KpiSheetView({
  rows,
  onOpen,
}: {
  rows: EmployeeKpiResult[];
  attW?: number;
  punW?: number;
  onOpen: (row: EmployeeKpiResult) => void;
}) {
  if (!rows.length) return <EmptyBoard />;
  return (
    <div className="overflow-auto rounded-2xl border bg-card">
      <table className="w-full min-w-[1080px] border-collapse text-sm">
        <thead>
          <tr className="text-xs font-semibold">
            {SHEET_HEAD.map((col) => (
              <th key={col.h} className={cn("whitespace-nowrap px-3 py-3 text-right", col.cls)}>
                {col.h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            return (
              <tr
                key={r.employeeId}
                className="cursor-pointer border-t hover:bg-muted/40"
                onClick={() => onOpen(r)}
              >
                <td className="bg-slate-500/[0.04] px-3 py-2.5">
                  <p className="font-extrabold">{r.employeeName}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {r.department} · {r.employeeId}
                  </p>
                </td>
                <td className="bg-sky-500/[0.05] px-3 py-2.5 font-semibold tabular-nums">
                  {nf(r.attendance.absenceDays)} أيام
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 font-bold tabular-nums",
                    r.absenceDeduction > 0
                      ? "bg-rose-500/10 text-rose-800 dark:text-rose-300"
                      : "bg-teal-500/10 text-teal-800 dark:text-teal-300",
                  )}
                >
                  {r.absenceDeduction > 0 ? `−${nf(r.absenceDeduction)}%` : "0%"}
                </td>
                <td className="bg-indigo-500/[0.05] px-3 py-2.5 font-semibold tabular-nums">
                  {nf(r.totalDelayHours)} س
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 font-bold tabular-nums",
                    r.latePermissionDeduction > 0
                      ? "bg-rose-500/10 text-rose-800 dark:text-rose-300"
                      : "bg-teal-500/10 text-teal-800 dark:text-teal-300",
                  )}
                >
                  {r.latePermissionDeduction > 0 ? `−${nf(r.latePermissionDeduction)}%` : "0%"}
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 font-bold tabular-nums",
                    r.workErrorDeduction > 0
                      ? "bg-rose-500/10 text-rose-800 dark:text-rose-300"
                      : "bg-teal-500/10 text-teal-800 dark:text-teal-300",
                  )}
                >
                  {r.workErrorDeduction > 0 ? `−${nf(r.workErrorDeduction)}%` : "0%"}
                </td>
                <td
                  className={cn(
                    "px-3 py-2.5 font-bold tabular-nums",
                    r.taskDeduction > 0
                      ? "bg-rose-500/10 text-rose-800 dark:text-rose-300"
                      : "bg-teal-500/10 text-teal-800 dark:text-teal-300",
                  )}
                >
                  {r.taskDeduction > 0 ? `−${nf(r.taskDeduction)}%` : "0%"}
                </td>
                <td className={cn("bg-amber-500/[0.06] px-3 py-2.5 text-base font-extrabold tabular-nums", r.grade.text)}>
                  {nf(r.score)}
                </td>
                <td className="px-3 py-2.5">
                  <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", r.grade.tint, r.grade.text)}>
                    {r.grade.label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function KpiCardsView({
  rows,
  attW,
  punW,
  policy,
  onOpen,
}: {
  rows: EmployeeKpiResult[];
  attW: number;
  punW: number;
  policy: KpiAttendancePolicy;
  onOpen: (row: EmployeeKpiResult) => void;
}) {
  if (!rows.length) return <EmptyBoard />;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {rows.map((r) => {
        const { attLeft, punLeft, errLeft, taskLeft, errW, taskW } = bandParts(r, attW, punW);
        const facts = employeeFacts(r, attW, punW, policy);
        return (
          <button
            key={r.employeeId}
            type="button"
            onClick={() => onOpen(r)}
            className="rounded-2xl border bg-card p-4 text-right transition hover:border-primary/40 hover:shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold">{r.employeeName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {r.department} · {r.employeeId}
                </p>
              </div>
              <div className="shrink-0 text-start">
                <p className={cn("text-4xl font-extrabold leading-none tabular-nums", r.grade.text)}>{nf(r.score)}</p>
                <span className={cn("mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold", r.grade.tint, r.grade.text)}>
                  {r.grade.label}
                </span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniCell
                label={`غياب ${attW}`}
                value={nf(attLeft)}
                box="border-sky-200 bg-sky-500/5 text-sky-900 dark:border-sky-800 dark:text-sky-200"
                valueCls={r.absenceDeduction <= 0 ? "text-teal-700 dark:text-teal-300" : "text-rose-700 dark:text-rose-300"}
              />
              <MiniCell
                label={`تأخير ${punW}`}
                value={nf(punLeft)}
                box="border-indigo-200 bg-indigo-500/5 text-indigo-900 dark:border-indigo-800 dark:text-indigo-200"
                valueCls={r.latePermissionDeduction <= 0 ? "text-teal-700 dark:text-teal-300" : "text-rose-700 dark:text-rose-300"}
              />
              <MiniCell
                label={`أخطاء ${errW}`}
                value={nf(errLeft)}
                box="border-rose-200 bg-rose-500/5 text-rose-900 dark:border-rose-800 dark:text-rose-200"
                valueCls={r.workErrorDeduction <= 0 ? "text-teal-700 dark:text-teal-300" : "text-rose-700 dark:text-rose-300"}
              />
              <MiniCell
                label={`مهام ${taskW}`}
                value={nf(taskLeft)}
                box="border-teal-200 bg-teal-500/5 text-teal-900 dark:border-teal-800 dark:text-teal-200"
                valueCls={r.taskDeduction <= 0 ? "text-teal-700 dark:text-teal-300" : "text-rose-700 dark:text-rose-300"}
              />
            </div>
            <ul className="mt-3 space-y-1.5">
              {facts.map((line, i) => (
                <li
                  key={line}
                  className={cn("rounded-lg border-r-4 px-2.5 py-1.5 text-xs font-bold leading-relaxed", FACT_STYLES[i])}
                >
                  {line}
                </li>
              ))}
            </ul>
          </button>
        );
      })}
    </div>
  );
}

export function KpiListView({
  rows,
  attW,
  punW,
  policy,
  onOpen,
}: {
  rows: EmployeeKpiResult[];
  attW: number;
  punW: number;
  policy: KpiAttendancePolicy;
  onOpen: (row: EmployeeKpiResult) => void;
}) {
  if (!rows.length) return <EmptyBoard />;
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const { other, errLeft, taskLeft, errW, taskW } = bandParts(r, attW, punW);
        const facts = employeeFacts(r, attW, punW, policy);
        return (
          <button
            key={r.employeeId}
            type="button"
            onClick={() => onOpen(r)}
            className="w-full rounded-2xl border bg-card p-4 text-right transition hover:border-primary/40 hover:shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold">{r.employeeName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {r.department} · {r.employeeId}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", r.grade.tint, r.grade.text)}>
                  {r.grade.label}
                </span>
                <span className={cn("text-3xl font-extrabold tabular-nums", r.grade.text)}>{nf(r.score)}</span>
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <MetaBox
                label="غياب"
                value={`${nf(r.attendance.absenceDays)} أيام · خصم ${nf(r.absenceDeduction)}%`}
                box="border-sky-200 bg-sky-500/5 text-sky-900 dark:border-sky-800 dark:text-sky-200"
                valueCls={r.absenceDeduction > 0 ? "text-rose-700 dark:text-rose-300" : undefined}
              />
              <MetaBox
                label="تأخير + أذونات"
                value={`${nf(r.totalDelayHours)} ساعة · خصم ${nf(r.latePermissionDeduction)}%`}
                box="border-indigo-200 bg-indigo-500/5 text-indigo-900 dark:border-indigo-800 dark:text-indigo-200"
                valueCls={r.latePermissionDeduction > 0 ? "text-rose-700 dark:text-rose-300" : undefined}
              />
              <MetaBox
                label="أخطاء عمل"
                value={`${nf(errLeft)} من ${errW} · خصم ${nf(r.workErrorDeduction)}%`}
                box="border-rose-200 bg-rose-500/5 text-rose-900 dark:border-rose-800 dark:text-rose-200"
                valueCls={r.workErrorDeduction > 0 ? "text-rose-700 dark:text-rose-300" : undefined}
              />
              <MetaBox
                label="إنجاز مهام"
                value={`${nf(taskLeft)} من ${taskW} · خصم ${nf(r.taskDeduction)}%`}
                box="border-teal-200 bg-teal-500/5 text-teal-900 dark:border-teal-800 dark:text-teal-200"
                valueCls={r.taskDeduction > 0 ? "text-rose-700 dark:text-rose-300" : undefined}
              />
              <MetaBox
                label="المعادلة"
                value={`100 − ${nf(r.absenceDeduction)} − ${nf(r.latePermissionDeduction)} − ${nf(other)}`}
                box="border-stone-200 bg-stone-500/5 text-stone-800 dark:border-stone-700 dark:text-stone-200"
              />
            </div>
            {r.absenceDeduction > 0 || r.latePermissionDeduction > 0 ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                {facts[0]} {facts[1]}
              </p>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function MiniCell({
  label,
  value,
  box,
  valueCls,
}: {
  label: string;
  value: string;
  box: string;
  valueCls: string;
}) {
  return (
    <div className={cn("rounded-xl border px-3 py-2", box)}>
      <p className="text-[11px] font-semibold opacity-80">{label}</p>
      <p className={cn("text-lg font-extrabold tabular-nums", valueCls)}>{value}</p>
    </div>
  );
}

function MetaBox({
  label,
  value,
  box,
  valueCls,
}: {
  label: string;
  value: string;
  box: string;
  valueCls?: string;
}) {
  return (
    <div className={cn("rounded-xl border p-2.5 text-right", box)}>
      <p className="text-[11px] font-semibold opacity-80">{label}</p>
      <p className={cn("text-xs font-bold", valueCls)}>{value}</p>
    </div>
  );
}

function EmptyBoard() {
  return <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">لا توجد بيانات للنطاق المحدد.</p>;
}
