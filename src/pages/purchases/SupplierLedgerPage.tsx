import { useMemo } from "react";
import { useErpDataRevision } from "@/hooks/useErpLoadState";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Wallet } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { loadSuppliers, getSupplierOpening, getSupplierOpeningEgp } from "@/lib/suppliersStorage";
import { fromEGP } from "@/lib/currencyRatesStorage";
import { buildPartyLedger } from "@/lib/partyLedger";
import { supplierBalanceView } from "@/lib/partyBalanceDisplay";

export default function SupplierLedgerPage() {
  const { id } = useParams();
  const revision = useErpDataRevision();
  const supplier = useMemo(() => loadSuppliers().find((s) => s.id === id), [id, revision]);
  const opening = supplier ? getSupplierOpening(supplier) : 0;
  const openingEgp = supplier ? getSupplierOpeningEgp(supplier) : 0;
  const ledger = useMemo(() => buildPartyLedger("supplier", id || "", openingEgp), [id, openingEgp, revision]);
  const currency = supplier?.currency || "EGP";
  const closingFx = fromEGP(ledger.closing, currency);
  const openingView = supplierBalanceView(opening);
  const closingView = supplierBalanceView(closingFx);

  const columns = [
    { key: "date", label: "التاريخ" },
    { key: "reference", label: "رقم الفاتورة / المرجع" },
    { key: "statement", label: "البيان" },
    { key: "debit", label: "مدين", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    { key: "credit", label: "دائن", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    {
      key: "balance",
      label: "الرصيد",
      // رصيد المورد الموجب يعني مستحق له — نعرضه موجباً بكلمة «له»
      render: (v: number) => {
        const view = supplierBalanceView(v, "");
        return (
          <span className={view.className}>
            {view.amount.toLocaleString("ar-EG")}
            {view.label !== "—" ? ` ${view.label}` : ""}
          </span>
        );
      },
    },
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
        <StatCard
          title={`الرصيد الافتتاحي (${openingView.label})`}
          value={`${openingView.amount.toLocaleString("en-US")} ${currency}`}
          icon={Wallet}
          iconColor="bg-info/10 text-info"
        />
        <StatCard
          title={`الرصيد الحالي (${closingView.label})`}
          value={`${closingView.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${currency}`}
          icon={Wallet}
          iconColor="bg-primary/10 text-primary"
        />
      </div>
      <DataTable columns={columns} data={rows} />
    </div>
  );
}
