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
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="data-table-header hover:bg-transparent">
            {columns.map((col, i) => (
              <TableHead key={col.key} className={`text-right font-semibold ${colHead(i)}`}>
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
                // معرّف ثابت حتى لا يعيد React استخدام صف خاطئ بعد الحذف أو الترتيب
                key={row?.id ?? row?.sku ?? row?.code ?? i}
                className={`transition-colors hover:brightness-95 ${onRowClick ? "cursor-pointer" : ""}`}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((col, ci) => (
                  <TableCell key={col.key} className={colCell(ci)}>
                    {col.render ? col.render(row[col.key], row) : row[col.key]}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
