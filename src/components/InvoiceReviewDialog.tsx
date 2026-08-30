import { useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { SalesInvoiceCard, type InvoiceCardData } from "@/components/SalesInvoiceCard";

interface InvoiceReviewDialogProps {
  invoice: InvoiceCardData | null;
  open: boolean;
  onClose: () => void;
}

export function InvoiceReviewDialog({ invoice, open, onClose }: InvoiceReviewDialogProps) {
  const printRef = useRef<HTMLDivElement>(null);

  if (!invoice) return null;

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
        <meta name="color-scheme" content="light only" />
        <title>فاتورة بيع ${invoice.id}</title>
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
        <style>
          @page {
            size: A4;
            margin: 12mm 10mm;
          }
          * { margin: 0; padding: 0; box-sizing: border-box; color-scheme: light only; }
          html, body {
            font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif;
            direction: rtl;
            color: #0f2744 !important;
            background: #fff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          body { padding: 0; }
          img { max-width: 100%; }
          table { width: 100%; border-collapse: collapse; }
          .invoice-print-root { max-width: 100% !important; }
          @media print {
            body { padding: 0; background: #fff !important; }
            .invoice-print-root { box-shadow: none !important; }
          }
        </style>
      </head>
      <body>${content.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    // انتظر تحميل الخط والشعار قبل الطباعة
    setTimeout(() => {
      try {
        printWindow.focus();
        printWindow.print();
      } catch {
        /* ignore */
      }
    }, 500);
  };

  const cardInvoice: InvoiceCardData = {
    ...invoice,
    invoiceItems: invoice.invoiceItems?.map((it) => ({
      ...it,
      price: typeof it.price === "string" ? it.price : it.price,
      total: typeof it.total === "string" ? it.total : it.total,
    })),
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-2">
            <span>فاتورة بيع — {invoice.id}</span>
            <Button onClick={handlePrint} className="gap-2" size="sm">
              <Printer className="h-4 w-4" />
              طباعة
            </Button>
          </DialogTitle>
        </DialogHeader>

        <div
          ref={printRef}
          className="rounded-xl p-1 border bg-white shadow-sm"
          style={{ background: "#fff", color: "#0f2744", colorScheme: "light" }}
        >
          <SalesInvoiceCard invoice={cardInvoice} printable />
        </div>
      </DialogContent>
    </Dialog>
  );
}
