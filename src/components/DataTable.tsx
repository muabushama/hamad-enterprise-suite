import { useEffect, useRef } from "react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { pushExcelSource, popExcelSource, type ExcelSource } from "@/lib/printUtils";
import { colCell, colHead } from "@/lib/uiPalette";

interface Column {
  key: string;
  label: string;
  render?: (value: any, row: any) => React.ReactNode;
}

interface DataTableProps {
  columns: Column[];
  data: any[];
  emptyMessage?: string;
  onRowClick?: (row: any) => void;
  /** عنوان ملف الإكسل عند التصدير من رأس الصفحة */
  exportTitle?: string;
}

function rowKey(row: any, index: number) {
  return row?.id ?? row?.sku ?? row?.code ?? index;
}

function cellContent(col: Column, row: any) {
  if (col.render) return col.render(row[col.key], row);
  const value = row[col.key];
  return value == null || value === "" ? "—" : value;
}

function isActionsColumn(col: Column) {
  return col.key === "actions" || col.label === "إجراءات";
}

export function DataTable({
  columns,
  data,
  emptyMessage = "لا توجد بيانات",
  onRowClick,
  exportTitle,
}: DataTableProps) {
  const sourceRef = useRef<ExcelSource | null>(null);

  useEffect(() => {
    const source: ExcelSource = {
      title: exportTitle || document.title || "تصدير",
      columns: columns.map((c) => ({ key: c.key, label: c.label })),
      data,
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
  }, [columns, data, exportTitle]);

  return (
    <>
      <div className="space-y-3 md:hidden">
        {data.length === 0 ? (
          <div className="rounded-xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          data.map((row, i) => (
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
                  {col.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-center py-8 text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              data.map((row, i) => (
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
