import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { loadCustomers, getCustomerOpening, getCustomerAccountSummary, getCustomerWallet } from "@/lib/customersStorage";
import { buildPartyLedger } from "@/lib/partyLedger";
import { formatCurrency } from "@/lib/accounts";
import { openingBalanceView, partyBalanceView } from "@/lib/partyBalanceDisplay";
import { JOURNAL_UPDATED_EVENT } from "@/lib/journalEntries";

export default function CustomerLedgerPage() {
  const { id } = useParams();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(JOURNAL_UPDATED_EVENT, refresh);
    window.addEventListener("erp-cloud-data-updated", refresh);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, refresh);
      window.removeEventListener("erp-cloud-data-updated", refresh);
    };
  }, []);

  const customer = useMemo(() => loadCustomers().find((c) => c.id === id), [id, tick]);
  const opening = customer ? getCustomerOpening(customer) : 0;
  const arOpening = -opening;
  const openingView = openingBalanceView(opening);
  const ledger = useMemo(() => buildPartyLedger("customer", id || "", arOpening), [id, arOpening, tick]);
  const summary = useMemo(
    () => (customer ? getCustomerAccountSummary(customer, ledger.closing) : null),
    [customer, ledger.closing]
  );

  const columns = [
    { key: "date", label: "التاريخ" },
    { key: "reference", label: "رقم الفاتورة / المرجع" },
    { key: "statement", label: "البيان" },
    { key: "debit", label: "مدين (عليه)", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    { key: "credit", label: "دائن (له)", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    {
      key: "balance",
      label: "الرصيد",
      // الرصيد ما بيظهرش بالسالب — الاتجاه بالكلمة واللون
      render: (v: number) => {
        const view = partyBalanceView(v, "");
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
    { id: "open", date: "—", reference: "رصيد افتتاحي", statement: "رصيد أول المدة (له)", debit: opening < 0 ? -opening : 0, credit: opening > 0 ? opening : 0, balance: arOpening },
    ...ledger.rows,
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`محفظة العميل - ${customer?.name || id}`}
        subtitle="حركات الفواتير والتحصيلات — عليه يزيد بالفاتورة ويقل بالتحصيل"
        onPrint={() => printTable({ title: `دفتر أستاذ ${customer?.name || id}`, columns, data: rows })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={`الرصيد الافتتاحي (${openingView.label})`}
          value={formatCurrency(openingView.amount)}
          icon={Wallet}
          iconColor="bg-info/10 text-info"
        />
        <StatCard
          title="عليه (مستحق من العميل)"
          value={formatCurrency(summary?.owedByCustomer ?? 0)}
          icon={ArrowUpRight}
          iconColor="bg-destructive/10 text-destructive"
        />
        <StatCard
          title="له (مستحق للعميل)"
          value={formatCurrency(summary?.owedToCustomer ?? 0)}
          icon={ArrowDownLeft}
          iconColor="bg-success/10 text-success"
        />
        <StatCard
          title="رصيد المحفظة (فائض دفع)"
          value={formatCurrency(customer ? getCustomerWallet(customer) : 0)}
          icon={Wallet}
          iconColor="bg-primary/10 text-primary"
        />
      </div>
      <DataTable columns={columns} data={rows} />
    </div>
  );
}
