import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Wallet, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { printTable } from "@/lib/printUtils";
import { loadCustomerSuppliers, getCustomerSupplierLedger } from "@/lib/customerSuppliersStorage";
import { formatCurrency } from "@/lib/accounts";
import { partyBalanceView, supplierBalanceView } from "@/lib/partyBalanceDisplay";
import { JOURNAL_UPDATED_EVENT } from "@/lib/journalEntries";

export default function CustomerSupplierLedgerPage() {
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

  const row = useMemo(() => loadCustomerSuppliers().find((c) => c.id === id), [id, tick]);
  const ledgers = useMemo(() => (row ? getCustomerSupplierLedger(row) : null), [row, tick]);
  const asCustomerView = partyBalanceView(ledgers?.asCustomer.closing || 0);
  const asSupplierView = supplierBalanceView(ledgers?.asSupplier.closing || 0);

  const balanceColumn = (kind: "customer" | "supplier") => ({
    key: "balance",
    label: "الرصيد",
    // الرصيد موجب دايماً — «عليه» بالأحمر و«له» بالأخضر
    render: (v: number) => {
      const view = kind === "supplier" ? supplierBalanceView(v, "") : partyBalanceView(v, "");
      return (
        <span className={view.className}>
          {view.amount.toLocaleString("ar-EG")}
          {view.label !== "—" ? ` ${view.label}` : ""}
        </span>
      );
    },
  });

  const baseColumns = [
    { key: "date", label: "التاريخ" },
    { key: "reference", label: "المرجع" },
    { key: "statement", label: "البيان" },
    { key: "debit", label: "مدين", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
    { key: "credit", label: "دائن", render: (v: number) => (v ? v.toLocaleString("ar-EG") : "—") },
  ];
  const customerColumns = [...baseColumns, balanceColumn("customer")];
  const supplierColumns = [...baseColumns, balanceColumn("supplier")];
  const columns = customerColumns;

  const customerRows = ledgers
    ? [
        { id: "open-c", date: "—", reference: "رصيد افتتاحي", statement: "كعميل (له)", debit: ledgers.customerOpening < 0 ? -ledgers.customerOpening : 0, credit: ledgers.customerOpening > 0 ? ledgers.customerOpening : 0, balance: -ledgers.customerOpening },
        ...ledgers.asCustomer.rows,
      ]
    : [];
  const supplierRows = ledgers
    ? [
        { id: "open-s", date: "—", reference: "رصيد افتتاحي", statement: "كمورد", debit: ledgers.supplierOpening < 0 ? -ledgers.supplierOpening : 0, credit: ledgers.supplierOpening > 0 ? ledgers.supplierOpening : 0, balance: ledgers.supplierOpening },
        ...ledgers.asSupplier.rows,
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`كشف حساب موحّد — ${row?.name || id}`}
        subtitle="حركة العميل + حركة المورد لنفس الكيان"
        onPrint={() => printTable({ title: `كشف ${row?.name || id}`, columns, data: [...customerRows, ...supplierRows] })}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          title={`رصيد كعميل (${asCustomerView.label})`}
          value={formatCurrency(asCustomerView.amount)}
          icon={ArrowUpRight}
          iconColor="bg-destructive/10 text-destructive"
        />
        <StatCard
          title={`رصيد كمورد (${asSupplierView.label})`}
          value={formatCurrency(asSupplierView.amount)}
          icon={ArrowDownLeft}
          iconColor="bg-success/10 text-success"
        />
      </div>
      <Tabs defaultValue="customer" dir="rtl">
        <TabsList>
          <TabsTrigger value="customer">كعميل</TabsTrigger>
          <TabsTrigger value="supplier">كمورد</TabsTrigger>
        </TabsList>
        <TabsContent value="customer">
          <DataTable columns={customerColumns} data={customerRows} />
        </TabsContent>
        <TabsContent value="supplier">
          <DataTable columns={supplierColumns} data={supplierRows} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
