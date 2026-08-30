import type { StoredLoadingPlan } from "@/lib/container/loadPlanStorage";
import { containerLabel } from "@/lib/container/containerTypesStorage";
import { buildLoadingSequence } from "@/lib/container/sequence";
import { fmtCbm, fmtKg, fmtMeters, fmtPct } from "@/lib/container/units";
import { totalUnusedCbm } from "@/lib/container/emptySpace";
import { downloadExcelTable } from "@/lib/excelExport";

const STRATEGY_LABEL: Record<string, string> = {
  fast: "سريع",
  balanced: "متوازن",
  accurate: "دقيق",
  deep: "تحسين عميق",
};

export type ReportSnapshot = { title: string; dataUrl: string };

/** صفوف الأصناف داخل الحاويات — تُستخدم في Excel وCSV والطباعة */
export function reportItemRows(plan: StoredLoadingPlan): (string | number)[][] {
  const rows: (string | number)[][] = [];
  plan.result.containers.forEach((c, ci) => {
    c.blocks.forEach((b) => {
      rows.push([
        ci + 1,
        containerLabel(c.container),
        b.sequence,
        b.name,
        b.sku,
        b.count,
        b.orientation,
        `${b.itemL} × ${b.itemW} × ${b.itemH}`,
        `${b.x} , ${b.y} , ${b.z}`,
        Number(b.totalWeightKg.toFixed(2)),
        Number(((b.blockL * b.blockW * b.blockH) / 1_000_000_000).toFixed(3)),
        b.stackable ? "نعم" : "لا",
        b.fragile ? "نعم" : "لا",
        b.keepUpright ? "نعم" : "لا",
      ]);
    });
  });
  return rows;
}

export const ITEM_COLUMNS = [
  "الحاوية",
  "نوع الحاوية",
  "ترتيب التحميل",
  "المنتج",
  "SKU",
  "عدد القطع",
  "الاتجاه",
  "أبعاد القطعة (mm)",
  "الموضع X,Y,Z (mm)",
  "الوزن (كجم)",
  "الحجم (CBM)",
  "قابل للتكديس",
  "قابل للكسر",
  "يبقى قائماً",
];

export function exportLoadingExcel(plan: StoredLoadingPlan) {
  downloadExcelTable({
    filename: `تقرير-تحميل-${plan.shipmentName || plan.id}`,
    sheetName: "توزيع الأصناف",
    columns: ITEM_COLUMNS,
    rows: reportItemRows(plan),
  });
}

