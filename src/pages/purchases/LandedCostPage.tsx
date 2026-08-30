import { useMemo, useState } from "react";
import { loadPurchaseInvoices, allocateUnitLandedCost } from "@/lib/commercialStorage";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calculator, Package, DollarSign, TrendingUp, Eye , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { currencySelectOptions, getExchangeRate } from "@/lib/currencyRatesStorage";

const initialCalcs = [
  {
    id: "LC-CALC-001", lcRef: "LC-2026-001", product: "اسكوتر كهربائي Yadea T9", qty: 200,
    fobPrice: 250, fobTotal: 50000, currency: "USD", exchangeRate: 50.5,
    freight: 3500, insurance: 500, customs: 8100, vat: 0, portFees: 2000, otherFees: 800,
    totalLandedUSD: 64900, totalLandedEGP: 3277450, unitCostEGP: 16387,
    method: "weight", status: "calculated"
  },
  {
    id: "LC-CALC-002", lcRef: "LC-2026-003", product: "تروسيكل Jinpeng", qty: 100,
    fobPrice: 800, fobTotal: 80000, currency: "USD", exchangeRate: 50.8,
    freight: 5000, insurance: 800, customs: 12870, vat: 0, portFees: 3000, otherFees: 1200,
    totalLandedUSD: 102870, totalLandedEGP: 5225796, unitCostEGP: 52258,
    method: "value", status: "calculated"
  },
];

