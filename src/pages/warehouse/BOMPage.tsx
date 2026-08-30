import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Layers, Package, Calculator, Eye, Plus, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

interface BOMItem { componentId: string; componentName: string; qty: number; unit: string; unitCost: number; }
interface BOM { id: string; name: string; finishedProduct: string; category: string; laborCost: number; wastePct: number; items: BOMItem[]; totalCost: number; status: "active" | "draft"; }

const initialBOMs: BOM[] = [
  {
    id: "BOM-001", name: "تجميع اسكوتر Yadea T9", finishedProduct: "اسكوتر Yadea T9", category: "اسكوتر كهربائي",
    laborCost: 500, wastePct: 3,
    items: [
      { componentId: "C-001", componentName: "هيكل اسكوتر T9", qty: 1, unit: "قطعة", unitCost: 8000 },
      { componentId: "C-002", componentName: "بطارية ليثيوم 60V", qty: 1, unit: "قطعة", unitCost: 3500 },
      { componentId: "C-003", componentName: "موتور 1500W", qty: 1, unit: "قطعة", unitCost: 2000 },
      { componentId: "C-004", componentName: "إطار أمامي", qty: 1, unit: "قطعة", unitCost: 200 },
      { componentId: "C-005", componentName: "إطار خلفي", qty: 1, unit: "قطعة", unitCost: 200 },
      { componentId: "C-006", componentName: "شاحن بطارية", qty: 1, unit: "قطعة", unitCost: 300 },
      { componentId: "C-007", componentName: "كشافات LED", qty: 2, unit: "قطعة", unitCost: 100 },
    ],
    totalCost: 15130, status: "active"
  },
  {
    id: "BOM-002", name: "تجميع دراجة Giant Escape", finishedProduct: "دراجة Giant Escape 3", category: "دراجة هوائية",
    laborCost: 200, wastePct: 2,
    items: [
      { componentId: "C-010", componentName: "هيكل ألومنيوم", qty: 1, unit: "قطعة", unitCost: 2500 },
      { componentId: "C-011", componentName: "عجلة أمامية", qty: 1, unit: "قطعة", unitCost: 400 },
      { componentId: "C-012", componentName: "عجلة خلفية", qty: 1, unit: "قطعة", unitCost: 450 },
      { componentId: "C-013", componentName: "فرامل ديسك", qty: 2, unit: "قطعة", unitCost: 150 },
      { componentId: "C-014", componentName: "جنزير", qty: 1, unit: "قطعة", unitCost: 100 },
      { componentId: "C-015", componentName: "كرسي", qty: 1, unit: "قطعة", unitCost: 120 },
    ],
    totalCost: 4178, status: "active"
  },
];

function calcBOMCost(bom: BOM): number {
  const materialCost = bom.items.reduce((s, i) => s + i.qty * i.unitCost, 0);
  const wasteAdd = materialCost * (bom.wastePct / 100);
  return Math.round(materialCost + wasteAdd + bom.laborCost);
}

