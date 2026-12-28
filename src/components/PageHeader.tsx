import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus, Printer, FileSpreadsheet, LucideIcon } from "lucide-react";
import { beginExcelExport, exportRegisteredExcel, getExcelSource, subscribeExcelSource } from "@/lib/printUtils";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionIcon?: LucideIcon;
  onAction?: () => void;
  onPrint?: () => void;
  onExportExcel?: () => void;
}

export function PageHeader({ title, subtitle, actionLabel, actionIcon: ActionIcon = Plus, onAction, onPrint, onExportExcel }: PageHeaderProps) {
  const [hasTable, setHasTable] = useState(() => !!getExcelSource());

  useEffect(() => subscribeExcelSource(() => setHasTable(!!getExcelSource())), []);

  const canExcel = !!(onExportExcel || onPrint || hasTable);

  const exportExcel = () => {
    if (onExportExcel) {
      onExportExcel();
      return;
    }
    if (onPrint) {
      beginExcelExport();
      onPrint();
      return;
    }
    if (!exportRegisteredExcel()) {
      return;
    }
  };

  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="page-header break-words [overflow-wrap:break-word]">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground break-words [overflow-wrap:break-word]">
            {subtitle}
          </p>
        )}
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
        {onPrint && (
          <Button onClick={onPrint} variant="outline" className="min-w-[7.5rem] flex-1 gap-2 rounded-full sm:flex-none">
            <Printer className="h-4 w-4" />
            طباعة
          </Button>
        )}
        {canExcel && (
          <Button onClick={exportExcel} variant="outline" className="min-w-[7.5rem] flex-1 gap-2 rounded-full sm:flex-none">
            <FileSpreadsheet className="h-4 w-4" />
            إكسل
          </Button>
        )}
        {actionLabel && (
          <Button onClick={onAction} className="min-w-[7.5rem] flex-1 gap-2 rounded-full sm:flex-none">
            <ActionIcon className="h-4 w-4" />
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
