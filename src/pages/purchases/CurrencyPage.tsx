import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TrendingUp, TrendingDown, Edit, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadCurrencyRates,
  saveCurrencyRates,
  syncCurrencyRatesToAccounting,
  type CurrencyRate,
} from "@/lib/currencyRatesStorage";

const emptyForm = {
  code: "",
  name: "",
  nameEn: "",
  symbol: "",
  buyRate: "",
  sellRate: "",
  centralRate: "",
};

export default function CurrencyPage() {
  const [rates, setRates] = useState<CurrencyRate[]>(() => loadCurrencyRates());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editItem, setEditItem] = useState<CurrencyRate | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteCode, setDeleteCode] = useState<string | null>(null);

  useEffect(() => {
    saveCurrencyRates(rates);
  }, [rates]);

  useEffect(() => {
    // تأكيد مزامنة الحوكمة عند فتح الصفحة
    syncCurrencyRatesToAccounting(rates);
  }, []);

  const set = (k: keyof typeof emptyForm, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const openAdd = () => {
    setEditItem(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (row: CurrencyRate) => {
    setEditItem(row);
    setForm({
      code: row.code,
      name: row.name,
      nameEn: row.nameEn,
      symbol: row.symbol,
      buyRate: String(row.buyRate),
      sellRate: String(row.sellRate),
      centralRate: String(row.centralRate),
    });
    setDialogOpen(true);
  };

  const columns = [
    {
      key: "code",
      label: "الكود",
      render: (v: string, r: CurrencyRate) => (
        <span className="font-mono font-bold">
          {r.symbol} {v}
        </span>
      ),
    },
    { key: "name", label: "العملة" },
    { key: "nameEn", label: "بالإنجليزية" },
    {
      key: "buyRate",
      label: "سعر الشراء",
      render: (v: number) => `${v.toFixed(2)} ج.م`,
    },
    {
      key: "sellRate",
      label: "سعر البيع",
      render: (v: number) => `${v.toFixed(2)} ج.م`,
    },
    {
      key: "centralRate",
      label: "السعر المركزي",
      render: (v: number) => <span className="font-bold">{v.toFixed(2)} ج.م</span>,
    },
    {
      key: "change",
      label: "التغيير",
      render: (v: number) => (
        <div className="flex items-center gap-1">
          {v > 0 ? (
            <TrendingUp className="h-3 w-3 text-green-600" />
          ) : v < 0 ? (
            <TrendingDown className="h-3 w-3 text-red-600" />
          ) : null}
          <span className={v > 0 ? "text-green-600" : v < 0 ? "text-red-600" : ""}>
            {v > 0 ? "+" : ""}
            {v.toFixed(2)}
          </span>
        </div>
      ),
    },
    { key: "lastUpdate", label: "آخر تحديث" },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: CurrencyRate) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
            }}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteCode(row.code);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  const save = () => {
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    if (!code || !name) {
      toast.error("أدخل كود العملة والاسم");
      return;
    }
    if (code === "EGP") {
      toast.error("الجنيه المصري هو العملة الأساسية — لا حاجة لإضافته");
      return;
    }
    if (!/^[A-Z]{2,5}$/.test(code)) {
      toast.error("كود العملة من 2–5 حروف إنجليزية (مثال: USD)");
      return;
    }
    const buyRate = Number(form.buyRate);
    const sellRate = Number(form.sellRate);
    const centralRate = Number(form.centralRate || ((buyRate + sellRate) / 2).toFixed(4));
    if (!buyRate || !sellRate || buyRate <= 0 || sellRate <= 0) {
      toast.error("أدخل أسعار شراء وبيع صحيحة بالجنيه");
      return;
    }
    if (sellRate < buyRate) {
      toast.error("سعر البيع لازم يكون أكبر من أو يساوي سعر الشراء");
      return;
    }

    const today = new Date().toISOString().split("T")[0];

    if (editItem) {
      const oldCode = editItem.code;
      if (code !== oldCode && rates.some((r) => r.code === code)) {
        toast.error("الكود ده مسجّل بالفعل");
        return;
      }
      setRates(
        rates.map((r) =>
          r.code === oldCode
            ? {
                ...r,
                code,
                name,
                nameEn: form.nameEn.trim() || name,
                symbol: form.symbol.trim() || code,
                buyRate,
                sellRate,
                centralRate,
                change: centralRate - r.centralRate,
                lastUpdate: today,
              }
            : r
        )
      );
      toast.success("تم تحديث العملة — هتتسمع في المشتريات والموردين والحسابات");
    } else {
      if (rates.some((r) => r.code === code)) {
        toast.error("العملة دي مسجّلة بالفعل");
        return;
      }
      setRates([
        {
          code,
          name,
          nameEn: form.nameEn.trim() || name,
          symbol: form.symbol.trim() || code,
          buyRate,
          sellRate,
          centralRate,
          lastUpdate: today,
          change: 0,
        },
        ...rates,
      ]);
      toast.success(`تمت إضافة ${code} — السعر ${centralRate} ج.م يتسمع في الاستيراد والحسابات`);
    }
    setDialogOpen(false);
    setEditItem(null);
    setForm(emptyForm);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="أسعار العملات"
        subtitle="تُسمَّع فورياً في فواتير الشراء/الاستيراد والموردين والحسابات — المبلغ الأجنبي × السعر = بالجنيه"
        actionLabel="عملة جديدة"
        onAction={openAdd}
        onPrint={() => printTable({ title: "أسعار العملات", columns, data: rates })}
      />

      <Card className="border-primary/20 bg-primary/5 max-w-3xl">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-1">
          <p>
            مثال: استيراد بقيمة <strong className="text-foreground">1,000 دولار</strong> وسعر الدولار{" "}
            <strong className="text-foreground">50 ج.م</strong> → القيد المحاسبي وحساب المورد{" "}
            <strong className="text-foreground">50,000 ج.م</strong>.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {rates.slice(0, 3).map((r) => (
          <Card key={r.code}>
            <CardContent className="p-4">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {r.symbol} {r.code}
                  </p>
                  <p className="text-lg font-bold font-mono">{r.centralRate.toFixed(2)} ج.م</p>
                </div>
                <Badge variant={r.change > 0 ? "default" : "destructive"} className="text-xs">
                  {r.change > 0 ? "+" : ""}
                  {r.change.toFixed(2)}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <DataTable columns={columns} data={rates} />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editItem ? `تعديل ${editItem.name}` : "عملة جديدة"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>الكود</Label>
                <Input
                  dir="ltr"
                  className="uppercase"
                  placeholder="USD"
                  value={form.code}
                  onChange={(e) => set("code", e.target.value.toUpperCase())}
                  disabled={!!editItem}
                />
              </div>
              <div>
                <Label>الرمز</Label>
                <Input dir="ltr" placeholder="$" value={form.symbol} onChange={(e) => set("symbol", e.target.value)} />
              </div>
            </div>
            <div>
              <Label>الاسم بالعربية</Label>
              <Input placeholder="دولار أمريكي" value={form.name} onChange={(e) => set("name", e.target.value)} />
            </div>
            <div>
              <Label>الاسم بالإنجليزية</Label>
              <Input dir="ltr" placeholder="US Dollar" value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <Label>شراء</Label>
                <Input type="number" step="0.01" min={0} value={form.buyRate} onChange={(e) => set("buyRate", e.target.value)} />
              </div>
              <div>
                <Label>بيع</Label>
                <Input type="number" step="0.01" min={0} value={form.sellRate} onChange={(e) => set("sellRate", e.target.value)} />
              </div>
              <div>
                <Label>مركزي</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.centralRate}
                  onChange={(e) => set("centralRate", e.target.value)}
                  placeholder="تلقائي"
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              السعر المركزي هو اللي يُستخدم في تسميع فواتير الاستيراد والحسابات (مقابل الجنيه).
            </p>
          </div>
          <DialogFooter>
            <Button onClick={save}>{editItem ? "حفظ التعديل" : "إضافة العملة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteCode}
        onOpenChange={() => setDeleteCode(null)}
        title="حذف العملة"
        description="هل تريد حذف هذه العملة من قائمة أسعار الصرف؟"
        onConfirm={() => {
          if (deleteCode) {
            setRates(rates.filter((r) => r.code !== deleteCode));
            toast.success("تم حذف العملة");
            setDeleteCode(null);
          }
        }}
      />
    </div>
  );
}
