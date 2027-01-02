import { useEffect, useMemo, useState } from "react";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2, Plus, GitMerge, BookOpen, Wallet, MapPin, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { customerDeleteBlockers } from "@/lib/referenceGuards";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  type Customer,
  loadCustomers,
  nextCustomerId,
  getCustomerWallet,
  getCustomerAccountSummary,
  customerArOpening,
  emptyCustomerCustomSlots,
} from "@/lib/customersStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { persistBusinessRecord, removeBusinessRecord } from "@/lib/erpStore";
import { partyLiveBalance } from "@/lib/partyLedger";
import {
  reassignJournalParty,
  JOURNAL_UPDATED_EVENT,
  getJournalEntries,
} from "@/lib/journalEntries";
import { applyStandaloneCustomerPayment, outstandingTotalForParty } from "@/lib/partyPayments";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";
import { formatCurrency } from "@/lib/accounts";
import { activeSalesGroupNames } from "@/lib/salesGroupsStorage";
import { openGoogleMaps, toGoogleMapsUrl } from "@/lib/mapsLocation";
import { MapLocationPicker } from "@/components/MapLocationPicker";

type CustomFieldRow = { id: string; label: string; value: string };

function defaultSalesGroup(): string {
  return activeSalesGroupNames()[0] || "";
}

const emptyForm = () => ({
  name: "", type: "B2B", category: defaultSalesGroup(), phone: "", facebook: "", salesperson: "",
  currency: "EGP", title: "", middleName: "", lastName: "", group: "", activityName: "",
  phone2: "", email: "", commercialReg: "", taxNumber: "", openingBalance: "",
  dealMethod: "cash", payPeriod: "monthly", alertPeriod: "daily", creditLimit: "",
  address1: "", addressLine: "", city: "", country: "مصر", nation: "", location1: "", location2: "",
  postalCode: "", shippingAddress: "", shippingAddress2: "", mapsUrl: "",
  bankAccount1: "", bankName1: "", bankBranch1: "",
  bankAccount2: "", bankName2: "", bankBranch2: "",
});

function padCustomFields(rows: CustomFieldRow[] | undefined): CustomFieldRow[] {
  const base = (rows ?? []).map((c) => ({ ...c, id: c.id || fid() }));
  while (base.length < 10) base.push({ id: fid(), label: "", value: "" });
  return base.slice(0, 10);
}

