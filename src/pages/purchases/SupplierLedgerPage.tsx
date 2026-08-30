import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Wallet } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { loadSuppliers, getSupplierOpening } from "@/lib/suppliersStorage";
import { buildPartyLedger } from "@/lib/partyLedger";
import { formatCurrency } from "@/lib/accounts";

export default function SupplierLedgerPage() {
  const { id } = useParams();
  const supplier = useMemo(() => loadSuppliers().find((s) => s.id === id), [id]);
  const opening = supplier ? getSupplierOpening(supplier) : 0;
  const ledger = useMemo(() => buildPartyLedger("supplier", id || "", opening), [id, opening]);

  const columns = [
    { key: "date", label: "التاريخ" },
    { key: "reference", label: "رقم الفاتورة / المرجع" },
    { key: "statement", label: "البيان" },
    { key: "debit", label: "مدين", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    { key: "credit", label: "دائن", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    { key: "balance", label: "الرصيد", render: (v: number) => <span className="font-semibold">{formatCurrency(v).replace(" ج.م", "")}</span> },
  ];

  const rows = [
    { id: "open", date: "—", reference: "رصيد افتتاحي", statement: "رصيد أول المدة", debit: opening < 0 ? -opening : 0, credit: opening > 0 ? opening : 0, balance: opening },
    ...ledger.rows,
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`دفتر أستاذ المورد - ${supplier?.name || id}`}
        subtitle="كل الحركات الموسومة بالمورد من فواتير الشراء والسداد"
        onPrint={() => printTable({ title: `دفتر أستاذ ${supplier?.name || id}`, columns, data: rows })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard title="الرصيد الافتتاحي" value={formatCurrency(opening)} icon={Wallet} iconColor="bg-info/10 text-info" />
        <StatCard title="الرصيد الحالي (مستحق للمورد)" value={formatCurrency(ledger.closing)} icon={Wallet} iconColor="bg-primary/10 text-primary" />
      </div>
      <DataTable columns={columns} data={rows} />
    </div>
  );
}
