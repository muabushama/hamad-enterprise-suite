import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadCatalog,
  saveCatalog,
  DEFAULT_CATALOG,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { useCachedErpRows } from "@/lib/db/queries";
import { receiveStock } from "@/lib/stockMovementsStorage";
import { loadPurchaseInvoiceRows, savePurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";

type Draft = {
  id: string;
  sku: string;
  name: string;
  openingQty: string;
  openingUnitCost: string;
  openingDate: string;
  openingNote: string;
};

function toDraft(p: CatalogProduct): Draft {
  return {
    id: p.id,
    sku: p.sku || p.warehouseSku || p.id,
    name: p.nameAr || p.nameEn || p.sku || p.id,
    openingQty: p.openingQty != null ? String(p.openingQty) : "",
    openingUnitCost: p.openingUnitCost != null ? String(p.openingUnitCost) : "",
    openingDate: p.openingDate || new Date().toISOString().split("T")[0],
    openingNote: p.openingNote || "",
  };
}

export default function OpeningStockPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const catalog = useCachedErpRows<CatalogProduct>("erp_product_catalog_v1", DEFAULT_CATALOG);
  const [rows, setRows] = useState<Draft[] | null>(null);
  const drafts = rows ?? catalog.map(toDraft);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
    );
  }, [drafts, query]);

  const patch = (id: string, key: keyof Draft, value: string) => {
    setRows((prev) => (prev ?? catalog.map(toDraft)).map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  };

  const apply = () => {
    const batch = drafts.filter((d) => (Number(d.openingQty) || 0) > 0 && d.sku);
    if (!batch.length) {
      toast.error("أدخل كمية لصنف واحد على الأقل في هذه الدفعة");
      return;
    }
    const day = batch[0].openingDate || new Date().toISOString().split("T")[0];
    const existing = loadPurchaseInvoiceRows();
    const seq = existing.filter((r) => r.id.startsWith(`OPEN-${day}`)).length + 1;
    const invoiceId = `OPEN-${day}-${seq}`;
    const items = batch.map((d) => ({
      sku: d.sku,
      productId: d.id,
      name: d.name,
      qty: Number(d.openingQty) || 0,
      unitPrice: Number(d.openingUnitCost) || 0,
    }));
    const subtotalEGP = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    savePurchaseInvoiceRows([
      {
        id: invoiceId,
        supplier: "بضاعة أول المدة",
        currency: "EGP",
        amountForeign: String(subtotalEGP),
        subtotalEGP,
        tax: 0,
        amountEGP: subtotalEGP.toLocaleString("en-US"),
        date: day,
        shippingType: "opening",
        status: "paid",
        paidAmount: subtotalEGP,
        confirmed: true,
        statement: "فاتورة بضاعة أول المدة — تسجيل مرحلي",
        items,
        invoiceKind: "local",
      },
      ...existing,
    ]);
    const catalog = loadCatalog(DEFAULT_CATALOG);
    const next = catalog.map((p) => {
      const d = batch.find((r) => r.id === p.id);
      if (!d) return p;
      const qty = Number(d.openingQty) || 0;
      const cost = Number(d.openingUnitCost) || 0;
      return {
        ...p,
        openingQty: (p.openingQty || 0) + qty,
        openingUnitCost: cost || p.openingUnitCost,
        openingDate: d.openingDate || p.openingDate,
        openingNote: d.openingNote || p.openingNote,
        pendingPlacement: true,
      };
    });
    saveCatalog(next);
    for (const d of batch) {
      receiveStock({
        sku: d.sku,
        productName: d.name,
        qty: Number(d.openingQty) || 0,
        refType: "opening",
        refId: invoiceId,
        date: d.openingDate,
        note: d.openingNote || `بضاعة أول المدة — ${invoiceId}`,
        salePrice: Number(d.openingUnitCost) || undefined,
      });
    }
    setRows((prev) =>
      (prev ?? catalog.map(toDraft)).map((r) => (batch.some((b) => b.id === r.id) ? { ...r, openingQty: "" } : r)),
    );
    toast.success(`تم حفظ دفعة ${invoiceId} (${batch.length} أصناف) — يمكن إدخال دفعة تالية`);
    navigate("/warehouse/placement");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="بضاعة أول المدة"
        subtitle="سجّل على دفعات: كل حفظ ينشئ فاتورة شراء أول مدة ثم يفرّغ الكميات للدفعة التالية"
        onPrint={() =>
          printTable({
            title: "بضاعة أول المدة",
            columns: [
              { key: "sku", label: "الكود" },
              { key: "name", label: "الصنف" },
              { key: "openingQty", label: "الكمية" },
              { key: "openingUnitCost", label: "التكلفة" },
            ],
            data: filtered,
          })
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder="بحث بالاسم أو الكود…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button onClick={apply}>حفظ هذه الدفعة كفاتورة أول مدة</Button>
      </div>
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-right">
                <th className="p-2">الكود</th>
                <th className="p-2">المنتج</th>
                <th className="p-2">الكمية</th>
                <th className="p-2">تكلفة الوحدة</th>
                <th className="p-2">التاريخ</th>
                <th className="p-2">ملاحظة</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="p-2 font-mono text-xs" dir="ltr">{r.sku}</td>
                  <td className="p-2">{r.name}</td>
                  <td className="p-2">
                    <Input className="h-8 w-24" type="number" value={r.openingQty} onChange={(e) => patch(r.id, "openingQty", e.target.value)} />
                  </td>
                  <td className="p-2">
                    <Input className="h-8 w-28" type="number" value={r.openingUnitCost} onChange={(e) => patch(r.id, "openingUnitCost", e.target.value)} />
                  </td>
                  <td className="p-2">
                    <Input className="h-8 w-36" type="date" value={r.openingDate} onChange={(e) => patch(r.id, "openingDate", e.target.value)} />
                  </td>
                  <td className="p-2">
                    <Input className="h-8" value={r.openingNote} onChange={(e) => patch(r.id, "openingNote", e.target.value)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
