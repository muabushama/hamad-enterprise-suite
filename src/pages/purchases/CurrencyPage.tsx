import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { DollarSign, TrendingUp, TrendingDown, Edit , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";

const initialRates = [
  { code: "USD", name: "دولار أمريكي", nameEn: "US Dollar", symbol: "$", buyRate: 50.20, sellRate: 50.80, centralRate: 50.50, lastUpdate: "2026-04-13", change: 0.30 },
  { code: "EUR", name: "يورو", nameEn: "Euro", symbol: "€", buyRate: 54.80, sellRate: 55.60, centralRate: 55.20, lastUpdate: "2026-04-13", change: -0.15 },
  { code: "GBP", name: "جنيه استرليني", nameEn: "British Pound", symbol: "£", buyRate: 63.50, sellRate: 64.30, centralRate: 63.90, lastUpdate: "2026-04-13", change: 0.45 },
  { code: "CNY", name: "يوان صيني", nameEn: "Chinese Yuan", symbol: "¥", buyRate: 6.90, sellRate: 7.20, centralRate: 7.05, lastUpdate: "2026-04-13", change: -0.05 },
  { code: "SAR", name: "ريال سعودي", nameEn: "Saudi Riyal", symbol: "﷼", buyRate: 13.35, sellRate: 13.55, centralRate: 13.45, lastUpdate: "2026-04-13", change: 0.02 },
  { code: "AED", name: "درهم إماراتي", nameEn: "UAE Dirham", symbol: "د.إ", buyRate: 13.65, sellRate: 13.85, centralRate: 13.75, lastUpdate: "2026-04-13", change: 0.01 },
];

export default function CurrencyPage() {
  const [rates, setRates] = useState(initialRates);
  const [editDialog, setEditDialog] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [form, setForm] = useState({ buyRate: "", sellRate: "", centralRate: "" });

  const columns = [
    { key: "code", label: "الكود", render: (v: string, r: any) => <span className="font-mono font-bold">{r.symbol} {v}</span> },
    { key: "name", label: "العملة" },
    { key: "buyRate", label: "سعر الشراء", render: (v: number) => `${v.toFixed(2)} ج.م` },
    { key: "sellRate", label: "سعر البيع", render: (v: number) => `${v.toFixed(2)} ج.م` },
    { key: "centralRate", label: "السعر المركزي", render: (v: number) => <span className="font-bold">{v.toFixed(2)} ج.م</span> },
    { key: "change", label: "التغيير", render: (v: number) => (
      <div className="flex items-center gap-1">
        {v > 0 ? <TrendingUp className="h-3 w-3 text-green-600" /> : v < 0 ? <TrendingDown className="h-3 w-3 text-red-600" /> : null}
        <span className={v > 0 ? "text-green-600" : v < 0 ? "text-red-600" : ""}>{v > 0 ? "+" : ""}{v.toFixed(2)}</span>
      </div>
    )},
    { key: "lastUpdate", label: "آخر تحديث" },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setEditItem(row); setForm({ buyRate: String(row.buyRate), sellRate: String(row.sellRate), centralRate: String(row.centralRate) }); setEditDialog(true); }}><Edit className="h-4 w-4" /></Button>
    )}
  ];

  const saveRate = () => {
    setRates(rates.map(r => r.code === editItem.code ? {
      ...r, buyRate: Number(form.buyRate), sellRate: Number(form.sellRate), centralRate: Number(form.centralRate),
      change: Number(form.centralRate) - r.centralRate, lastUpdate: new Date().toISOString().split("T")[0]
    } : r));
    setEditDialog(false);
    toast.success("تم تحديث سعر الصرف");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="أسعار العملات" subtitle="إدارة أسعار الصرف والعملات الأجنبية" onPrint={() => printTable({ title: "أسعار العملات", columns, data: rates })} />
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {rates.slice(0, 3).map(r => (
          <Card key={r.code}>
            <CardContent className="p-4">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-muted-foreground">{r.symbol} {r.code}</p>
                  <p className="text-lg font-bold font-mono">{r.centralRate.toFixed(2)} ج.م</p>
                </div>
                <Badge variant={r.change > 0 ? "default" : "destructive"} className="text-xs">
                  {r.change > 0 ? "+" : ""}{r.change.toFixed(2)}
                </Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <DataTable columns={columns} data={rates} />

      <Dialog open={editDialog} onOpenChange={setEditDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>تعديل سعر {editItem?.name}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>سعر الشراء</Label><Input type="number" step="0.01" value={form.buyRate} onChange={e => setForm({...form, buyRate: e.target.value})} /></div>
            <div><Label>سعر البيع</Label><Input type="number" step="0.01" value={form.sellRate} onChange={e => setForm({...form, sellRate: e.target.value})} /></div>
            <div><Label>السعر المركزي</Label><Input type="number" step="0.01" value={form.centralRate} onChange={e => setForm({...form, centralRate: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={saveRate}>حفظ</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