function fid() {
  return `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

function parseNum(s: string | undefined): number {
  return Number(String(s ?? "0").replace(/,/g, "")) || 0;
}

function formatOpeningBalance(value: string): string {
  const n = Number(String(value || "0")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[^\d.-]/g, "")) || 0;
  return n ? n.toLocaleString("ar-EG") : "0";
}

export default function CustomersPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = usePersistentRows<Customer>("erp_customers_v1", []);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Customer | null>(null);
  const [reviewItem, setReviewItem] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [salesGroupTick, setSalesGroupTick] = useState(0);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Customer | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergePrimary, setMergePrimary] = useState("");
  const [mergeSecondary, setMergeSecondary] = useState("");
  const [collectOpen, setCollectOpen] = useState(false);
  const [collectCustomer, setCollectCustomer] = useState<Customer | null>(null);
  const [collectForm, setCollectForm] = useState({ amount: "", payTo: "cash" as "cash" | "bank", note: "" });
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);
  const [ledgerTick, setLedgerTick] = useState(0);

  useEffect(() => {
    const refresh = () => setLedgerTick((t) => t + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(JOURNAL_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(JOURNAL_UPDATED_EVENT, refresh);
    };
  }, []);

  const liveBalances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of customers) {
      map[c.id] = partyLiveBalance("customer", c.id, customerArOpening(c));
    }
    return map;
  }, [customers, ledgerTick]);

  const accountSummaries = useMemo(() => {
    const map: Record<string, ReturnType<typeof getCustomerAccountSummary>> = {};
    for (const c of customers) {
      map[c.id] = getCustomerAccountSummary(c, liveBalances[c.id] ?? 0);
    }
    return map;
  }, [customers, liveBalances]);

  const displayRows = useMemo(
    () =>
      customers.map((c) => {
        const s = accountSummaries[c.id];
        return {
          ...c,
          // لا نكتب الرصيد الحيّ فوق balance المخزّن حتى لا يتسرب لـ openingBalance عند التعديل
          owedByCustomer: s?.owedByCustomer ?? 0,
          owedToCustomer: s?.owedToCustomer ?? 0,
          walletDisplay: s?.wallet ?? 0,
          arBalanceDisplay: formatCurrency(s?.arBalance ?? 0).replace(" ج.م", ""),
        };
      }),
    [customers, accountSummaries]
  );

  const salesGroupNames = useMemo(() => activeSalesGroupNames(), [salesGroupTick, open]);
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const openEdit = (row: Customer) => {
    setSalesGroupTick((t) => t + 1);
    // نقرأ من المصدر المخزّن مش من صف العرض (عشان balance الحيّ ما يدخلش في الافتتاحي)
    const source = customers.find((c) => c.id === row.id) || row;
    setEditItem(source);
    const groups = activeSalesGroupNames();
    const category =
      source.category && groups.includes(source.category)
        ? source.category
        : source.category || groups[0] || "";
    setForm({
      ...emptyForm(),
      name: source.name, type: source.type, category, phone: source.phone,
      facebook: source.facebook ?? "", salesperson: source.salesperson,
      currency: source.currency ?? "EGP", title: source.title ?? "", middleName: source.middleName ?? "",
      lastName: source.lastName ?? "", group: source.group ?? "", activityName: source.activityName ?? "",
      phone2: source.phone2 ?? "", email: source.email ?? "",
      commercialReg: source.commercialReg ?? "", taxNumber: source.taxNumber ?? "",
      openingBalance:
        source.openingBalance !== undefined && source.openingBalance !== null
          ? String(source.openingBalance)
          : "0",
      dealMethod: source.dealMethod ?? "cash", payPeriod: source.payPeriod ?? "monthly",
      alertPeriod: source.alertPeriod ?? "daily", creditLimit: source.creditLimit ?? "",
      address1: source.address1 ?? "", addressLine: source.addressLine ?? "", city: source.city ?? "",
      country: source.country ?? "مصر", nation: source.nation ?? "",
      location1: source.location1 ?? "", location2: source.location2 ?? "",
      postalCode: source.postalCode ?? "",
      shippingAddress: source.shippingAddress ?? "", shippingAddress2: source.shippingAddress2 ?? "",
      mapsUrl: source.mapsUrl ?? "",
      bankAccount1: source.bankAccount1 ?? "", bankName1: source.bankName1 ?? "", bankBranch1: source.bankBranch1 ?? "",
      bankAccount2: source.bankAccount2 ?? "", bankName2: source.bankName2 ?? "", bankBranch2: source.bankBranch2 ?? "",
    });
    setCustomFields(padCustomFields(source.customFields));
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود العميل" },
    { key: "name", label: "الاسم" },
    { key: "category", label: "المجموعة البيعية" },
    { key: "phone", label: "الهاتف" },
    { key: "salesperson", label: "البائع المسؤول" },
    {
      key: "owedByCustomer",
      label: "عليه",
      render: (v: number) => (
        <span className={v > 0 ? "font-semibold text-destructive" : "text-muted-foreground"}>
          {Number(v || 0).toLocaleString("ar-EG")}
        </span>
      ),
    },
    {
      key: "owedToCustomer",
      label: "له",
      render: (v: number) => (
        <span className={v > 0 ? "font-semibold text-success" : "text-muted-foreground"}>
          {Number(v || 0).toLocaleString("ar-EG")}
        </span>
      ),
    },
    {
      key: "walletDisplay",
      label: "المحفظة",
      render: (v: number) => `${Number(v || 0).toLocaleString("ar-EG")} ج.م`,
    },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: Customer) => (
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-success" title="تحصيل من العميل" onClick={(e) => { e.stopPropagation(); setCollectCustomer(row); setCollectForm({ amount: "", payTo: "cash", note: "" }); setCollectOpen(true); }}><Wallet className="h-4 w-4" /></Button>
          {row.mapsUrl ? (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-primary"
              title="فتح الموقع على خرائط جوجل"
              onClick={(e) => {
                e.stopPropagation();
                if (!openGoogleMaps(row.mapsUrl)) toast.error("لينك الموقع غير صالح");
              }}
            >
              <MapPin className="h-4 w-4" />
            </Button>
          ) : null}
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" title="كشف حساب" onClick={(e) => { e.stopPropagation(); navigate(`/sales/customers/${row.id}/ledger`); }}><BookOpen className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const handleSave = async () => {
    if (!form.name || !form.phone) { toast.error("يرجى إدخال الاسم والهاتف على الأقل"); return; }
    if (!form.category) {
      toast.error("اختر المجموعة البيعية (طريقة التسعير)");
      return;
    }
    const cleanCustom = customFields.filter((c) => c.label.trim() || c.value.trim());
    // عميل جديد: الرصيد الافتتاحي صفر إلا لو المستخدم كتبه صراحة
    const openingRaw = String(form.openingBalance ?? "").trim();
    const openingBalance = editItem ? openingRaw || "0" : openingRaw || "0";
    const openingBalanceDisplay = formatOpeningBalance(openingBalance);
    if (editItem) {
      const next = {
        ...editItem,
        ...form,
        openingBalance,
        balance: openingBalanceDisplay,
        walletBalance: getCustomerWallet(editItem),
        customFields: cleanCustom,
      };
      try {
        await persistBusinessRecord("erp_customers_v1", next as unknown as Record<string, unknown>);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return;
      }
      setCustomers(customers.map((c) => (c.id === editItem.id ? next : c)));
      toast.success("تم تعديل بيانات العميل");
    } else {
      const reservedIds = getJournalEntries()
        .filter((e) => e.partyType === "customer" && e.partyId)
        .map((e) => e.partyId as string);
      const newId = nextCustomerId(customers, reservedIds);
      const next = {
        id: newId,
        ...form,
        openingBalance,
        balance: openingBalanceDisplay,
        walletBalance: 0,
        status: "active",
        customFields: cleanCustom,
      };
      try {
        await persistBusinessRecord("erp_customers_v1", next as unknown as Record<string, unknown>);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return;
      }
      setCustomers([next, ...customers]);
      toast.success("تم إضافة العميل بنجاح");
    }
    setOpen(false); setEditItem(null);
    setForm(emptyForm());
    setCustomFields([]);
  };

  const openAdd = () => {
    setSalesGroupTick((t) => t + 1);
    setEditItem(null);
    setForm(emptyForm());
    setCustomFields([]);
    setOpen(true);
  };

  const doMerge = () => {
    if (!mergePrimary || !mergeSecondary || mergePrimary === mergeSecondary) {
      toast.error("اختر عميلين مختلفين للدمج");
      return;
    }
    const primary = customers.find((c) => c.id === mergePrimary);
    const secondary = customers.find((c) => c.id === mergeSecondary);
    if (!primary || !secondary) return;
    const mergedBalance = (
      (liveBalances[primary.id] ?? 0) + (liveBalances[secondary.id] ?? 0)
    ).toLocaleString("ar-EG");
    const merged: Customer = {
      ...primary,
      balance: mergedBalance,
      walletBalance: getCustomerWallet(primary) + getCustomerWallet(secondary),
      customFields: [...(primary.customFields ?? []), ...(secondary.customFields ?? [])],
    };
    void (async () => {
      try {
        const movedJournals = await reassignJournalParty("customer", secondary.id, primary.id, primary.name);
        await persistBusinessRecord("erp_customers_v1", merged as unknown as Record<string, unknown>);
        await removeBusinessRecord("erp_customers_v1", secondary.id);
        setCustomers(customers.filter((c) => c.id !== secondary.id).map((c) => (c.id === primary.id ? merged : c)));
        toast.success(
          movedJournals
            ? `تم دمج «${secondary.name}» داخل «${primary.name}» ونقل ${movedJournals} قيد محاسبي`
            : `تم دمج «${secondary.name}» داخل «${primary.name}» وتجميع الرصيد`
        );
        setMergeOpen(false); setMergePrimary(""); setMergeSecondary("");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    })();
  };

  const runCollect = (choice: OverpaymentChoice) => {
    if (!collectCustomer) return;
    const amount = Number(collectForm.amount);
    try {
      const result = applyStandaloneCustomerPayment({
        customer: { id: collectCustomer.id, name: collectCustomer.name },
        amount,
        payTo: collectForm.payTo,
        statement: collectForm.note || `تحصيل من ${collectCustomer.name}`,
        overpayment: choice,
      });
      setCustomers(loadCustomers());
      setLedgerTick((t) => t + 1);
      setOverpayAsk(null);
      setCollectOpen(false);
      setCollectCustomer(null);
      toast.success(
        result.walletCredit > 0
          ? `تم التحصيل — ${result.appliedToInvoices.toLocaleString("ar-EG")} على الفواتير و ${result.walletCredit.toLocaleString("ar-EG")} للمحفظة`
          : "تم التحصيل وتحديث عليه/له والمحفظة"
      );
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const startCollect = () => {
    if (!collectCustomer) return;
    const amount = Number(collectForm.amount);
    if (!amount || amount <= 0) { toast.error("أدخل مبلغاً صحيحاً"); return; }
    const due = outstandingTotalForParty("sales", collectCustomer.id, collectCustomer.name);
    // المبلغ الأكبر من المستحق كان يروح للمحفظة صامتاً — المستخدم يقرر
    if (needsOverpaymentDecision(amount, due)) {
      setOverpayAsk({ paid: amount, due });
      return;
    }
    runCollect("wallet");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="العملاء" subtitle="محفظة كل عميل: عليه من الفواتير، وله من الرصيد/الفائض — يتحدّث مع كل فاتورة وتحصيل" actionLabel="عميل جديد" onAction={openAdd} onPrint={() => printTable({ title: "العملاء", columns, data: displayRows })} />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setMergeOpen(true)}>
          <GitMerge className="h-4 w-4 ml-1" />
          دمج عملاء
        </Button>
      </div>
      <DataTable columns={columns} data={displayRows} onRowClick={(row) => setReviewItem(row as Customer)} />

      {/* Review Dialog */}
      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تفاصيل العميل - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {(() => {
                const s = accountSummaries[reviewItem.id] || getCustomerAccountSummary(reviewItem, liveBalances[reviewItem.id] ?? 0);
                return (
                  <div className="rounded-lg border bg-muted/30 p-3 grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="text-xs text-muted-foreground">عليه</div>
                      <div className="text-base font-bold text-destructive">{s.owedByCustomer.toLocaleString("ar-EG")}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">له</div>
                      <div className="text-base font-bold text-success">{s.owedToCustomer.toLocaleString("ar-EG")}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">المحفظة</div>
                      <div className="text-base font-bold">{s.wallet.toLocaleString("ar-EG")}</div>
                    </div>
                  </div>
                );
              })()}
              {[
                { label: "كود العميل", value: reviewItem.id },
                { label: "الاسم", value: reviewItem.name },
                { label: "النوع", value: reviewItem.type },
                { label: "التصنيف / المجموعة البيعية", value: reviewItem.category },
                { label: "تصنيف داخلي", value: reviewItem.group },
                { label: "فيسبوك", value: reviewItem.facebook },
                { label: "اسم النشاط", value: reviewItem.activityName },
                { label: "الهاتف", value: reviewItem.phone },
                { label: "هاتف بديل", value: reviewItem.phone2 },
                { label: "البريد الإلكتروني", value: reviewItem.email },
                { label: "العملة", value: reviewItem.currency },
                { label: "السجل التجاري", value: reviewItem.commercialReg },
                { label: "طريقة التعامل", value: reviewItem.dealMethod === "credit" ? "آجل" : "كاش" },
                { label: "فترة الدفع", value: reviewItem.payPeriod === "daily" ? "يومي" : reviewItem.payPeriod === "weekly" ? "أسبوعي" : "شهري" },
                { label: "فترة الإنذار", value: reviewItem.alertPeriod === "daily" ? "يومي" : reviewItem.alertPeriod === "weekly" ? "أسبوعي" : "شهري" },
                { label: "الحد الائتماني", value: reviewItem.creditLimit },
                { label: "الرصيد الافتتاحي", value: reviewItem.openingBalance },
                { label: "العنوان الأول", value: reviewItem.address1 },
                { label: "سطر العنوان", value: reviewItem.addressLine },
                { label: "المدينة", value: reviewItem.city },
                { label: "البلد", value: reviewItem.country },
                { label: "الدولة", value: reviewItem.nation },
                { label: "اللوكيشن 1", value: reviewItem.location1 },
                { label: "اللوكيشن 2", value: reviewItem.location2 },
                { label: "الرمز البريدي", value: reviewItem.postalCode },
                { label: "عنوان الشحن 1", value: reviewItem.shippingAddress },
                { label: "عنوان الشحن 2", value: reviewItem.shippingAddress2 },
                { label: "رقم الحساب 1", value: reviewItem.bankAccount1 },
                { label: "البنك 1", value: reviewItem.bankName1 },
                { label: "الفرع 1", value: reviewItem.bankBranch1 },
                { label: "رقم الحساب 2", value: reviewItem.bankAccount2 },
                { label: "البنك 2", value: reviewItem.bankName2 },
                { label: "الفرع 2", value: reviewItem.bankBranch2 },
                { label: "البائع المسؤول", value: reviewItem.salesperson },
              ].filter((r) => r.value).map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium text-left max-w-[60%] break-all">{value}</span>
                </div>
              ))}
              {reviewItem.mapsUrl ? (
                <div className="flex justify-between items-center gap-2 py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">لوكيشن العميل</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={() => {
                      if (!openGoogleMaps(reviewItem.mapsUrl)) toast.error("لينك الموقع غير صالح");
                    }}
                  >
                    <MapPin className="h-4 w-4" />
                    فتح على خرائط جوجل
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : null}
              {!!reviewItem.customFields?.length && reviewItem.customFields.map((c) => (
                <div key={c.id} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{c.label}</span>
                  <span className="text-sm font-medium">{c.value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add/Edit Dialog */}
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل بيانات العميل" : "إضافة عميل جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label className="text-base font-semibold text-foreground">
                  المجموعة البيعية <span className="text-destructive">*</span>
                </Label>
                <Link
                  to="/products/sales-groups"
                  className="text-xs text-primary underline"
                  onClick={() => setOpen(false)}
                >
                  إدارة طرق البيع
                </Link>
              </div>
              <Select
                value={form.category || undefined}
                onValueChange={(v) => set("category", v)}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="اختر طريقة البيع (جملة / قطاعي / ورش…)" />
                </SelectTrigger>
                <SelectContent>
                  {salesGroupNames.map((g) => (
                    <SelectItem key={g} value={g}>{g}</SelectItem>
                  ))}
                  {form.category && !salesGroupNames.includes(form.category) && (
                    <SelectItem value={form.category}>{form.category} (سابقة)</SelectItem>
                  )}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                تحدد أسعار بيع المنتجات لهذا العميل في الفواتير.
              </p>
              {salesGroupNames.length === 0 && (
                <p className="text-xs text-amber-700">
                  لا توجد طرق بيع نشطة — أضفها أولاً من المجموعات البيعية.
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label>اللقب</Label>
                <Select value={form.title || "none"} onValueChange={(v) => set("title", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    <SelectItem value="السيد">السيد</SelectItem>
                    <SelectItem value="السيدة">السيدة</SelectItem>
                    <SelectItem value="شركة">شركة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2"><Label>اسم العميل</Label><Input value={form.name} onChange={e => set("name", e.target.value)} /></div>
              <div><Label>الاسم الثاني</Label><Input value={form.middleName} onChange={e => set("middleName", e.target.value)} /></div>
              <div><Label>اسم العائلة</Label><Input value={form.lastName} onChange={e => set("lastName", e.target.value)} /></div>
              <div><Label>تصنيف داخلي (اختياري)</Label><Input value={form.group} onChange={e => set("group", e.target.value)} placeholder="مجموعة تنظيمية وليست للتسعير" /></div>
              <div><Label>اسم النشاط</Label><Input value={form.activityName} onChange={e => set("activityName", e.target.value)} /></div>
              <div>
                <Label>عملة التعامل</Label>
                <Select value={form.currency} onValueChange={(v) => set("currency", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="EGP">جنيه مصري</SelectItem>
                    <SelectItem value="USD">دولار</SelectItem>
                    <SelectItem value="EUR">يورو</SelectItem>
                    <SelectItem value="SAR">ريال سعودي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => set("phone", e.target.value)} /></div>
              <div><Label>فيسبوك</Label><Input dir="ltr" value={form.facebook} onChange={e => set("facebook", e.target.value)} placeholder="رابط أو اسم الصفحة" /></div>
              <div><Label>هاتف بديل</Label><Input value={form.phone2} onChange={e => set("phone2", e.target.value)} /></div>
              <div><Label>البريد الإلكتروني</Label><Input type="email" dir="ltr" value={form.email} onChange={e => set("email", e.target.value)} /></div>
              <div><Label>رقم السجل التجاري</Label><Input dir="ltr" value={form.commercialReg} onChange={e => set("commercialReg", e.target.value)} /></div>
              <div><Label>البطاقة الضريبية</Label><Input dir="ltr" value={form.taxNumber} onChange={e => set("taxNumber", e.target.value)} /></div>
            </div>

            {customFields.filter((c) => c.label.trim()).length > 0 && (
              <div className="grid gap-3 sm:grid-cols-3 rounded-lg border p-3">
                {customFields.filter((c) => c.label.trim()).map((c) => (
                  <div key={c.id}>
                    <Label>{c.label}</Label>
                    <Input value={c.value} onChange={(e) => setCustomFields((cf) => cf.map((x) => x.id === c.id ? { ...x, value: e.target.value } : x))} />
                  </div>
                ))}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>البائع المسؤول</Label><Input value={form.salesperson} onChange={e => set("salesperson", e.target.value)} /></div>
              <div>
                <Label>طريقة التعامل</Label>
                <Select value={form.dealMethod} onValueChange={v => set("dealMethod", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="cash">كاش</SelectItem><SelectItem value="credit">آجل</SelectItem></SelectContent>
                </Select>
              </div>
              <div>
                <Label>فترة الدفع</Label>
                <Select value={form.payPeriod} onValueChange={v => set("payPeriod", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">شهري</SelectItem>
                    <SelectItem value="daily">يومي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>فترة الإنذار</Label>
                <Select value={form.alertPeriod} onValueChange={v => set("alertPeriod", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">يومي</SelectItem>
                    <SelectItem value="weekly">أسبوعي</SelectItem>
                    <SelectItem value="monthly">شهري</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>الحد الائتماني</Label><Input type="number" value={form.creditLimit} onChange={e => set("creditLimit", e.target.value)} /></div>
              <div>
                <Label>الرصيد الافتتاحي (له)</Label>
                <Input type="number" min={0} value={form.openingBalance} onChange={e => set("openingBalance", e.target.value)} />
                <p className="mt-1 text-[11px] text-muted-foreground">المبلغ الموجب رصيد للعميل (ليه) وليس دين عليه</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2"><Label>العنوان الأول</Label><Input value={form.address1} onChange={e => set("address1", e.target.value)} /></div>
              <div><Label>سطر العنوان</Label><Input value={form.addressLine} onChange={e => set("addressLine", e.target.value)} /></div>
              <div><Label>المدينة</Label><Input value={form.city} onChange={e => set("city", e.target.value)} /></div>
              <div><Label>البلد</Label><Input value={form.country} onChange={e => set("country", e.target.value)} /></div>
              <div><Label>الدولة</Label><Input value={form.nation} onChange={e => set("nation", e.target.value)} /></div>
              <div><Label>اللوكيشن 1</Label><Input value={form.location1} onChange={e => set("location1", e.target.value)} /></div>
              <div><Label>اللوكيشن 2</Label><Input value={form.location2} onChange={e => set("location2", e.target.value)} /></div>
              <div><Label>الرمز البريدي</Label><Input dir="ltr" value={form.postalCode} onChange={e => set("postalCode", e.target.value)} /></div>
              <div className="sm:col-span-3"><Label>عنوان الشحن 1</Label><Input value={form.shippingAddress} onChange={e => set("shippingAddress", e.target.value)} /></div>
              <div className="sm:col-span-3"><Label>عنوان الشحن 2</Label><Input value={form.shippingAddress2} onChange={e => set("shippingAddress2", e.target.value)} /></div>
              <div className="sm:col-span-3 space-y-1.5">
                <Label>رابط الخرائط (Google Maps)</Label>
                <MapLocationPicker value={form.mapsUrl} onChange={(url) => set("mapsUrl", url)} />
              </div>
            </div>

            <div className="rounded-lg border p-3 space-y-3">
              <p className="text-sm font-medium">الحسابات البنكية</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div><Label>رقم حساب العميل 1</Label><Input dir="ltr" value={form.bankAccount1} onChange={e => set("bankAccount1", e.target.value)} /></div>
                <div><Label>اسم البنك</Label><Input value={form.bankName1} onChange={e => set("bankName1", e.target.value)} /></div>
                <div><Label>اسم الفرع</Label><Input value={form.bankBranch1} onChange={e => set("bankBranch1", e.target.value)} /></div>
                <div><Label>رقم حساب العميل 2</Label><Input dir="ltr" value={form.bankAccount2} onChange={e => set("bankAccount2", e.target.value)} /></div>
                <div><Label>اسم البنك</Label><Input value={form.bankName2} onChange={e => set("bankName2", e.target.value)} /></div>
                <div><Label>اسم الفرع</Label><Input value={form.bankBranch2} onChange={e => set("bankBranch2", e.target.value)} /></div>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <Label>حقول مخصصة فارغة (1–10)</Label>
                <Button type="button" variant="outline" size="sm" disabled={customFields.length >= 10}
                  onClick={() => setCustomFields((cf) => [...cf, { id: fid(), label: "", value: "" }])}>
                  <Plus className="h-4 w-4 ml-1" />إضافة خانة
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">أضف اسم الخانة هنا، والقيمة تُملأ أعلى الفورم بعد الإضافة.</p>
              {customFields.map((c, idx) => (
                <div key={c.id} className="grid gap-2 sm:grid-cols-[auto,1fr,auto] items-end">
                  <span className="text-xs text-muted-foreground pb-2">{idx + 1}</span>
                  <Input placeholder={`اسم الخانة ${idx + 1}`} value={c.label} onChange={(e) => setCustomFields((cf) => cf.map((x) => x.id === c.id ? { ...x, label: e.target.value } : x))} />
                  <Button type="button" variant="ghost" size="icon" className="text-destructive h-9 w-9" onClick={() => setCustomFields((cf) => cf.filter((x) => x.id !== c.id))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة العميل"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Merge Dialog */}
      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>دمج عميلين</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-muted-foreground">سيتم الاحتفاظ بالعميل الأساسي وتجميع رصيد العميل المدموج بداخله ثم حذفه.</p>
            <div>
              <Label>العميل الأساسي (يبقى)</Label>
              <Select value={mergePrimary} onValueChange={setMergePrimary}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>العميل المراد دمجه (يُحذف)</Label>
              <Select value={mergeSecondary} onValueChange={setMergeSecondary}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>{customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={doMerge}>دمج</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={collectOpen} onOpenChange={setCollectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تحصيل من عميل — {collectCustomer?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            {collectCustomer && (() => {
              const s = accountSummaries[collectCustomer.id] || getCustomerAccountSummary(collectCustomer, liveBalances[collectCustomer.id] ?? 0);
              return (
                <div className="rounded-lg border bg-muted/30 p-3 grid grid-cols-3 gap-2 text-center text-sm">
                  <div><div className="text-xs text-muted-foreground">عليه</div><div className="font-bold text-destructive">{s.owedByCustomer.toLocaleString("ar-EG")}</div></div>
                  <div><div className="text-xs text-muted-foreground">له</div><div className="font-bold text-success">{s.owedToCustomer.toLocaleString("ar-EG")}</div></div>
                  <div><div className="text-xs text-muted-foreground">المحفظة</div><div className="font-bold">{s.wallet.toLocaleString("ar-EG")}</div></div>
                </div>
              );
            })()}
            <div>
              <Label>المبلغ المحصّل (ج.م)</Label>
              <Input type="number" min={0} value={collectForm.amount} onChange={(e) => setCollectForm({ ...collectForm, amount: e.target.value })} />
            </div>
            <div>
              <Label>إيداع في</Label>
              <Select value={collectForm.payTo} onValueChange={(v) => setCollectForm({ ...collectForm, payTo: v as "cash" | "bank" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">الصندوق</SelectItem>
                  <SelectItem value="bank">البنك</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>بيان (اختياري)</Label>
              <Input value={collectForm.note} onChange={(e) => setCollectForm({ ...collectForm, note: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={startCollect}>تسجيل التحصيل</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={collectCustomer?.name}
        partyKind="customer"
        onChoose={runCollect}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            // فواتير وقيود وشيكات تظل تشير للعميل بعد حذفه فتصبح أرصدتها معلّقة
            const blockers = customerDeleteBlockers(deleteItem.id, deleteItem.name);
            setCustomers(customers.filter((item) => item.id !== deleteItem.id));
            void removeBusinessRecord("erp_customers_v1", deleteItem.id).catch((err) =>
              toast.error(err instanceof Error ? err.message : String(err)),
            );
            if (blockers.length > 0) {
              toast.success(`تم حذف «${deleteItem.name}». فواتيره السابقة تبقى في السجل.`);
            } else {
              toast.success("تم الحذف بنجاح");
            }
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