export default function BOMPage() {
  const [boms, setBoms] = useState<BOM[]>(initialBOMs);
  const [viewItem, setViewItem] = useState<BOM | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", finishedProduct: "", category: "اسكوتر كهربائي", laborCost: "", wastePct: "3" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);
  const [newItemIdxToRemove, setNewItemIdxToRemove] = useState<number | null>(null);
  const [newItems, setNewItems] = useState<BOMItem[]>([]);
  const [itemForm, setItemForm] = useState({ componentName: "", qty: "1", unit: "قطعة", unitCost: "" });

  const columns = [
    { key: "id", label: "الكود" },
    { key: "name", label: "اسم القائمة" },
    { key: "finishedProduct", label: "المنتج النهائي" },
    { key: "items", label: "المكونات", render: (v: BOMItem[]) => `${v.length} مكون` },
    { key: "totalCost", label: "التكلفة الكلية", render: (_: any, row: BOM) => `${calcBOMCost(row).toLocaleString()} ج.م` },
    { key: "laborCost", label: "المصنعية", render: (v: number) => `${v.toLocaleString()} ج.م` },
    { key: "wastePct", label: "الهالك", render: (v: number) => `${v}%` },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={v === "active" ? "default" : "outline"}>{v === "active" ? "نشط" : "مسودة"}</Badge> },
    { key: "actions", label: "", render: (_: any, row: BOM) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const addComponent = () => {
    if (!itemForm.componentName) return;
    setNewItems([...newItems, { componentId: `C-${Date.now()}`, componentName: itemForm.componentName, qty: Number(itemForm.qty) || 1, unit: itemForm.unit, unitCost: Number(itemForm.unitCost) || 0 }]);
    setItemForm({ componentName: "", qty: "1", unit: "قطعة", unitCost: "" });
  };

  const handleSave = () => {
    if (!form.name || newItems.length === 0) { toast.error("أدخل اسم القائمة وأضف مكون واحد على الأقل"); return; }
    const bom: BOM = {
      id: `BOM-${String(boms.length + 1).padStart(3, "0")}`, name: form.name, finishedProduct: form.finishedProduct,
      category: form.category, laborCost: Number(form.laborCost) || 0, wastePct: Number(form.wastePct) || 0,
      items: newItems, totalCost: 0, status: "active"
    };
    bom.totalCost = calcBOMCost(bom);
    setBoms([bom, ...boms]);
    setOpen(false); setNewItems([]);
    toast.success(`تم إنشاء BOM - التكلفة: ${bom.totalCost.toLocaleString()} ج.م`);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="قوائم المواد (BOM)" subtitle="إدارة التجميع - سحب المكونات وحساب تكلفة المنتج النهائي" actionLabel="قائمة جديدة" onAction={() => { setForm({ name: "", finishedProduct: "", category: "اسكوتر كهربائي", laborCost: "", wastePct: "3" }); setNewItems([]); setOpen(true); }} onPrint={() => printTable({ title: "قوائم المواد (BOM)", columns, data: boms })} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="قوائم المواد" value={String(boms.length)} icon={Layers} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي المكونات" value={String(boms.reduce((s, b) => s + b.items.length, 0))} icon={Package} iconColor="bg-info/10 text-info" />
        <StatCard title="متوسط التكلفة" value={`${Math.round(boms.reduce((s, b) => s + calcBOMCost(b), 0) / (boms.length || 1)).toLocaleString()} ج.م`} icon={Calculator} iconColor="bg-success/10 text-success" />
      </div>
      <DataTable columns={columns} data={boms} onRowClick={row => setViewItem(row)} />

      {/* View BOM */}
      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{viewItem?.name}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">المصنعية</p><p className="font-bold">{viewItem.laborCost.toLocaleString()} ج.م</p></CardContent></Card>
                <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">الهالك</p><p className="font-bold">{viewItem.wastePct}%</p></CardContent></Card>
                <Card><CardContent className="p-3"><p className="text-xs text-muted-foreground">التكلفة الكلية</p><p className="font-bold text-primary">{calcBOMCost(viewItem).toLocaleString()} ج.م</p></CardContent></Card>
              </div>
              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead><tr className="bg-muted/50"><th className="p-2 text-right">المكون</th><th className="p-2">الكمية</th><th className="p-2">الوحدة</th><th className="p-2">سعر الوحدة</th><th className="p-2">الإجمالي</th></tr></thead>
                  <tbody>
                    {viewItem.items.map(item => (
                      <tr key={item.componentId} className="border-t border-border/50">
                        <td className="p-2">{item.componentName}</td>
                        <td className="p-2 text-center">{item.qty}</td>
                        <td className="p-2 text-center">{item.unit}</td>
                        <td className="p-2 text-center font-mono">{item.unitCost.toLocaleString()}</td>
                        <td className="p-2 text-center font-mono font-bold">{(item.qty * item.unitCost).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Create BOM */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>قائمة مواد جديدة (BOM)</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>اسم القائمة</Label><Input value={form.name} onChange={e => setForm({...form, name: e.target.value})} placeholder="تجميع اسكوتر ..." /></div>
            <div><Label>المنتج النهائي</Label><Input value={form.finishedProduct} onChange={e => setForm({...form, finishedProduct: e.target.value})} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><Label>تكلفة المصنعية</Label><Input type="number" value={form.laborCost} onChange={e => setForm({...form, laborCost: e.target.value})} /></div>
              <div><Label>نسبة الهالك %</Label><Input type="number" value={form.wastePct} onChange={e => setForm({...form, wastePct: e.target.value})} /></div>
            </div>

            <div className="border-t pt-4">
              <Label className="mb-2 block">المكونات ({newItems.length})</Label>
              {newItems.map((item, i) => (
                <div key={i} className="flex items-center gap-2 mb-2 text-sm bg-muted/30 rounded p-2">
                  <span className="flex-1">{item.componentName}</span>
                  <span>{item.qty} {item.unit}</span>
                  <span className="font-mono">{item.unitCost.toLocaleString()}</span>
                  <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => setNewItemIdxToRemove(i)}><Trash2 className="h-3 w-3" /></Button>
                </div>
              ))}
              <div className="grid grid-cols-4 gap-2 mt-2">
                <Input placeholder="اسم المكون" value={itemForm.componentName} onChange={e => setItemForm({...itemForm, componentName: e.target.value})} />
                <Input type="number" placeholder="الكمية" value={itemForm.qty} onChange={e => setItemForm({...itemForm, qty: e.target.value})} />
                <Input type="number" placeholder="سعر الوحدة" value={itemForm.unitCost} onChange={e => setItemForm({...itemForm, unitCost: e.target.value})} />
                <Button variant="outline" size="sm" onClick={addComponent}><Plus className="h-4 w-4" /></Button>
              </div>
            </div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إنشاء القائمة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setBoms(boms.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />

      <DeleteConfirmDialog
        open={newItemIdxToRemove !== null}
        onOpenChange={(o) => {
          if (!o) setNewItemIdxToRemove(null);
        }}
        title="تأكيد حذف المكون"
        description={
          newItemIdxToRemove !== null && newItems[newItemIdxToRemove]
            ? `هل تريد حذف «${newItems[newItemIdxToRemove].componentName}» من قائمة المكونات؟`
            : "هل تريد حذف هذا المكون من القائمة؟"
        }
        onConfirm={() => {
          if (newItemIdxToRemove === null) return;
          setNewItems((prev) => prev.filter((_, j) => j !== newItemIdxToRemove));
          setNewItemIdxToRemove(null);
        }}
      />
    </div>
  );
}
