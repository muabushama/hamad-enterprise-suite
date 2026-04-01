import { useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Printer, X } from "lucide-react";
import { Separator } from "@/components/ui/separator";

interface InvoiceItem {
  name: string;
  qty: number;
  unit: string;
  price: string;
  total: string;
}

interface InvoiceData {
  id: string;
  customer: string;
  type: string;
  amount: string;
  date: string;
  status: string;
  items: number;
  salesperson?: string;
  phone?: string;
  address?: string;
  invoiceItems?: InvoiceItem[];
}

interface InvoiceReviewDialogProps {
  invoice: InvoiceData | null;
  open: boolean;
  onClose: () => void;
}

const sampleItems: InvoiceItem[] = [
  { name: "محرك كهربائي 5HP", qty: 5, unit: "قطعة", price: "3,500", total: "17,500" },
  { name: "سير ناقل حركة", qty: 10, unit: "دستة", price: "1,200", total: "12,000" },
  { name: "كابل نحاس 16mm", qty: 50, unit: "متر", price: "150", total: "7,500" },
  { name: "قاطع كهربائي 63A", qty: 2, unit: "كرتونة", price: "4,000", total: "8,000" },
];

export function InvoiceReviewDialog({ invoice, open, onClose }: InvoiceReviewDialogProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!invoice) return null;

  const items = invoice.invoiceItems || sampleItems;

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <title>فاتورة ${invoice.id}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Cairo', sans-serif; direction: rtl; padding: 20px; color: #1a1a2e; }
          .invoice-container { max-width: 800px; margin: 0 auto; border: 2px solid #1a1a2e; border-radius: 12px; overflow: hidden; }
          .invoice-header { background: #1a1a2e; color: white; padding: 24px; display: flex; justify-content: space-between; align-items: center; }
          .company-name { font-size: 22px; font-weight: 800; }
          .company-sub { font-size: 12px; opacity: 0.8; }
          .invoice-num { font-size: 18px; font-weight: 700; background: rgba(255,255,255,0.15); padding: 8px 16px; border-radius: 8px; }
          .invoice-meta { padding: 20px 24px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; border-bottom: 1px solid #e5e5e5; }
          .meta-item { display: flex; justify-content: space-between; padding: 4px 0; }
          .meta-label { color: #666; font-size: 13px; }
          .meta-value { font-weight: 600; font-size: 13px; }
          table { width: 100%; border-collapse: collapse; }
          th { background: #f0f0f5; padding: 10px 16px; text-align: right; font-weight: 700; font-size: 13px; color: #1a1a2e; }
          td { padding: 10px 16px; text-align: right; font-size: 13px; border-bottom: 1px solid #f0f0f5; }
          tr:hover { background: #fafafa; }
          .invoice-total { padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; background: #f8f8fc; }
          .total-label { font-size: 16px; font-weight: 700; }
          .total-value { font-size: 24px; font-weight: 800; color: #1a1a2e; }
          .invoice-footer { padding: 16px 24px; text-align: center; font-size: 11px; color: #999; border-top: 1px solid #e5e5e5; }
          .status-badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 600; }
          .status-paid { background: #dcfce7; color: #166534; }
          .status-partial { background: #fef3c7; color: #92400e; }
          .status-unpaid { background: #fce4ec; color: #c62828; }
          .status-pending { background: #e3f2fd; color: #1565c0; }
          @media print { body { padding: 0; } .invoice-container { border: none; } }
        </style>
      </head>
      <body>
        ${content.innerHTML}
      </body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => { printWindow.print(); }, 500);
  };

  const statusClass = invoice.status === "paid" ? "status-paid" : invoice.status === "partial" ? "status-partial" : invoice.status === "unpaid" ? "status-unpaid" : "status-pending";
  const statusLabel = invoice.status === "paid" ? "مدفوعة" : invoice.status === "partial" ? "جزئي" : invoice.status === "unpaid" ? "غير مدفوعة" : "قيد الانتظار";

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <span>مراجعة الفاتورة {invoice.id}</span>
            <Button onClick={handlePrint} className="gap-2" size="sm">
              <Printer className="h-4 w-4" />
              طباعة
            </Button>
          </DialogTitle>
        </DialogHeader>

        <div ref={printRef}>
          <div className="invoice-container">
            {/* Header */}
            <div className="invoice-header" style={{ background: "#1a1a2e", color: "white", padding: "24px", display: "flex", justifyContent: "space-between", alignItems: "center", borderRadius: "8px 8px 0 0" }}>
              <div>
                <div className="company-name" style={{ fontSize: "20px", fontWeight: 800 }}>أبناء محمد التمنه</div>
                <div className="company-sub" style={{ fontSize: "12px", opacity: 0.8 }}>للاستيراد والتصدير</div>
              </div>
              <div className="invoice-num" style={{ fontSize: "16px", fontWeight: 700, background: "rgba(255,255,255,0.15)", padding: "8px 16px", borderRadius: "8px" }}>
                {invoice.id}
              </div>
            </div>

            {/* Meta Info */}
            <div style={{ padding: "16px 24px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", borderBottom: "1px solid #e5e5e5" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>العميل</span>
                <span style={{ fontWeight: 600, fontSize: "13px" }}>{invoice.customer}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>التاريخ</span>
                <span style={{ fontWeight: 600, fontSize: "13px" }}>{invoice.date}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>نوع البيع</span>
                <span style={{ fontWeight: 600, fontSize: "13px" }}>{invoice.type}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>الحالة</span>
                <span className={statusClass} style={{ display: "inline-block", padding: "2px 10px", borderRadius: "20px", fontSize: "12px", fontWeight: 600 }}>{statusLabel}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>البائع</span>
                <span style={{ fontWeight: 600, fontSize: "13px" }}>{invoice.salesperson || "أحمد محمد"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#666", fontSize: "13px" }}>عدد الأصناف</span>
                <span style={{ fontWeight: 600, fontSize: "13px" }}>{invoice.items}</span>
              </div>
            </div>

            {/* Items Table */}
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ background: "#f0f0f5" }}>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>م</th>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>الصنف</th>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>الكمية</th>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>الوحدة</th>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>السعر</th>
                  <th style={{ padding: "10px 16px", textAlign: "right", fontWeight: 700, fontSize: "13px" }}>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid #f0f0f5" }}>
                    <td style={{ padding: "10px 16px", fontSize: "13px" }}>{i + 1}</td>
                    <td style={{ padding: "10px 16px", fontSize: "13px" }}>{item.name}</td>
                    <td style={{ padding: "10px 16px", fontSize: "13px" }}>{item.qty}</td>
                    <td style={{ padding: "10px 16px", fontSize: "13px" }}>{item.unit}</td>
                    <td style={{ padding: "10px 16px", fontSize: "13px" }}>{item.price} ج.م</td>
                    <td style={{ padding: "10px 16px", fontSize: "13px", fontWeight: 600 }}>{item.total} ج.م</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Total */}
            <div style={{ padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8f8fc" }}>
              <span style={{ fontSize: "16px", fontWeight: 700 }}>الإجمالي الكلي</span>
              <span style={{ fontSize: "24px", fontWeight: 800, color: "#1a1a2e" }}>{invoice.amount} ج.م</span>
            </div>

            {/* Footer */}
            <div style={{ padding: "12px 24px", textAlign: "center", fontSize: "11px", color: "#999", borderTop: "1px solid #e5e5e5" }}>
              أبناء محمد التمنه للاستيراد والتصدير | جميع الحقوق محفوظة © 2026
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
