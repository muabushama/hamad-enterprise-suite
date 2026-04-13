interface PrintOptions {
  title: string;
  subtitle?: string;
  columns: { key: string; label: string }[];
  data: any[];
  companyName?: string;
}

export function printTable({ title, subtitle, columns, data, companyName = "أبناء محمد التمنه" }: PrintOptions) {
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
