import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { ErpErrorState, ErpRefreshHint, TableSkeleton } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { pushExcelSource, popExcelSource, type ExcelSource } from "@/lib/printUtils";
import { colCell, colHead } from "@/lib/uiPalette";
import type { ErpDataStatus } from "@/lib/erpDataStatus";

export interface DataTableColumn {
  key: string;
  label: string;
  render?: (value: any, row: any) => React.ReactNode;
  filter?: "text" | "date" | false;
}

interface DataTableProps {
  columns: DataTableColumn[];
  data: any[];
  emptyMessage?: string;
  onRowClick?: (row: any) => void;
  /** عنوان ملف الإكسل عند التصدير من رأس الصفحة */
  exportTitle?: string;
  enableColumnFilters?: boolean;
  defaultSortKey?: string;
  defaultSortDir?: "asc" | "desc";
  onVisibleDataChange?: (rows: any[]) => void;
  status?: ErpDataStatus;
  onRetry?: () => void;
}

function rowKey(row: any, index: number) {
  return row?.id ?? row?.sku ?? row?.code ?? index;
}

function cellContent(col: DataTableColumn, row: any) {
  if (col.render) return col.render(row[col.key], row);
  const value = row[col.key];
  return value == null || value === "" ? "—" : value;
}

function isActionsColumn(col: DataTableColumn) {
  return col.key === "actions" || col.label === "إجراءات" || col.filter === false;
}

function filterKind(col: DataTableColumn): "text" | "date" | false {
  if (col.filter === false || isActionsColumn(col)) return false;
  if (col.filter) return col.filter;
  return col.key === "date" || col.key === "validUntil" ? "date" : "text";
}

function parseSortNumber(value: unknown): number | null {
  const text = String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[^\d.-]/g, "");
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

const PAYMENT_SEARCH: Record<string, string> = {
  cash: "نقدي كاش cash",
  card: "بطاقة فيزا card",
  bank: "تحويل بنكي bank",
};

const STATUS_SEARCH: Record<string, string> = {
  paid: "مدفوعة paid",
  unpaid: "غير مدفوعة آجل unpaid",
  partial: "جزئي partial",
  pending_discount: "بانتظار خصم pending",
  returned: "مرتجع returned",
  pending: "منتظرة مسودة pending",
};

function rowSearchText(col: DataTableColumn, row: any): string {
  const raw = row?.[col.key];
  const extra =
    col.key === "paymentMethod"
      ? PAYMENT_SEARCH[String(raw || row?.paymentMethod || "")] || ""
      : col.key === "status"
        ? STATUS_SEARCH[String(raw || row?.status || "")] || ""
        : "";
  return `${raw ?? ""} ${extra} ${row?.salesperson ?? ""} ${row?.branch ?? ""}`.toLowerCase();
}

export function filterAndSortRows(
  data: any[],
  columns: DataTableColumn[],
  filters: Record<string, string>,
  sortKey: string,
  sortDir: "asc" | "desc",
): any[] {
  const active = columns.filter((c) => filterKind(c));
  let next = data.filter((row) =>
    active.every((col) => {
      const kind = filterKind(col);
      if (kind === "date") {
        const from = (filters[`${col.key}From`] || "").trim();
        const to = (filters[`${col.key}To`] || "").trim();
        const day = String(row?.[col.key] || "").slice(0, 10);
        if (from && (!day || day < from)) return false;
        if (to && (!day || day > to)) return false;
        return true;
      }
      const q = (filters[col.key] || "").trim().toLowerCase();
      if (!q) return true;
      return rowSearchText(col, row).includes(q);
    }),
  );
  if (sortKey) {
    const dir = sortDir === "asc" ? 1 : -1;
    next = [...next].sort((a, b) => {
      const av = a?.[sortKey];
      const bv = b?.[sortKey];
      const an = parseSortNumber(av);
      const bn = parseSortNumber(bv);
      if (an != null && bn != null && an !== bn) return (an - bn) * dir;
      return String(av ?? "").localeCompare(String(bv ?? ""), "ar", { numeric: true }) * dir;
    });
  }
  return next;
}