export function exportLoadingCsv(plan: StoredLoadingPlan) {
  const lines = [ITEM_COLUMNS.join(","), ...reportItemRows(plan).map((r) => r.map(csvCell).join(","))];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `تقرير-تحميل-${plan.shipmentName || plan.id}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** تقرير الطباعة / PDF مع صور الخطة ثلاثية الأبعاد */
export function printLoadingReport(params: {
  plan: StoredLoadingPlan;
  snapshots?: ReportSnapshot[];
  companyName?: string;
  supplierName?: string;
  notes?: string;
}) {
  const { plan, snapshots = [] } = params;
  const company = params.companyName ?? "أبناء محمد التمنه";
  const r = plan.result;

  const kpis: Array<[string, string]> = [
    ["عدد الحاويات", String(r.containers.length)],
    ["إجمالي الأصناف", String(plan.lines.length)],
    ["إجمالي القطع", r.totalPieces.toLocaleString("ar-EG")],
    ["إجمالي الوزن", fmtKg(r.totalWeightKg)],
    ["إجمالي الحجم", fmtCbm(r.totalCbm)],
    ["استغلال الحجم", fmtPct(r.volumeUtilization)],
    ["استغلال الوزن", fmtPct(r.weightUtilization)],
    ["الحجم غير المستغل", fmtCbm(totalUnusedCbm(r.containers))],
    ["الاستراتيجية", STRATEGY_LABEL[plan.strategy] ?? plan.strategy],
  ];
  if (plan.baselineContainers && plan.baselineContainers > r.containers.length) {
    kpis.push(["الوفر", `${plan.baselineContainers - r.containers.length} حاوية`]);
  }

  const kpiHtml = kpis
    .map(
      ([k, v]) => `<div style="border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px">
        <div style="font-size:10px;color:#64748b">${esc(k)}</div>
        <div style="font-size:14px;font-weight:700">${esc(v)}</div></div>`
    )
    .join("");

  const containersHtml = r.containers
    .map((c, i) => {
      const rows = c.blocks
        .map(
          (b) => `<tr>
            <td>${b.sequence}</td>
            <td style="text-align:right">${esc(b.name)}</td>
            <td>${esc(b.sku)}</td>
            <td>${b.count}</td>
            <td>${b.orientation}</td>
            <td>${b.itemL}×${b.itemW}×${b.itemH}</td>
            <td>${b.x}, ${b.y}, ${b.z}</td>
            <td>${b.totalWeightKg.toFixed(1)}</td>
          </tr>`
        )
        .join("");

      const warnings = c.warnings.length
        ? `<ul style="margin:6px 0;padding-inline-start:18px;font-size:11px;color:#b45309">
            ${c.warnings.map((w) => `<li>${esc(w.message)}</li>`).join("")}</ul>`
        : `<div style="font-size:11px;color:#059669">لا توجد تحذيرات على هذه الحاوية.</div>`;

      const seq = buildLoadingSequence(c)
        .slice(0, 40)
        .map((s) => `<li>${esc(s.name)} — ${s.count} قطعة — ${esc(s.zone)} — ${esc(s.position)}</li>`)
        .join("");

      return `<section style="page-break-inside:avoid;margin-top:14px">
        <h3 style="margin:0 0 6px;font-size:14px">حاوية ${i + 1} — ${esc(containerLabel(c.container))}</h3>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;font-size:11px;margin-bottom:6px">
          <div>الوزن: <b>${fmtKg(c.totalWeightKg)}</b> (${fmtPct(c.weightUtilization)})</div>
          <div>الحجم: <b>${fmtCbm(c.cargoCbm)}</b> (${fmtPct(c.volumeUtilization)})</div>
          <div>الأصناف: <b>${c.productCount}</b> · القطع: <b>${c.pieces}</b></div>
          <div>الأبعاد الداخلية: ${fmtMeters(c.container.innerLengthMm)} × ${fmtMeters(
            c.container.innerWidthMm
          )} × ${fmtMeters(c.container.innerHeightMm)}</div>
        </div>
        <div style="font-size:11px;margin-bottom:4px">
          توزيع الوزن — أمام ${fmtKg(c.weightDistribution.frontKg)} · وسط ${fmtKg(
            c.weightDistribution.middleKg
          )} · خلف ${fmtKg(c.weightDistribution.rearKg)} | يمين ${fmtKg(
            c.weightDistribution.rightKg
          )} · يسار ${fmtKg(c.weightDistribution.leftKg)} —
          مركز الثقل (${Math.round(c.weightDistribution.cog.x)}, ${Math.round(
            c.weightDistribution.cog.y
          )}, ${Math.round(c.weightDistribution.cog.z)}) mm — ${esc(c.weightDistribution.message)}
        </div>
        ${warnings}
        <table>
          <thead><tr>
            <th>#</th><th>المنتج</th><th>SKU</th><th>القطع</th><th>الاتجاه</th>
            <th>أبعاد القطعة</th><th>الموضع X,Y,Z</th><th>الوزن</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div style="margin-top:6px;font-size:11px"><b>ترتيب التحميل</b>
          <ol style="margin:4px 0;padding-inline-start:18px">${seq}</ol>
        </div>
      </section>`;
    })
    .join("");

  const snapsHtml = snapshots.length
    ? `<section style="margin-top:14px;page-break-inside:avoid">
        <h3 style="font-size:14px;margin:0 0 6px">صور الخطة ثلاثية الأبعاد</h3>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">
          ${snapshots
            .map(
              (s) => `<figure style="margin:0">
                <img src="${s.dataUrl}" style="width:100%;border:1px solid #e2e8f0;border-radius:8px" />
                <figcaption style="font-size:10px;color:#64748b;text-align:center;margin-top:2px">${esc(
                  s.title
                )}</figcaption>
              </figure>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const reductionHtml = r.reductionReason
    ? `<div style="border:1px solid #fcd34d;background:#fffbeb;border-radius:8px;padding:8px 10px;font-size:11px;margin-top:10px">
        <b>ملاحظة تقليل عدد الحاويات:</b> ${esc(r.reductionReason.message)}</div>`
    : "";

  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8" />
    <title>تقرير تحميل الحاويات — ${esc(plan.shipmentName || plan.id)}</title>
    <style>
      *{box-sizing:border-box}
      body{font-family:'Segoe UI',Tahoma,Arial,sans-serif;margin:0;padding:18px;color:#0f172a;direction:rtl}
      h1{font-size:18px;margin:0}
      table{width:100%;border-collapse:collapse;margin-top:4px;font-size:10.5px}
      th{background:#f1f5f9;padding:5px 6px;border-bottom:1.5px solid #0f172a;text-align:center;white-space:nowrap}
      td{padding:4px 6px;border-bottom:1px solid #eef2f7;text-align:center}
      tr:nth-child(even) td{background:#fafbfc}
      @media print{body{padding:8px}}
    </style></head><body>
    <header style="border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:10px">
      <h1>تقرير تحميل الحاويات</h1>
      <div style="font-size:12px;color:#475569;margin-top:2px">
        ${esc(company)} — الشحنة: <b>${esc(plan.shipmentName || plan.id)}</b>
        ${params.supplierName ? ` · المورد: ${esc(params.supplierName)}` : ""}
        · التاريخ: ${new Date(plan.createdAt).toLocaleString("ar-EG")}
      </div>
    </header>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${kpiHtml}</div>
    ${reductionHtml}
    ${snapsHtml}
    ${containersHtml}
    ${params.notes ? `<p style="font-size:11px;color:#475569;margin-top:10px">${esc(params.notes)}</p>` : ""}
    <script>window.onload=function(){setTimeout(function(){window.print()},350)}</script>
    </body></html>`;

  const pw = window.open("", "_blank");
  if (!pw) return;
  pw.document.write(html);
  pw.document.close();
}
