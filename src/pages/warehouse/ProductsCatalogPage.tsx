import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { Edit } from "lucide-react";
import { DEFAULT_CATALOG, type CatalogProduct } from "@/lib/productCatalogStorage";
import { useCachedErpRows } from "@/lib/db/queries";

export default function ProductsCatalogPage() {
  const navigate = useNavigate();
  const rows = useCachedErpRows<CatalogProduct>("erp_product_catalog_v1", DEFAULT_CATALOG);

  const columns = [
    { key: "nameAr", label: "المنتج" },
    { key: "sku", label: "SKU" },
    { key: "brand", label: "العلامة" },
    {
      key: "saleMode",
      label: "البيع",
      render: (v: string) => (v === "assembly" ? "تجميع" : "بيع نهائي"),
    },
    {
      key: "showInSales",
      label: "في المبيعات",
      render: (v: boolean) => <StatusBadge status={v ? "active" : "inactive"} />,
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: CatalogProduct) => (
        <Button variant="ghost" size="sm" onClick={() => navigate(`/warehouse/catalog/${row.id}/edit`)}>
          <Edit className="h-4 w-4 ml-1" />
          تعديل
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="شجرة المنتجات والمواصفات"
        subtitle="وحدات، أكواد، باركود، تنبيه كمية، تجميع/بيع نهائي — يُطابق جدول product_catalog_entries في قاعدة البيانات"
        actionLabel="إضافة صنف"
        onAction={() => navigate("/warehouse/catalog/new")}
      />
      <DataTable columns={columns} data={rows} />
    </div>
  );
}
