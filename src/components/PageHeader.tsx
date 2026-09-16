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
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
      <div>
        <h1 className="page-header">{title}</h1>
        {subtitle && <p className="text-muted-foreground text-sm mt-1">{subtitle}</p>}
      </div>
      <div className="flex gap-2">
        {onPrint && (
          <Button onClick={onPrint} variant="outline" className="gap-2">
            <Printer className="h-4 w-4" />
            طباعة
          </Button>
        )}
        {canExcel && (
          <Button onClick={exportExcel} variant="outline" className="gap-2">
            <FileSpreadsheet className="h-4 w-4" />
            إكسل
          </Button>
        )}
        {actionLabel && (
          <Button onClick={onAction} className="gap-2">
            <ActionIcon className="h-4 w-4" />
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