export default function LandedCostPage() {
  const purchaseAlloc = useMemo(() => {
    const inv = loadPurchaseInvoices()[0];
    if (!inv?.lines?.length) return null;
    const line = inv.lines[0];
    const lineValue = line.qty * line.unitPrice;
    const unitCost = allocateUnitLandedCost(lineValue, inv.subtotal, inv.total);
    return { inv, line, unitCost };
  }, []);

  const [calcs, setCalcs] = usePersistentRows("erp_landed_cost_calcs_v1", initialCalcs);
  const [viewItem, setViewItem] = useState<any>(null);
  const [calcDialog, setCalcDialog] = useState(false);
  const [form, setForm] = useState({
    product: "", qty: "", fobPrice: "", currency: "USD", exchangeRate: "50.5",
    freight: "", insurance: "", customs: "", vat: "", portFees: "", otherFees: "",
    method: "value", lcRef: ""
  });

  const columns = [
    { key: "id", label: "رقم الحساب" },
    { key: "product", label: "المنتج" },
    { key: "qty", label: "الكمية" },
    { key: "fobTotal", label: "FOB الإجمالي", render: (v: number, r: any) => `$${v.toLocaleString()}` },
    { key: "totalLandedEGP", label: "التكلفة الكلية", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "unitCostEGP", label: "تكلفة الوحدة", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "method", label: "طريقة التوزيع", render: (v: string) => <Badge variant="outline">{v === "weight" ? "بالوزن" : "بالقيمة"}</Badge> },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const calculate = () => {
    const qty = Number(form.qty) || 0;
    const fobPrice = Number(form.fobPrice) || 0;
    const fobTotal = qty * fobPrice;
    const exchangeRate = Number(form.exchangeRate) || 50;
    const freight = Number(form.freight) || 0;
    const insurance = Number(form.insurance) || 0;
    const customs = Number(form.customs) || 0;
    const vat = 0;
    const portFees = Number(form.portFees) || 0;
    const otherFees = Number(form.otherFees) || 0;
    const totalLandedUSD = fobTotal + freight + insurance + customs + vat + portFees + otherFees;
    const totalLandedEGP = Math.round(totalLandedUSD * exchangeRate);
    const unitCostEGP = qty > 0 ? Math.round(totalLandedEGP / qty) : 0;

    setCalcs([{
      id: `LC-CALC-${String(calcs.length + 1).padStart(3, "0")}`,
      lcRef: form.lcRef, product: form.product, qty, fobPrice, fobTotal,
      currency: form.currency, exchangeRate, freight, insurance, customs, vat,
      portFees, otherFees, totalLandedUSD, totalLandedEGP, unitCostEGP,
      method: form.method, status: "calculated"
    }, ...calcs]);
    setCalcDialog(false);
    toast.success(`تكلفة الوحدة: ${unitCostEGP.toLocaleString()} ج.م`);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="التكلفة الاستيرادية" subtitle="حساب Landed Cost - توزيع المصاريف على تكلفة القطعة حسب أسعار العملات المسجّلة" actionLabel="حساب جديد" onAction={() => { const cur = "USD"; setForm({ product: "", qty: "", fobPrice: "", currency: cur, exchangeRate: String(getExchangeRate(cur)), freight: "", insurance: "", customs: "", vat: "", portFees: "", otherFees: "", method: "value", lcRef: "" }); setCalcDialog(true); }} onPrint={() => printTable({ title: "التكلفة الاستيرادية", columns, data: calcs })} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="عمليات محسوبة" value={String(calcs.length)} icon={Calculator} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي FOB" value={`$${calcs.reduce((s, c) => s + c.fobTotal, 0).toLocaleString()}`} icon={DollarSign} iconColor="bg-info/10 text-info" />
        <StatCard title="إجمالي Landed Cost" value={`${calcs.reduce((s, c) => s + c.totalLandedEGP, 0).toLocaleString()} ج.م`} icon={TrendingUp} iconColor="bg-success/10 text-success" />
      </div>

      {purchaseAlloc && (
        <Card>
          <CardHeader><CardTitle className="text-base">توزيع تكلفة الشراء على الصنف (من فاتورة الشراء)</CardTitle></CardHeader>
          <CardContent className="text-sm space-y-1">
            <p>الفاتورة: {purchaseAlloc.inv.id} — {purchaseAlloc.line.name} ({purchaseAlloc.line.productCode})</p>
            <p className="font-mono font-semibold">
              تكلفة الوحدة بعد المصروفات = {purchaseAlloc.unitCost.toLocaleString("ar-EG")} ج.م
            </p>
            <p className="text-xs text-muted-foreground">
              (سعر السطر × إجمالي الفاتورة شامل المصروفات) ÷ إجمالي الفاتورة قبل المصروفات
            </p>
          </CardContent>
        </Card>
      )}

      <DataTable columns={columns} data={calcs} onRowClick={row => setViewItem(row)} />

      {/* View Details */}
      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل التكلفة - {viewItem?.product}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {[
                { label: "المنتج", value: viewItem.product },
                { label: "الكمية", value: viewItem.qty },
                { label: "سعر FOB للوحدة", value: `$${viewItem.fobPrice}` },
                { label: "إجمالي FOB", value: `$${viewItem.fobTotal.toLocaleString()}` },
                { label: "شحن (Freight)", value: `$${viewItem.freight.toLocaleString()}` },
                { label: "تأمين", value: `$${viewItem.insurance.toLocaleString()}` },
                { label: "رسوم جمركية", value: `$${viewItem.customs.toLocaleString()}` },
                { label: "أرضيات ميناء", value: `$${viewItem.portFees.toLocaleString()}` },
                { label: "مصاريف أخرى", value: `$${viewItem.otherFees.toLocaleString()}` },
                { label: "سعر الصرف", value: `${viewItem.exchangeRate} ج.م/$` },
                { label: "التكلفة الكلية بالجنيه", value: `${viewItem.totalLandedEGP.toLocaleString()} ج.م` },
                { label: "تكلفة الوحدة", value: `${viewItem.unitCostEGP.toLocaleString()} ج.م` },
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-sm font-medium font-mono">{r.value}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Calculate Dialog */}
      <Dialog open={calcDialog} onOpenChange={setCalcDialog}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>حساب التكلفة الاستيرادية</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>المنتج</Label><Input value={form.product} onChange={e => setForm({...form, product: e.target.value})} placeholder="اسم المنتج" /></div>
            <div><Label>مرجع الاعتماد</Label><Input value={form.lcRef} onChange={e => setForm({...form, lcRef: e.target.value})} /></div>
            <div><Label>الكمية</Label><Input type="number" value={form.qty} onChange={e => setForm({...form, qty: e.target.value})} /></div>
            <div><Label>سعر FOB للوحدة</Label><Input type="number" value={form.fobPrice} onChange={e => setForm({...form, fobPrice: e.target.value})} /></div>
            <div><Label>العملة</Label>
              <Select value={form.currency} onValueChange={v => setForm({...form, currency: v, exchangeRate: String(getExchangeRate(v))})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {currencySelectOptions(false).map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>سعر الصرف (من أسعار العملات)</Label><Input type="number" step="0.01" value={form.exchangeRate} onChange={e => setForm({...form, exchangeRate: e.target.value})} /></div>
            <div><Label>طريقة التوزيع</Label>
              <Select value={form.method} onValueChange={v => setForm({...form, method: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="value">بالقيمة</SelectItem><SelectItem value="weight">بالوزن</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>شحن (Freight)</Label><Input type="number" value={form.freight} onChange={e => setForm({...form, freight: e.target.value})} /></div>
            <div><Label>تأمين</Label><Input type="number" value={form.insurance} onChange={e => setForm({...form, insurance: e.target.value})} /></div>
            <div><Label>رسوم جمركية</Label><Input type="number" value={form.customs} onChange={e => setForm({...form, customs: e.target.value})} /></div>
            <div><Label>أرضيات ميناء</Label><Input type="number" value={form.portFees} onChange={e => setForm({...form, portFees: e.target.value})} /></div>
            <div><Label>مصاريف أخرى</Label><Input type="number" value={form.otherFees} onChange={e => setForm({...form, otherFees: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={calculate}>حساب التكلفة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
