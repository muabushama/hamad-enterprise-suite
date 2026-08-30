import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import {
  loadCatalog,
  saveCatalog,
  DEFAULT_CATALOG,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import { receiveStock } from "@/lib/stockMovementsStorage";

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
  const [rows, setRows] = useState<Draft[]>(() => loadCatalog(DEFAULT_CATALOG).map(toDraft));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
    );
  }, [rows, query]);

  const patch = (id: string, key: keyof Draft, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  };

  const apply = () => {
    const catalog = loadCatalog(DEFAULT_CATALOG);
    const byId = new Map(catalog.map((p) => [p.id, p]));
    let moved = 0;
    const next = catalog.map((p) => {
      const d = rows.find((r) => r.id === p.id);
      if (!d) return p;
      const qty = Number(d.openingQty) || 0;
      const cost = Number(d.openingUnitCost) || 0;
      const updated: CatalogProduct = {
        ...p,
        openingQty: qty || undefined,
        openingUnitCost: cost || undefined,
        openingDate: d.openingDate || undefined,
        openingNote: d.openingNote || undefined,
        pendingPlacement: qty > 0 ? true : p.pendingPlacement,
      };
      byId.set(p.id, updated);
      return updated;
    });
    saveCatalog(next);
    for (const d of rows) {
      const qty = Number(d.openingQty) || 0;
      if (qty <= 0 || !d.sku) continue;
      receiveStock({
        sku: d.sku,
        productName: d.name,
        qty,
        refType: "opening",
        refId: `OPEN-${d.id}`,
        date: d.openingDate,
        note: d.openingNote || "بضاعة أول المدة",
        salePrice: Number(d.openingUnitCost) || undefined,
      });
      moved += 1;
    }
    toast.success(moved ? `تم تسجيل ${moved} حركة أول مدة — انتقل للتسكين` : "تم حفظ البيانات بدون كميات");
    if (moved) navigate("/warehouse/placement");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="بضاعة أول المدة"
        subtitle="إدخال جماعي للكميات الافتتاحية — يُنشئ حركات opening ثم يوجّهك لتسكين المنتجات"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-sm"
          placeholder="بحث بالاسم أو الكود…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button onClick={apply}>حفظ وإنشاء الحركات</Button>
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
