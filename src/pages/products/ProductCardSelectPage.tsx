import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { useCachedErpRows } from "@/lib/db/queries";
import { SearchableSelect } from "@/components/SearchableSelect";
import { Eye } from "lucide-react";

export default function ProductCardSelectPage() {
  const navigate = useNavigate();
  const products = useCachedErpRows("erp_product_catalog_v1", DEFAULT_CATALOG);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 20);
    return products.filter((p) => {
      const blob = [p.nameAr, p.sku ?? "", p.brandPath ?? "", p.brand ?? "", p.id].join(" ").toLowerCase();
      return blob.includes(q);
    }).slice(0, 20);
  }, [products, query]);

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeader
        title="كارت المنتج"
        subtitle="اختر منتجًا لعرض كارت التفاصيل الكاملة"
      />

      <div className="space-y-4 rounded-lg border p-4">
        <div>
          <Label>بحث سريع أو اختيار من القائمة</Label>
          <SearchableSelect
            value={selectedId}
            onChange={setSelectedId}
            options={products.map((p) => ({
              value: p.id,
              label: p.nameAr,
              hint: `${p.sku ?? p.id}${p.brandPath || p.brand ? ` · ${p.brandPath || p.brand}` : ""}`,
            }))}
            placeholder="اكتب أول حرف من اسم المنتج"
            emptyText="لا يوجد منتج مطابق"
          />
        </div>

        <Button
          className="w-full"
          disabled={!selectedId}
          onClick={() => navigate(`/products/${selectedId}/card`)}
        >
          <Eye className="h-4 w-4 ml-1" />
          عرض كارت التفاصيل
        </Button>
      </div>

      <div className="space-y-2">
        <Label>أو ابحث في القائمة</Label>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث بالاسم أو الكود…"
        />
        <ul className="rounded border divide-y max-h-72 overflow-y-auto">
          {filtered.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="w-full text-right px-3 py-2 hover:bg-muted text-sm"
                onClick={() => navigate(`/products/${p.id}/card`)}
              >
                <span className="font-medium">{p.nameAr}</span>
                {p.sku && (
                  <span className="text-muted-foreground mr-2">({p.sku})</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
