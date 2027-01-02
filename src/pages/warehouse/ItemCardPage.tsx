import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Package } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { getItemCard } from "@/lib/stockMovementsStorage";
import { DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import { DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { useCachedErpRows } from "@/lib/db/queries";

const refLabels: Record<string, string> = {
  purchase_invoice: "فاتورة شراء",
  sales_invoice: "فاتورة بيع",
  sales_return: "مرتجع مبيعات",
  purchase_return: "مرتجع مشتريات",
  adjustment: "تسوية",
  opening: "رصيد افتتاحي",
  transfer: "نقل",
};

export default function ItemCardPage() {
  const { sku } = useParams();
  const navigate = useNavigate();
  const inventory = useCachedErpRows("erp_inventory_v1", DEFAULT_INVENTORY);
  const catalog = useCachedErpRows("erp_product_catalog_v1", DEFAULT_CATALOG);
  const [search, setSearch] = useState("");

  const options = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of inventory) {
      const code = i.productCode || i.id;
      map.set(code, i.name);
    }
    for (const p of catalog) {
      const code = p.warehouseSku || p.sku || p.id;
      if (!map.has(code)) map.set(code, p.nameAr);
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [inventory, catalog]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q)
    );
  }, [options, search]);

  const [selected, setSelected] = useState(
    () => sku || options[0]?.code || inventory[0]?.productCode || inventory[0]?.id || ""
  );

  const productName =
    options.find((o) => o.code === selected)?.name ||
    inventory.find((i) => (i.productCode || i.id) === selected)?.name ||
    selected;

  const card = useMemo(() => getItemCard(selected), [selected]);
  const unit =
    inventory.find((i) => (i.productCode || i.id) === selected)?.unit || "وحدة";

  const columns = [
    { key: "date", label: "التاريخ" },
    { key: "refId", label: "رقم الإذن / الفاتورة" },
    {
      key: "refLabel",
      label: "النوع",
      render: (_: unknown, row: { refType: string }) => refLabels[row.refType] || row.refType,
    },
    {
      key: "qtyIn",
      label: "إضافة",
      render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—"),
    },
    {
      key: "qtyOut",
      label: "صرف",
      render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—"),
    },
    {
      key: "balance",
      label: "الرصيد (كمية)",
      render: (v: number) => <span className="font-semibold">{v.toLocaleString("ar-EG")}</span>,
    },
    { key: "note", label: "بيان" },
  ];

  const rows = card.rows.map((r) => ({ ...r, refLabel: refLabels[r.refType] || r.refType }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="كارت الصنف"
        subtitle="حركة الكميات: تاريخ / رقم الإذن أو الفاتورة / إضافة / صرف / رصيد"
        onPrint={() =>
          printTable({
            title: `كارت الصنف ${selected} — ${productName}`,
            columns: columns.filter((c) => c.key !== "actions"),
            data: rows,
          })
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2 space-y-2">
          <Label>بحث عن صنف</Label>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="اسم أو كود..."
          />
          <Label>اختر الصنف</Label>
          <Select
            value={selected}
            onValueChange={(v) => {
              setSelected(v);
              navigate(`/warehouse/item-card/${encodeURIComponent(v)}`);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="اختر صنفاً" />
            </SelectTrigger>
            <SelectContent>
              {filtered.length === 0 ? (
                <SelectItem value="__none" disabled>
                  لا توجد أصناف
                </SelectItem>
              ) : (
                filtered.map((o) => (
                  <SelectItem key={o.code} value={o.code}>
                    {o.name} ({o.code})
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
        <StatCard
          title="الرصيد الحالي"
          value={`${card.balance.toLocaleString("ar-EG")} ${unit}`}
          icon={Package}
          iconColor="bg-primary/10 text-primary"
        />
      </div>

      <DataTable columns={columns} data={rows} />
    </div>
  );
}
