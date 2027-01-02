import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Edit, Trash2, GitMerge, BookOpen, MapPin, ExternalLink, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supplierDeleteBlockers } from "@/lib/referenceGuards";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  type Supplier,
  loadSuppliers,
  saveSuppliers,
  nextSupplierId,
  getSupplierOpeningEgp,
  convertSupplierOpening,
  isSupplierCodePrefixTaken,
  normalizeSupplierCodePrefix,
  peekSupplierProductCode,
  emptySupplierCustomSlots,
} from "@/lib/suppliersStorage";
import { partyLiveBalance } from "@/lib/partyLedger";
import { getJournalEntries, JOURNAL_UPDATED_EVENT } from "@/lib/journalEntries";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currencySelectOptions, fromEGP, getExchangeRate } from "@/lib/currencyRatesStorage";
import { supplierBalanceView } from "@/lib/partyBalanceDisplay";
import { openGoogleMaps, toGoogleMapsUrl } from "@/lib/mapsLocation";
import { MapLocationPicker } from "@/components/MapLocationPicker";
import { loadBrands, loadUnits, saveUnits, metaId, unitLabelsForIds } from "@/lib/productMetaStorage";
import { Checkbox } from "@/components/ui/checkbox";
import { activeSupplierGroupNames } from "@/lib/supplierGroupsStorage";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";
import { applyStandaloneSupplierPayment, outstandingTotalForParty } from "@/lib/partyPayments";

type CustomFieldRow = { id: string; label: string; value: string };

