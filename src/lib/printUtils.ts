interface PrintOptions {
  title: string;
  subtitle?: string;
  columns: { key: string; label: string }[];
  data: any[];
  companyName?: string;
}

export type ExcelSource = PrintOptions;

const excelSources: ExcelSource[] = [];
const excelListeners = new Set<() => void>();

function notifyExcelSource() {
  excelListeners.forEach((fn) => fn());
}

/** يسجّل جدول الصفحة الحالية لتصدير الإكسل من رأس الصفحة */
export function pushExcelSource(source: ExcelSource) {
  excelSources.push(source);
  notifyExcelSource();
}

export function popExcelSource(source: ExcelSource) {
  const i = excelSources.lastIndexOf(source);
  if (i >= 0) excelSources.splice(i, 1);
  notifyExcelSource();
}

export function getExcelSource(): ExcelSource | null {
  return excelSources[excelSources.length - 1] ?? null;
}

export function subscribeExcelSource(fn: () => void) {
  excelListeners.add(fn);
  return () => {
    excelListeners.delete(fn);
  };
}

export function exportRegisteredExcel(): boolean {
  const source = getExcelSource();
  if (!source) return false;
  exportTableToExcel(source);
  return true;
}

let excelOnce = false;

/** استدعِه قبل onPrint عشان printTable يصدّر إكسل بدل الطباعة */
export function beginExcelExport() {
  excelOnce = true;
  window.setTimeout(() => {
    excelOnce = false;
  }, 0);
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return JSON.stringify(value);
}

export function exportTableToExcel({ title, subtitle, columns, data, companyName = "أبناء محمد التمنه" }: PrintOptions) {
  const filteredCols = columns.filter((c) => c.key !== "actions");
  const header = filteredCols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
  const rows = data
    .map((row) => {
      const cells = filteredCols.map((c) => `<td>${escapeHtml(cellText(row[c.key]))}</td>`).join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  const html = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8"><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${escapeHtml(title.slice(0, 31))}</x:Name><x:WorksheetOptions><x:DisplayRightToLeft/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]--></head>
<body dir="rtl">
<p><b>${escapeHtml(companyName)}</b> — ${escapeHtml(title)}${subtitle ? " — " + escapeHtml(subtitle) : ""}</p>
<table border="1">${header ? `<thead><tr>${header}</tr></thead>` : ""}<tbody>${rows}</tbody></table>
</body></html>`;
  const blob = new Blob([html], { type: "application/vnd.ms-excel;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]+/g, "-")}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printTable({ title, subtitle, columns, data, companyName = "أبناء محمد التمنه" }: PrintOptions) {
  if (excelOnce) {
    excelOnce = false;
    exportTableToExcel({ title, subtitle, columns, data, companyName });
    return;
  }
  const pw = window.open("", "_blank");
  if (!pw) return;

  const filteredCols = columns.filter(c => c.key !== "actions");

  const headerCells = filteredCols.map(c => `<th style="padding:10px 12px;text-align:right;border-bottom:2px solid #1a1a2e;font-size:12px;white-space:nowrap">${c.label}</th>`).join("");
  
  const rows = data.map((row, i) => {
    const cells = filteredCols.map(c => {
      const val = row[c.key];
      return `<td style="padding:8px 12px;text-align:right;border-bottom:1px solid #eee;font-size:12px">${val ?? "-"}</td>`;
    }).join("");
    return `<tr style="background:${i % 2 === 0 ? "#fff" : "#f9fafb"}">${cells}</tr>`;
  }).join("");

  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>${title}</title>
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
    <style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:'Cairo',sans-serif;direction:rtl;padding:20px;color:#1a1a2e}
      @media print{body{padding:10px}button{display:none!important}}
    </style>
  </head><body>
    <div style="border:2px solid #1a1a2e;border-radius:12px;overflow:hidden;max-width:1000px;margin:0 auto">
      <div style="background:#1a1a2e;color:white;padding:16px 20px;display:flex;justify-content:space-between;align-items:center">
        <div><div style="font-size:18px;font-weight:800">${companyName}</div><div style="font-size:12px;opacity:0.8">${title}${subtitle ? " - " + subtitle : ""}</div></div>
        <div style="font-size:11px;opacity:0.7">${new Date().toLocaleDateString("ar-EG")}</div>
      </div>
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:#f1f5f9">${headerCells}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div style="padding:10px 20px;text-align:center;font-size:10px;color:#999;border-top:1px solid #eee">
        ${companyName} للاستيراد والتصدير © ${new Date().getFullYear()} — عدد السجلات: ${data.length}
      </div>
    </div>
    <div style="text-align:center;margin-top:20px">
      <button onclick="window.print()" style="background:#1a1a2e;color:white;border:none;padding:10px 30px;border-radius:8px;font-family:Cairo;font-size:14px;cursor:pointer">🖨️ طباعة</button>
    </div>
  </body></html>`);
  pw.document.close();
}

export function printRecord(title: string, fields: { label: string; value: string | number }[], companyName = "أبناء محمد التمنه") {
  const pw = window.open("", "_blank");
  if (!pw) return;

  const rows = fields.map(f => `
    <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eee">
      <span style="color:#666;font-size:13px">${f.label}</span>
      <span style="font-weight:600;font-size:13px">${f.value}</span>
    </div>
  `).join("");

  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><title>${title}</title>
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
    <style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:'Cairo',sans-serif;direction:rtl;padding:20px;color:#1a1a2e}@media print{button{display:none!important}}</style>
  </head><body>
    <div style="border:2px solid #1a1a2e;border-radius:12px;overflow:hidden;max-width:600px;margin:0 auto">
      <div style="background:#1a1a2e;color:white;padding:16px 20px;display:flex;justify-content:space-between;align-items:center">
        <div><div style="font-size:18px;font-weight:800">${companyName}</div><div style="font-size:12px;opacity:0.8">${title}</div></div>
        <div style="font-size:11px;opacity:0.7">${new Date().toLocaleDateString("ar-EG")}</div>
      </div>
      <div style="padding:16px 20px">${rows}</div>
      <div style="padding:10px 20px;text-align:center;font-size:10px;color:#999;border-top:1px solid #eee">${companyName} © ${new Date().getFullYear()}</div>
    </div>
    <div style="text-align:center;margin-top:20px">
      <button onclick="window.print()" style="background:#1a1a2e;color:white;border:none;padding:10px 30px;border-radius:8px;font-family:Cairo;font-size:14px;cursor:pointer">🖨️ طباعة</button>
    </div>
  </body></html>`);
  pw.document.close();
}
