import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  loadUnits, saveUnits, loadBrands, saveBrands, metaId,
  type ProductUnit, type ProductBrand,
} from "@/lib/productMetaStorage";

export default function ProductMetaPage() {
  const [units, setUnits] = useState<ProductUnit[]>(() => loadUnits());
  const [brands, setBrands] = useState<ProductBrand[]>(() => loadBrands());

  const [unitForm, setUnitForm] = useState({ name: "", shortName: "", piecesPerUnit: "1" });
  const [brandForm, setBrandForm] = useState({ name: "", description: "" });

  useEffect(() => { saveUnits(units); }, [units]);
  useEffect(() => { saveBrands(brands); }, [brands]);

  const addUnit = () => {
    if (!unitForm.name.trim()) { toast.error("أدخل اسم الوحدة"); return; }
    const pieces = Math.max(1, Number(unitForm.piecesPerUnit) || 1);
    setUnits([{ id: metaId("U"), name: unitForm.name.trim(), shortName: unitForm.shortName.trim(), piecesPerUnit: pieces }, ...units]);
    setUnitForm({ name: "", shortName: "", piecesPerUnit: "1" });
    toast.success("تمت إضافة الوحدة");
  };

  const addBrand = () => {
    if (!brandForm.name.trim()) { toast.error("أدخل اسم العلامة التجارية"); return; }
    setBrands([{ id: metaId("B"), name: brandForm.name.trim(), description: brandForm.description.trim() || undefined, children: [] }, ...brands]);
    setBrandForm({ name: "", description: "" });
    toast.success("تمت إضافة العلامة التجارية");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الوحدات والعلامات التجارية" subtitle="إدارة وحدات القياس والعلامات التجارية المستخدمة في المنتجات" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-lg">إضافة الوحدات</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label>الاسم</Label><Input value={unitForm.name} onChange={(e) => setUnitForm({ ...unitForm, name: e.target.value })} placeholder="مثال: قطعة" /></div>
              <div><Label>اسم مختصر</Label><Input value={unitForm.shortName} onChange={(e) => setUnitForm({ ...unitForm, shortName: e.target.value })} placeholder="ق" /></div>
            </div>
            <div>
              <Label>تحتوي على كام قطعة؟</Label>
              <Input type="number" min={1} value={unitForm.piecesPerUnit} onChange={(e) => setUnitForm({ ...unitForm, piecesPerUnit: e.target.value })} placeholder="1" />
            </div>
            <Button onClick={addUnit}><Plus className="h-4 w-4 ml-1" />إضافة وحدة</Button>

            <div className="space-y-2">
              {units.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد وحدات</p>
              ) : units.map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{u.name}</span>
                    {u.shortName && <Badge variant="outline" className="text-xs">{u.shortName}</Badge>}
                    <Badge variant="secondary" className="text-xs">= {u.piecesPerUnit} قطعة</Badge>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setUnits(units.filter((x) => x.id !== u.id))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-lg">إضافة علامة تجارية</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div><Label>اسم العلامة التجارية</Label><Input value={brandForm.name} onChange={(e) => setBrandForm({ ...brandForm, name: e.target.value })} /></div>
            <div><Label>وصف مختصر</Label><Textarea rows={2} value={brandForm.description} onChange={(e) => setBrandForm({ ...brandForm, description: e.target.value })} /></div>
            <Button onClick={addBrand}><Plus className="h-4 w-4 ml-1" />إضافة علامة</Button>

            <div className="space-y-2">
              {brands.length === 0 ? (
                <p className="text-sm text-muted-foreground">لا توجد علامات تجارية</p>
              ) : brands.map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{b.name}</p>
                    {b.description && <p className="text-xs text-muted-foreground">{b.description}</p>}
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setBrands(brands.filter((x) => x.id !== b.id))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