export function DataTable({
  columns,
  data,
  emptyMessage = "لا توجد بيانات",
  onRowClick,
  exportTitle,
  enableColumnFilters = false,
  defaultSortKey,
  defaultSortDir = "desc",
  onVisibleDataChange,
  status,
  onRetry,
}: DataTableProps) {
  const sourceRef = useRef<ExcelSource | null>(null);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sortKey, setSortKey] = useState(defaultSortKey || "");
  const [sortDir, setSortDir] = useState<"asc" | "desc">(defaultSortDir);
  const auto = useErpLoadState({ hasRows: data.length > 0 });
  const loadStatus = status ?? auto.status;
  const retry = onRetry ?? auto.retry;

  const columnSig = columns.map((c) => `${c.key}:${c.filter ?? ""}`).join("|");
  const visible = useMemo(
    () =>
      enableColumnFilters ? filterAndSortRows(data, columns, filters, sortKey, sortDir) : data,
    // columnSig keeps identity-stable columns from retriggering a new filtered array each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enableColumnFilters, data, columnSig, filters, sortKey, sortDir],
  );

  const onVisibleRef = useRef(onVisibleDataChange);
  onVisibleRef.current = onVisibleDataChange;
  useEffect(() => {
    onVisibleRef.current?.(visible);
  }, [visible]);

  useEffect(() => {
    const source: ExcelSource = {
      title: exportTitle || document.title || "تصدير",
      columns: columns.map((c) => ({ key: c.key, label: c.label })),
      data: visible,
    };
    if (sourceRef.current) popExcelSource(sourceRef.current);
    sourceRef.current = source;
    pushExcelSource(source);
    return () => {
      if (sourceRef.current) {
        popExcelSource(sourceRef.current);
        sourceRef.current = null;
      }
    };
  }, [columns, visible, exportTitle]);

  const toggleSort = (key: string) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir(key === "date" ? "desc" : "asc");
      return;
    }
    setSortDir((d) => (d === "asc" ? "desc" : "asc"));
  };

  const setFilter = (key: string, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const sortIcon = (key: string) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3 w-3 opacity-50" />;
    return sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />;
  };

  const filterRow = enableColumnFilters ? (
    <TableRow className="border-0 hover:bg-transparent">
      {columns.map((col, i) => {
        const kind = filterKind(col);
        return (
          <TableHead key={`f-${col.key}`} className={`p-1 align-top ${colHead(i)}`}>
            {kind === "date" ? (
              <div className="flex min-w-[9.5rem] flex-col gap-1">
                <Input
                  type="date"
                  className="h-8 bg-background text-xs"
                  value={filters[`${col.key}From`] || ""}
                  onChange={(e) => setFilter(`${col.key}From`, e.target.value)}
                  aria-label={`${col.label} من`}
                />
                <Input
                  type="date"
                  className="h-8 bg-background text-xs"
                  value={filters[`${col.key}To`] || ""}
                  onChange={(e) => setFilter(`${col.key}To`, e.target.value)}
                  aria-label={`${col.label} إلى`}
                />
              </div>
            ) : kind === "text" ? (
              <Input
                className="h-8 bg-background text-xs"
                value={filters[col.key] || ""}
                onChange={(e) => setFilter(col.key, e.target.value)}
                placeholder={`بحث ${col.label}`}
                aria-label={`بحث ${col.label}`}
              />
            ) : null}
          </TableHead>
        );
      })}
    </TableRow>
  ) : null;

  const mobileFilters = enableColumnFilters ? (
    <div className="grid gap-2 rounded-xl border bg-card p-3 md:hidden">
      {columns.map((col) => {
        const kind = filterKind(col);
        if (kind === "date") {
          return (
            <div key={col.key} className="grid grid-cols-2 gap-2">
              <div>
                <p className="mb-1 text-[11px] text-muted-foreground">{col.label} من</p>
                <Input type="date" className="h-8 text-xs" value={filters[`${col.key}From`] || ""} onChange={(e) => setFilter(`${col.key}From`, e.target.value)} />
              </div>
              <div>
                <p className="mb-1 text-[11px] text-muted-foreground">{col.label} إلى</p>
                <Input type="date" className="h-8 text-xs" value={filters[`${col.key}To`] || ""} onChange={(e) => setFilter(`${col.key}To`, e.target.value)} />
              </div>
            </div>
          );
        }
        if (kind !== "text") return null;
        return (
          <Input
            key={col.key}
            className="h-8 text-xs"
            value={filters[col.key] || ""}
            onChange={(e) => setFilter(col.key, e.target.value)}
            placeholder={`بحث ${col.label}`}
          />
        );
      })}
    </div>
  ) : null;

  if (loadStatus === "loading") {
    return <TableSkeleton columns={Math.max(columns.length, 3)} rows={8} />;
  }

  if (loadStatus === "error" && visible.length === 0) {
    return <ErpErrorState onRetry={retry} message={auto.error} />;
  }

  return (
    <>
      <ErpRefreshHint show={loadStatus === "refreshing"} />
      {mobileFilters}
      <div className="space-y-3 md:hidden">
        {visible.length === 0 ? (
          <div className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          visible.map((row, i) => (
            <article
              key={rowKey(row, i)}
              className={`erp-mobile-card rounded-2xl border bg-card p-4 shadow-[0_8px_24px_rgba(15,40,80,0.05)] ${onRowClick ? "cursor-pointer" : ""}`}
              onClick={() => onRowClick?.(row)}
            >
              <dl className="space-y-3">
                {columns.map((col) => {
                  const actions = isActionsColumn(col);
                  return (
                    <div
                      key={col.key}
                      className={
                        actions
                          ? "border-t border-border/70 pt-3"
                          : "border-b border-border/50 pb-3 last:border-b-0 last:pb-0"
                      }
                    >
                      {!actions && (
                        <dt className="mb-1 text-xs font-bold text-muted-foreground">{col.label}</dt>
                      )}
                      <dd
                        className={
                          actions
                            ? "erp-row-actions flex flex-wrap gap-2"
                            : "min-w-0 text-sm font-medium leading-6 break-words [overflow-wrap:break-word] [word-break:normal] [&>*]:max-w-none [&>*]:whitespace-normal"
                        }
                        onClick={actions ? (e) => e.stopPropagation() : undefined}
                      >
                        {cellContent(col, row)}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </article>
          ))
        )}
      </div>

      <div className="hidden overflow-hidden rounded-2xl border border-sky-100/80 bg-card shadow-[0_10px_32px_rgba(15,40,80,0.06)] md:block">
        <Table>
          <TableHeader>
            <TableRow className="data-table-header border-0 hover:bg-transparent">
              {columns.map((col, i) => (
                <TableHead key={col.key} className={`text-right font-bold first:rounded-tr-2xl last:rounded-tl-2xl ${isActionsColumn(col) ? "min-w-[10.5rem]" : ""} ${colHead(i)}`}>
                  {filterKind(col) && enableColumnFilters ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1"
                      onClick={() => toggleSort(col.key)}
                    >
                      {col.label}
                      {sortIcon(col.key)}
                    </button>
                  ) : (
                    col.label
                  )}
                </TableHead>
              ))}
            </TableRow>
            {filterRow}
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-center py-8 text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              visible.map((row, i) => (
                <TableRow
                  key={rowKey(row, i)}
                  className={`border-sky-50 transition-colors ${onRowClick ? "cursor-pointer" : ""}`}
                  onClick={() => onRowClick?.(row)}
                >
                  {columns.map((col, ci) => (
                    <TableCell key={col.key} className={`${colCell(ci)} ${isActionsColumn(col) ? "erp-row-actions align-middle" : ""}`}>
                      {col.render ? col.render(row[col.key], row) : row[col.key]}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
