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
import { BookOpen, Edit, Eye, Plus, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { MapLocationPicker } from "@/components/MapLocationPicker";
import {
  loadCustomerSuppliers,
  saveCustomerSuppliers,
  nextCustomerSupplierId,
  type CustomerSupplier,
} from "@/lib/customerSuppliersStorage";
import { activeSalesGroupNames } from "@/lib/salesGroupsStorage";
import { activeSupplierGroupNames } from "@/lib/supplierGroupsStorage";
import { loadBrands } from "@/lib/productMetaStorage";
import { Checkbox } from "@/components/ui/checkbox";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { needsOverpaymentDecision, type OverpaymentChoice } from "@/lib/overpaymentDecision";
import {
  applyStandaloneCustomerPayment,
  applyStandaloneSupplierPayment,
  outstandingTotalForParty,
} from "@/lib/partyPayments";

type CustomFieldRow = { id: string; label: string; value: string };

function fid() {
  return `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

const emptyForm = () => ({
  name: "",
  status: "active",
  phone: "",
  phone2: "",
  email: "",
  title: "",
  middleName: "",
  lastName: "",
  activityName: "",
  taxNumber: "",
  commercialReg: "",
  currency: "EGP",
  category: activeSalesGroupNames()[0] || "",
  supplierGroup: "",
  codePrefix: "",
  dealMethod: "credit",
  payPeriod: "monthly",
  alertPeriod: "daily",
  creditLimit: "",
  openingBalanceCustomer: "",
  openingBalanceSupplier: "",
  country: "مصر",
  nation: "",
  city: "",
  address1: "",
  addressLine: "",
  location1: "",
  location2: "",
  postalCode: "",
  shippingAddress: "",
  shippingAddress2: "",
  mapsUrl: "",
  bankAccount1: "",
  bankName1: "",
  bankBranch1: "",
  bankAccount2: "",
  bankName2: "",
  bankBranch2: "",
});

export default function CustomerSuppliersPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<CustomerSupplier[]>(() => loadCustomerSuppliers());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<CustomerSupplier | null>(null);
  const [reviewItem, setReviewItem] = useState<CustomerSupplier | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [customFields, setCustomFields] = useState<CustomFieldRow[]>([]);
  const [brandIds, setBrandIds] = useState<string[]>([]);
  const [deleteItem, setDeleteItem] = useState<CustomerSupplier | null>(null);
  const [moneyParty, setMoneyParty] = useState<CustomerSupplier | null>(null);
  const [moneyKind, setMoneyKind] = useState<"customer" | "supplier">("customer");
  const [moneyAmount, setMoneyAmount] = useState("");
  const [moneyChannel, setMoneyChannel] = useState<"cash" | "bank">("cash");
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);
  const brands = useMemo(() => loadBrands(), []);

  useEffect(() => {
    saveCustomerSuppliers(rows);
  }, [rows]);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const openAdd = () => {
    setEditItem(null);
    setForm(emptyForm());
    setCustomFields([]);
    setBrandIds([]);
    setOpen(true);
  };

  const openEdit = (row: CustomerSupplier) => {
    setEditItem(row);
    setForm({
      ...emptyForm(),
      name: row.name,
      status: row.status || "active",
      phone: row.phone || "",
      phone2: row.phone2 || "",
      email: row.email || "",
      title: row.title || "",
      middleName: row.middleName || "",
      lastName: row.lastName || "",
      activityName: row.activityName || "",
      taxNumber: row.taxNumber || "",
      commercialReg: row.commercialReg || "",
      currency: row.currency || "EGP",
      category: row.category || "",
      supplierGroup: row.supplierGroup || "",
      codePrefix: row.codePrefix || "",
      dealMethod: row.dealMethod || "credit",
      payPeriod: row.payPeriod || "monthly",
      alertPeriod: row.alertPeriod || "daily",
      creditLimit: row.creditLimit || "",
      openingBalanceCustomer: row.openingBalanceCustomer || "",
      openingBalanceSupplier: row.openingBalanceSupplier || "",
      country: row.country || "مصر",
      nation: row.nation || "",
      city: row.city || "",
      address1: row.address1 || "",
      addressLine: row.addressLine || "",
      location1: row.location1 || "",
      location2: row.location2 || "",
      postalCode: row.postalCode || "",
      shippingAddress: row.shippingAddress || "",
      shippingAddress2: row.shippingAddress2 || "",
      mapsUrl: row.mapsUrl || "",
      bankAccount1: row.bankAccount1 || "",
      bankName1: row.bankName1 || "",
      bankBranch1: row.bankBranch1 || "",
      bankAccount2: row.bankAccount2 || "",
      bankName2: row.bankName2 || "",
      bankBranch2: row.bankBranch2 || "",
    });
    setCustomFields((row.customFields || []).map((c) => ({ ...c, id: c.id || fid() })));
    setBrandIds(row.brandIds || []);
    setOpen(true);
  };

  const handleSave = () => {
    if (!form.name.trim()) {
      toast.error("أدخل اسم عميل المورد");
      return;
    }
    const payload: CustomerSupplier = {
      ...(editItem || { id: nextCustomerSupplierId(rows) }),
      ...form,
      name: form.name.trim(),
      brandIds,
      customFields: customFields.filter((c) => c.label.trim()),
    };
    if (editItem) {
      setRows(rows.map((r) => (r.id === editItem.id ? payload : r)));
      toast.success("تم تعديل عميل مورد");
    } else {
      setRows([payload, ...rows]);
      toast.success("تمت إضافة عميل مورد");
    }
    setOpen(false);
  };

  const refreshPartyRows = () => setRows(loadCustomerSuppliers());

  const openMoney = (row: CustomerSupplier, kind: "customer" | "supplier") => {
    setMoneyParty(row);
    setMoneyKind(kind);
    setMoneyAmount("");
    setMoneyChannel("cash");
    setOverpayAsk(null);
  };

  const finishMoney = (choice: OverpaymentChoice) => {
    if (!moneyParty) return;
    const paid = Number(moneyAmount);
    try {
      if (moneyKind === "customer") {
        const result = applyStandaloneCustomerPayment({
          customer: { id: moneyParty.id, name: moneyParty.name },
          amount: paid,
          payTo: moneyChannel,
          overpayment: choice,
        });
        toast.success(
          result.walletCredit > 0
            ? `تم التحصيل — ${result.walletCredit.toLocaleString("ar-EG")} ج.م رصيد للعميل (له)`
            : "تم التحصيل"
        );
      } else {
        const result = applyStandaloneSupplierPayment({
          supplier: { id: moneyParty.id, name: moneyParty.name },
          amount: paid,
          payFrom: moneyChannel,
          overpayment: choice,
        });
        toast.success(
          result.walletCredit > 0
            ? `تم السداد — ${result.walletCredit.toLocaleString("ar-EG")} ج.م رصيد مقدّم عند المورد`
            : "تم السداد"
        );
      }
      refreshPartyRows();
      setOverpayAsk(null);
      setMoneyParty(null);
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const submitMoney = () => {
    if (!moneyParty) return;
    const paid = Number(moneyAmount);
    if (!Number.isFinite(paid) || paid <= 0) {
      toast.error("أدخل مبلغاً صحيحاً");
      return;
    }
    const due =
      moneyKind === "customer"
        ? outstandingTotalForParty("sales", moneyParty.id, moneyParty.name)
        : outstandingTotalForParty("purchase", moneyParty.id, moneyParty.name);
    if (needsOverpaymentDecision(paid, due)) {
      setOverpayAsk({ paid, due });
      return;
    }
    finishMoney("wallet");
  };

  const columns = [
    { key: "id", label: "الكود" },
    { key: "name", label: "الاسم" },
    { key: "phone", label: "الهاتف" },
    { key: "codePrefix", label: "كود المورد", render: (v: string) => v || "—" },
    { key: "category", label: "المجموعة البيعية", render: (v: string) => v || "—" },
    { key: "supplierGroup", label: "مجموعة المورد", render: (v: string) => v || "—" },
    { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: CustomerSupplier) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title="كشف حساب موحّد"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/parties/customer-suppliers/${row.id}/ledger`);
            }}
          >
            <BookOpen className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            title="تحصيل من العميل"
            onClick={(e) => {
              e.stopPropagation();
              openMoney(row, "customer");
            }}
          >
            <Wallet className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            title="سداد للمورد"
            onClick={(e) => {
              e.stopPropagation();
              openMoney(row, "supplier");
            }}
          >
            <Wallet className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setReviewItem(row); }}>
            <Eye className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); openEdit(row); }}>
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteItem(row);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="عميل مورد"
        subtitle="كيان مستقل يظهر في فواتير البيع والشراء وله كشف حساب موحّد"
        actionLabel="عميل مورد جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: "عميل مورد", columns, data: rows })}
      />
      <DataTable columns={columns} data={rows} onRowClick={(r) => setReviewItem(r)} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل عميل مورد" : "عميل مورد جديد"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3 py-2">
            <div><Label>الاسم</Label><Input value={form.name} onChange={(e) => set("name", e.target.value)} /></div>
            <div><Label>الاسم الثاني</Label><Input value={form.middleName} onChange={(e) => set("middleName", e.target.value)} /></div>
            <div><Label>اسم العائلة</Label><Input value={form.lastName} onChange={(e) => set("lastName", e.target.value)} /></div>
            <div><Label>الهاتف</Label><Input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            <div><Label>هاتف بديل</Label><Input value={form.phone2} onChange={(e) => set("phone2", e.target.value)} /></div>
            <div><Label>البريد</Label><Input dir="ltr" value={form.email} onChange={(e) => set("email", e.target.value)} /></div>
            <div><Label>البطاقة الضريبية</Label><Input dir="ltr" value={form.taxNumber} onChange={(e) => set("taxNumber", e.target.value)} /></div>
            <div><Label>السجل التجاري</Label><Input dir="ltr" value={form.commercialReg} onChange={(e) => set("commercialReg", e.target.value)} /></div>
            <div><Label>كود المورد الخاص</Label><Input dir="ltr" value={form.codePrefix} onChange={(e) => set("codePrefix", e.target.value)} /></div>
            <div>
              <Label>المجموعة البيعية</Label>
              <Select value={form.category || "none"} onValueChange={(v) => set("category", v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {activeSalesGroupNames().map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>مجموعة المورد</Label>
              <Select value={form.supplierGroup || "none"} onValueChange={(v) => set("supplierGroup", v === "none" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">—</SelectItem>
                  {activeSupplierGroupNames().map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>حد ائتماني</Label><Input value={form.creditLimit} onChange={(e) => set("creditLimit", e.target.value)} /></div>
            <div>
              <Label>رصيد افتتاحي كعميل (له)</Label>
              <Input type="number" min={0} value={form.openingBalanceCustomer} onChange={(e) => set("openingBalanceCustomer", e.target.value)} />
            </div>
            <div><Label>رصيد افتتاحي كمورد (له)</Label><Input type="number" min={0} value={form.openingBalanceSupplier} onChange={(e) => set("openingBalanceSupplier", e.target.value)} /></div>
            <div className="sm:col-span-3"><Label>العنوان</Label><Input value={form.address1} onChange={(e) => set("address1", e.target.value)} /></div>
            <div className="sm:col-span-3">
              <MapLocationPicker value={form.mapsUrl} onChange={(url) => set("mapsUrl", url)} />
            </div>
            {customFields.filter((c) => c.label.trim()).map((c) => (
              <div key={c.id}>
                <Label>{c.label}</Label>
                <Input value={c.value} onChange={(e) => setCustomFields((cf) => cf.map((x) => x.id === c.id ? { ...x, value: e.target.value } : x))} />
              </div>
            ))}
            <div className="sm:col-span-3 space-y-2 rounded-lg border p-3">
              <Label>العلامات التجارية</Label>
              <div className="grid sm:grid-cols-3 gap-1">
                {brands.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={brandIds.includes(b.id)}
                      onCheckedChange={(v) => {
                        setBrandIds((ids) => v ? [...ids, b.id] : ids.filter((x) => x !== b.id));
                      }}
                    />
                    {b.name}
                  </label>
                ))}
              </div>
            </div>
            <div className="sm:col-span-3 space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <Label>حقول مخصصة</Label>
                <Button type="button" variant="outline" size="sm" onClick={() => setCustomFields((cf) => [...cf, { id: fid(), label: "", value: "" }])}>
                  <Plus className="h-3 w-3 ml-1" /> إضافة خانة
                </Button>
              </div>
              {customFields.map((c, idx) => (
                <div key={c.id} className="flex gap-2">
                  <Input placeholder={`اسم الخانة ${idx + 1}`} value={c.label} onChange={(e) => setCustomFields((cf) => cf.map((x) => x.id === c.id ? { ...x, label: e.target.value } : x))} />
                  <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => setCustomFields((cf) => cf.filter((x) => x.id !== c.id))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>{editItem ? "حفظ" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{reviewItem?.name}</DialogTitle></DialogHeader>
          {reviewItem && (
            <div className="space-y-1 text-sm">
              <p>الهاتف: {reviewItem.phone || "—"}</p>
              <p>كود المورد: {reviewItem.codePrefix || "—"}</p>
              <p>الضريبة: {reviewItem.taxNumber || "—"}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteItem}
        onOpenChange={() => setDeleteItem(null)}
        title="حذف عميل مورد"
        description="هل تريد حذف هذا الكيان؟"
        onConfirm={() => {
          if (deleteItem) {
            setRows(rows.filter((r) => r.id !== deleteItem.id));
            toast.success("تم الحذف");
            setDeleteItem(null);
          }
        }}
      />

      <Dialog open={!!moneyParty} onOpenChange={(v) => { if (!v) { setMoneyParty(null); setOverpayAsk(null); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {moneyKind === "customer" ? "تحصيل من عميل مورد" : "سداد لمورد في كيان مشترك"}
            </DialogTitle>
          </DialogHeader>
          {moneyParty && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-muted-foreground">{moneyParty.name}</p>
              <div>
                <Label>المبلغ (ج.م)</Label>
                <Input
                  type="number"
                  min={0}
                  value={moneyAmount}
                  onChange={(e) => setMoneyAmount(e.target.value)}
                />
              </div>
              <div>
                <Label>{moneyKind === "customer" ? "التحصيل في" : "السداد من"}</Label>
                <Select value={moneyChannel} onValueChange={(v) => setMoneyChannel(v as "cash" | "bank")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">الصندوق</SelectItem>
                    <SelectItem value="bank">البنك</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMoneyParty(null)}>إلغاء</Button>
            <Button type="button" onClick={submitMoney}>تأكيد</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <OverpaymentDialog
        open={!!overpayAsk}
        onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
        paid={overpayAsk?.paid || 0}
        due={overpayAsk?.due || 0}
        partyName={moneyParty?.name}
        partyKind={moneyKind}
        onChoose={finishMoney}
      />
    </div>
  );
}