function fid() {
  return `sf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

function padCustomFields(rows: CustomFieldRow[] | undefined): CustomFieldRow[] {
  const base = (rows ?? []).map((c) => ({ ...c, id: c.id || fid() }));
  while (base.length < 10) base.push({ id: fid(), label: "", value: "" });
  return base.slice(0, 10);
}

const emptyForm = {
  name: "", country: "مصر", phone: "", currency: "USD",
  codePrefix: "",
  title: "", middleName: "", contactPerson: "", activityName: "", phone2: "", email: "",
  commercialReg: "", taxNumber: "", openingBalance: "0", dealMethod: "credit",
  payPeriod: "monthly", alertPeriod: "daily", creditLimit: "",
  address1: "", addressLine: "", city: "", nation: "", location1: "", location2: "",
  postalCode: "", shippingAddress: "", shippingAddress2: "",
  mapsUrl: "",
  bankAccount1: "", bankName1: "", bankBranch1: "",
  bankAccount2: "", bankName2: "", bankBranch2: "",
  brandIds: [] as string[],
  unitIds: [] as string[],
  supplierGroup: "",
};

function parseNum(s: string | undefined): number {
  return Number(String(s ?? "0").replace(/,/g, "")) || 0;
}

export default function SuppliersPage() {
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => loadSuppliers());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Supplier | null>(null);
  const [reviewItem, setReviewItem] = useState<Supplier | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<Supplier | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [paySupplier, setPaySupplier] = useState<Supplier | null>(null);
  const [payForm, setPayForm] = useState({ amount: "", payFrom: "cash" as "cash" | "bank" });
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergePrimary, setMergePrimary] = useState("");
  const [mergeSecondary, setMergeSecondary] = useState("");
  const [ledgerTick, setLedgerTick] = useState(0);
  const brands = useMemo(() => loadBrands(), []);
  const [units, setUnits] = useState(() => loadUnits());
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitPieces, setNewUnitPieces] = useState("1");

  useEffect(() => {
    saveSuppliers(suppliers);
  }, [suppliers]);

  useEffect(() => {
    const bump = () => setLedgerTick((n) => n + 1);
    const reloadUnits = () => setUnits(loadUnits());
    window.addEventListener(JOURNAL_UPDATED_EVENT, bump);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, bump);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, reloadUnits);
    window.addEventListener("erp-units-changed", reloadUnits);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, bump);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, bump);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, reloadUnits);
      window.removeEventListener("erp-units-changed", reloadUnits);
    };
  }, []);

  const liveBalances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of suppliers) {
      map[s.id] = partyLiveBalance("supplier", s.id, getSupplierOpeningEgp(s));
    }
    return map;
  }, [suppliers, ledgerTick]);

  /** الرصيد للعرض: رقم موجب + كلمة الاتجاه — مفيش سالب في أي شاشة */
  const balanceViewFor = (s: Supplier) =>
    supplierBalanceView(fromEGP(liveBalances[s.id] ?? 0, s.currency || "EGP"), "");

  const formatLiveBalance = (s: Supplier) => {
    const view = balanceViewFor(s);
    const shown = view.amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return view.label === "—" ? shown : `${shown} ${view.label}`;
  };

  const displayRows = useMemo(
    () =>
      suppliers.map((s) => ({
        ...s,
        balance: formatLiveBalance(s),
        balanceTone: balanceViewFor(s).className,
      })),
    [suppliers, liveBalances]
  );

  const currencyOptions = useMemo(() => currencySelectOptions(true), [open]);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const resetNewUnit = () => {
    setNewUnitName("");
    setNewUnitPieces("1");
  };

  const createAndLinkUnit = () => {
    const name = newUnitName.trim();
    if (!name) {
      toast.error("أدخل اسم الوحدة");
      return;
    }
    const pieces = Math.max(1, Number(newUnitPieces.replace(/[^\d]/g, "")) || 1);
    const existing = units.find((u) => u.name === name);
    if (existing) {
      setForm((f) =>
        (f.unitIds || []).includes(existing.id)
          ? f
          : { ...f, unitIds: [...(f.unitIds || []), existing.id] },
      );
      resetNewUnit();
      toast.success(`تم ربط وحدة «${name}» بالمورد`);
      return;
    }
    const unit = {
      id: metaId("U"),
      name,
      shortName: name,
      piecesPerUnit: pieces,
    };
    saveUnits([...units, unit]);
    const fresh = loadUnits();
    const saved = fresh.find((u) => u.id === unit.id) || fresh.find((u) => u.name === name);
    setUnits(fresh);
    if (saved) {
      setForm((f) => ({ ...f, unitIds: [...new Set([...(f.unitIds || []), saved.id])] }));
    }
    resetNewUnit();
    toast.success(`تمت إضافة «${name}» وربطها بالمورد`);
  };

  const openEdit = (row: Supplier) => {
    resetNewUnit();
    setEditItem(row);
    setForm({
      ...emptyForm,
      name: row.name,
      codePrefix: row.codePrefix ?? "",
      brandIds: row.brandIds ?? [],
      unitIds: row.unitIds ?? [],
      country: row.country,
      phone: row.phone,
      currency: row.currency,
      title: row.title ?? "",
      middleName: row.middleName ?? "",
      contactPerson: row.contactPerson ?? "",
      activityName: row.activityName ?? "",
      phone2: row.phone2 ?? "",
      email: row.email ?? "",
      commercialReg: row.commercialReg ?? "",
      taxNumber: row.taxNumber ?? "",
      supplierGroup: row.supplierGroup ?? "",
      openingBalance: row.openingBalance ?? row.balance ?? "",
      dealMethod: row.dealMethod ?? "credit",
      payPeriod: row.payPeriod ?? "monthly",
      alertPeriod: row.alertPeriod ?? "daily",
      creditLimit: row.creditLimit ?? "",
      address1: row.address1 ?? "",
      addressLine: row.addressLine ?? "",
      city: row.city ?? "",
      nation: row.nation ?? "",
      location1: row.location1 ?? "",
      location2: row.location2 ?? "",
      postalCode: row.postalCode ?? "",
      shippingAddress: row.shippingAddress ?? "",
      shippingAddress2: row.shippingAddress2 ?? "",
      mapsUrl: row.mapsUrl ?? "",
      bankAccount1: row.bankAccount1 ?? "",
      bankName1: row.bankName1 ?? "",
      bankBranch1: row.bankBranch1 ?? "",
      bankAccount2: row.bankAccount2 ?? "",
      bankName2: row.bankName2 ?? "",
      bankBranch2: row.bankBranch2 ?? "",
    });
    setCustomFields(padCustomFields(row.customFields));
    setOpen(true);
  };

  const columns = [
    { key: "id", label: "كود النظام" },
    {
      key: "codePrefix",
      label: "كود المورد",
      render: (v: string) => v || "—",
    },
    { key: "name", label: "اسم المورد" },
    {
      key: "unitIds",
      label: "وحدات المورد",
      render: (_: unknown, row: Supplier) => unitLabelsForIds(row.unitIds, units).join(" · ") || "—",
    },
    { key: "country", label: "البلد" },
    { key: "phone", label: "الهاتف" },
    { key: "currency", label: "العملة" },
    {
      key: "balance",
      label: "الرصيد",
      render: (v: string, row: Supplier & { balanceTone?: string }) => (
        <span className={row.balanceTone}>{v}</span>
      ),
    },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions", label: "إجراءات", render: (_: unknown, row: Supplier) => (
        <div className="flex gap-1">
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
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" title="كشف حساب" onClick={(e) => { e.stopPropagation(); navigate(`/purchases/suppliers/${row.id}/ledger`); }}><BookOpen className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-warning" title="سداد للمورد" onClick={(e) => { e.stopPropagation(); setPaySupplier(row); setPayForm({ amount: "", payFrom: "cash" }); setPayOpen(true); }}><Wallet className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}><Eye className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-info" onClick={(e) => { e.stopPropagation(); openEdit(row); }}><Edit className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={(e) => { e.stopPropagation(); setDeleteItem(row); setDeleteOpen(true); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
      )
    },
  ];

  const runPay = (choice: OverpaymentChoice) => {
    if (!paySupplier) return;
    const amount = Number(payForm.amount);
    try {
      const result = applyStandaloneSupplierPayment({
        supplier: { id: paySupplier.id, name: paySupplier.name },
        amount,
        payFrom: payForm.payFrom,
        overpayment: choice,
      });
      setSuppliers(loadSuppliers());
      setLedgerTick((n) => n + 1);
      setOverpayAsk(null);
      setPayOpen(false);
      setPaySupplier(null);
      toast.success(
        result.walletCredit > 0
          ? `تم السداد — ${result.appliedToInvoices.toLocaleString("ar-EG")} على الفواتير و ${result.walletCredit.toLocaleString("ar-EG")} رصيد مقدّم`
          : "تم السداد"
      );
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const startPay = () => {
    if (!paySupplier) return;
    const amount = Number(payForm.amount);
    if (!amount || amount <= 0) { toast.error("أدخل مبلغاً صحيحاً"); return; }
    const due = outstandingTotalForParty("purchase", paySupplier.id, paySupplier.name);
    if (needsOverpaymentDecision(amount, due)) {
      setOverpayAsk({ paid: amount, due });
      return;
    }
    runPay("wallet");
  };

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم المورد"); return; }
    if (!form.codePrefix.trim()) { toast.error("أدخل كود المورد الخاص (مثال: et123)"); return; }
    const codePrefix = normalizeSupplierCodePrefix(form.codePrefix);
    if (isSupplierCodePrefixTaken(codePrefix, editItem?.id)) {
      toast.error("كود المورد مستخدم لمورد آخر — اختار كود مختلف");
      return;
    }
    const openingNum = Math.max(0, parseNum(form.openingBalance));
    const openingBalance = String(openingNum);
    const cleanCustom = customFields.filter((c) => c.label.trim() || c.value.trim());
    const payload = {
      ...form,
      codePrefix,
      brandIds: form.brandIds || [],
      unitIds: form.unitIds || [],
      openingBalance,
      balance: "0",
      customFields: cleanCustom,
    };
    if (editItem) {
      setSuppliers(
        suppliers.map((s) =>
          s.id === editItem.id
            ? {
                ...s,
                ...payload,
                nextProductSeq: s.nextProductSeq ?? 1,
              }
            : s
        )
      );
      toast.success("تم تعديل بيانات المورد");
    } else {
      const reservedIds = getJournalEntries()
        .filter((e) => e.partyType === "supplier" && e.partyId)
        .map((e) => e.partyId as string);
      setSuppliers([
        {
          id: nextSupplierId(suppliers, reservedIds),
          ...payload,
          openingBalance: openingBalance,
          balance: "0",
          status: "active",
          nextProductSeq: 1,
        },
        ...suppliers,
      ]);
      toast.success(`تم إضافة المورد — كود المنتجات سيبدأ بـ ${codePrefix}0001`);
    }
    setOpen(false);
    setEditItem(null);
    setForm({ ...emptyForm });
    setCustomFields([]);
    resetNewUnit();
  };

  const openAdd = () => {
    setEditItem(null);
    setForm({ ...emptyForm });
    setCustomFields(emptySupplierCustomSlots(10).map((c) => ({ ...c, id: fid() })));
    resetNewUnit();
    setOpen(true);
  };

  const doMerge = () => {
    if (!mergePrimary || !mergeSecondary || mergePrimary === mergeSecondary) {
      toast.error("اختر موردين مختلفين للدمج");
      return;
    }
    const primary = suppliers.find((s) => s.id === mergePrimary);
    const secondary = suppliers.find((s) => s.id === mergeSecondary);
    if (!primary || !secondary) return;
    const mergedBalance = (parseNum(primary.balance) + parseNum(secondary.balance)).toLocaleString("ar-EG");
    const merged: Supplier = {
      ...primary,
      balance: mergedBalance,
    };
    setSuppliers(suppliers.filter((s) => s.id !== secondary.id).map((s) => (s.id === primary.id ? merged : s)));
    toast.success(`تم دمج «${secondary.name}» داخل «${primary.name}»`);
    setMergeOpen(false); setMergePrimary(""); setMergeSecondary("");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الموردين" subtitle="إدارة الموردين الخارجيين والمحليين" actionLabel="مورد جديد" onAction={openAdd} onPrint={() => printTable({ title: "الموردين", columns, data: suppliers })} />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setMergeOpen(true)}>
          <GitMerge className="h-4 w-4 ml-1" />
          دمج موردين
        </Button>
      </div>
      <DataTable columns={columns} data={displayRows} onRowClick={(row) => setReviewItem(row as Supplier)} />

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>تفاصيل المورد - {reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "كود النظام", value: reviewItem.id },
                { label: "كود المورد الخاص", value: reviewItem.codePrefix },
                {
                  label: "كود المنتج التالي",
                  value: reviewItem.codePrefix
                    ? (() => {
                        try {
                          return peekSupplierProductCode(reviewItem.id);
                        } catch {
                          return `${reviewItem.codePrefix}${String(reviewItem.nextProductSeq ?? 1).padStart(4, "0")}`;
                        }
                      })()
                    : undefined,
                },
                { label: "اسم المورد", value: reviewItem.name },
                { label: "وحدات المورد", value: unitLabelsForIds(reviewItem.unitIds, units).join(" · ") },
                { label: "اسم النشاط", value: reviewItem.activityName },
                { label: "البلد", value: reviewItem.country },
                { label: "الهاتف", value: reviewItem.phone },
                { label: "هاتف بديل", value: reviewItem.phone2 },
                { label: "البريد الإلكتروني", value: reviewItem.email },
                { label: "العملة", value: reviewItem.currency },
                { label: "السجل التجاري", value: reviewItem.commercialReg },
                { label: "طريقة التعامل", value: reviewItem.dealMethod === "credit" ? "آجل" : "كاش" },
                { label: "فترة الدفع", value: reviewItem.payPeriod === "daily" ? "يومي" : "شهري" },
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
                { label: "رقم حساب المورد 1", value: reviewItem.bankAccount1 },
                { label: "اسم البنك 1", value: reviewItem.bankName1 },
                { label: "اسم الفرع 1", value: reviewItem.bankBranch1 },
                { label: "رقم حساب المورد 2", value: reviewItem.bankAccount2 },
                { label: "اسم البنك 2", value: reviewItem.bankName2 },
                { label: "اسم الفرع 2", value: reviewItem.bankBranch2 },
                { label: "الرصيد", value: `${formatLiveBalance(reviewItem)} ${reviewItem.currency}` },
              ].filter((r) => r.value).map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              {!!reviewItem.customFields?.length && reviewItem.customFields.map((c) => (
                <div key={c.id} className="flex justify-between items-center py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">{c.label}</span>
                  <span className="text-sm font-medium">{c.value}</span>
                </div>
              ))}
              {reviewItem.mapsUrl ? (
                <div className="flex justify-between items-center gap-2 py-2 border-b border-border/50">
                  <span className="text-sm text-muted-foreground">لوكيشن المورد</span>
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
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setEditItem(null); resetNewUnit(); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل بيانات المورد" : "إضافة مورد جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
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
              <div className="sm:col-span-2">
                <Label>كود المورد الخاص *</Label>
                <Input
                  dir="ltr"
                  value={form.codePrefix}
                  onChange={(e) => set("codePrefix", e.target.value)}
                  placeholder="مثال: et123"
                />
                <p className="text-xs text-muted-foreground mt-1">يُستخدم مع كود المنتج اليدوي (من أكواد الموردين)</p>
              </div>
              <div className="sm:col-span-2">
                <Label>العلامات التجارية للمورد (تعدد)</Label>
                <div className="rounded-md border p-2 max-h-36 overflow-y-auto space-y-1 mt-1">
                  {brands.length === 0 ? (
                    <p className="text-xs text-muted-foreground">لا توجد علامات — أضفها من إدارة العلامات</p>
                  ) : (
                    brands.map((b) => {
                      const checked = (form.brandIds || []).includes(b.id);
                      return (
                        <label key={b.id} className="flex items-center gap-2 text-sm cursor-pointer">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const setIds = new Set(form.brandIds || []);
                              if (v) setIds.add(b.id);
                              else setIds.delete(b.id);
                              setForm((f) => ({ ...f, brandIds: Array.from(setIds) }));
                            }}
                          />
                          {b.name}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <Label>وحدات المورد (تعدد)</Label>
                <p className="text-[11px] text-muted-foreground mt-1">
                  أنشئ وحدة الآن أو علّم وحدة موجودة لربطها بالمورد. تظهر في إضافة المنتج للعرض فقط.
                </p>
                <div className="rounded-md border p-2 max-h-36 overflow-y-auto space-y-1 mt-1">
                  {units.length === 0 ? (
                    <p className="text-xs text-muted-foreground">لا توجد وحدات بعد — أضف واحدة من الحقل بالأسفل</p>
                  ) : (
                    units.map((u) => {
                      const checked = (form.unitIds || []).includes(u.id);
                      return (
                        <label key={u.id} className="flex items-center gap-2 text-sm cursor-pointer">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(v) => {
                              const setIds = new Set(form.unitIds || []);
                              if (v) setIds.add(u.id);
                              else setIds.delete(u.id);
                              setForm((f) => ({ ...f, unitIds: Array.from(setIds) }));
                            }}
                          />
                          {u.name}
                          <span className="text-[10px] text-muted-foreground">(= {u.piecesPerUnit} قطعة)</span>
                        </label>
                      );
                    })
                  )}
                </div>
                <div className="mt-2 rounded-md border border-dashed p-2 space-y-2">
                  <p className="text-[11px] text-muted-foreground">وحدة جديدة — تُحفظ ثم تُربط بالمورد مباشرة</p>
                  <div className="grid gap-2 sm:grid-cols-[1fr_7rem_auto]">
                    <Input
                      value={newUnitName}
                      onChange={(e) => setNewUnitName(e.target.value)}
                      placeholder="اسم الوحدة"
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), createAndLinkUnit())}
                    />
                    <Input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      autoComplete="off"
                      value={newUnitPieces}
                      onChange={(e) => setNewUnitPieces(e.target.value.replace(/[^\d]/g, "") || "")}
                      placeholder="قطع"
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), createAndLinkUnit())}
                    />
                    <Button type="button" variant="secondary" onClick={createAndLinkUnit}>
                      <Plus className="h-4 w-4 ml-1" />
                      إضافة وربط
                    </Button>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2"><Label>اسم المورد</Label><Input value={form.name} onChange={e => set("name", e.target.value)} /></div>
              <div><Label>اسم النشاط</Label><Input value={form.activityName} onChange={e => set("activityName", e.target.value)} /></div>
              <div><Label>الاسم الثاني</Label><Input value={form.middleName} onChange={e => set("middleName", e.target.value)} /></div>
              <div><Label>الهاتف</Label><Input value={form.phone} onChange={e => set("phone", e.target.value)} /></div>
              <div><Label>هاتف بديل</Label><Input value={form.phone2} onChange={e => set("phone2", e.target.value)} /></div>
              <div><Label>البريد الإلكتروني</Label><Input type="email" dir="ltr" value={form.email} onChange={e => set("email", e.target.value)} /></div>
              <div><Label>رقم السجل التجاري</Label><Input dir="ltr" value={form.commercialReg} onChange={e => set("commercialReg", e.target.value)} /></div>
              <div><Label>البطاقة الضريبية</Label><Input dir="ltr" value={form.taxNumber} onChange={e => set("taxNumber", e.target.value)} /></div>
              <div>
                <Label>مجموعة الموردين</Label>
                <Select value={form.supplierGroup || "none"} onValueChange={(v) => set("supplierGroup", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="طريقة التوريد" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {activeSupplierGroupNames().map((n) => (
                      <SelectItem key={n} value={n}>{n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>العملة</Label>
                <Select
                  value={form.currency}
                  onValueChange={(v) => {
                    const converted = convertSupplierOpening(parseNum(form.openingBalance), form.currency || "EGP", v);
                    setForm((f) => ({ ...f, currency: v, openingBalance: converted ? String(Number(converted.toFixed(4))) : f.openingBalance }));
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {currencyOptions.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.currency !== "EGP" && (
                  <p className="text-xs text-muted-foreground mt-1">
                    سعر الصرف: {getExchangeRate(form.currency).toFixed(2)} ج.م — يُستخدم عند تسميع فواتير الشراء بالعملة دي
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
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
                <p className="mt-1 text-[11px] text-muted-foreground">المبلغ الموجب رصيد مستحق للمورد وليس دين عليه</p>
              </div>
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
                <div><Label>رقم حساب المورد 1</Label><Input dir="ltr" value={form.bankAccount1} onChange={e => set("bankAccount1", e.target.value)} /></div>
                <div><Label>اسم البنك</Label><Input value={form.bankName1} onChange={e => set("bankName1", e.target.value)} /></div>
                <div><Label>اسم الفرع</Label><Input value={form.bankBranch1} onChange={e => set("bankBranch1", e.target.value)} /></div>
                <div><Label>رقم حساب المورد 2</Label><Input dir="ltr" value={form.bankAccount2} onChange={e => set("bankAccount2", e.target.value)} /></div>
                <div><Label>اسم البنك</Label><Input value={form.bankName2} onChange={e => set("bankName2", e.target.value)} /></div>
                <div><Label>اسم الفرع</Label><Input value={form.bankBranch2} onChange={e => set("bankBranch2", e.target.value)} /></div>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <Label>حقول مخصصة فارغة (1–10)</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={customFields.length >= 10}
                  onClick={() => setCustomFields((cf) => [...cf, { id: fid(), label: "", value: "" }])}
                >
                  <Plus className="h-4 w-4 ml-1" />
                  إضافة خانة
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">أضف اسم الخانة هنا، والقيمة تُملأ أعلى الفورم بعد الإضافة.</p>
              {customFields.map((c, idx) => (
                <div key={c.id} className="grid gap-2 sm:grid-cols-[auto,1fr,auto] items-end">
                  <span className="text-xs text-muted-foreground pb-2">{idx + 1}</span>
                  <Input
                    placeholder={`اسم الخانة ${idx + 1}`}
                    value={c.label}
                    onChange={(e) =>
                      setCustomFields((cf) =>
                        cf.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x))
                      )
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-destructive h-9 w-9"
                    onClick={() => setCustomFields((cf) => cf.filter((x) => x.id !== c.id))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>دمج موردين</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-xs text-muted-foreground">سيتم الاحتفاظ بالمورد الأساسي وتجميع رصيد المورد المدموج ثم حذفه.</p>
            <div>
              <Label>المورد الأساسي (يبقى)</Label>
              <Select value={mergePrimary} onValueChange={setMergePrimary}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>{suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label>المورد المراد دمجه (يُحذف)</Label>
              <Select value={mergeSecondary} onValueChange={setMergeSecondary}>
                <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                <SelectContent>{suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={doMerge}>دمج</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>سداد لمورد — {paySupplier?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>المبلغ (ج.م)</Label>
              <Input type="number" min={0} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
            </div>
            <div>
              <Label>السداد من</Label>
              <Select value={payForm.payFrom} onValueChange={(v) => setPayForm({ ...payForm, payFrom: v as "cash" | "bank" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">الصندوق</SelectItem>
                  <SelectItem value="bank">البنك</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={startPay}>تسجيل السداد</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OverpaymentDialog
        open={Boolean(overpayAsk)}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid ?? 0}
        due={overpayAsk?.due ?? 0}
        partyName={paySupplier?.name}
        partyKind="supplier"
        onChoose={runPay}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            // فواتير الشراء والقيود والشحنات تظل تشير للمورد بعد حذفه
            const blockers = supplierDeleteBlockers(deleteItem.id, deleteItem.name);
            setSuppliers(suppliers.filter((item) => item.id !== deleteItem.id));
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
