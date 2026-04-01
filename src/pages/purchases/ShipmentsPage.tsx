import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/StatCard";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Boxes, Ship, FileCheck } from "lucide-react";
import { toast } from "sonner";

const initialShipments = [
  { id: "SHP-001", supplier: "Guangzhou Trading", origin: "الصين", containers: 3, currency: "USD", shippingCost: "8,500", status: "shipped", eta: "2026-04-15" },
  { id: "SHP-002", supplier: "Istanbul Metals", origin: "تركيا", containers: 1, currency: "EUR", shippingCost: "3,200", status: "customs", eta: "2026-04-02" },
  { id: "SHP-003", supplier: "Mumbai Exports", origin: "الهند", containers: 2, currency: "USD", shippingCost: "5,800", status: "arrived", eta: "2026-03-28" },
];

const columns = [
  { key: "id", label: "رقم الشحنة" },
  { key: "supplier", label: "المورد" },
  { key: "origin", label: "بلد المنشأ" },
  { key: "containers", label: "عدد الحاويات" },
  { key: "shippingCost", label: "تكلفة الشحن" },
  { key: "currency", label: "العملة" },
  { key: "eta", label: "تاريخ الوصول المتوقع" },
  { key: "status", label: "الحالة", render: (v: string) => <StatusBadge status={v} /> },
];

export default function ShipmentsPage() {
  const [shipments, setShipments] = useState(initialShipments);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ supplier: "", origin: "", containers: "", shippingCost: "", currency: "USD", eta: "" });

  const handleAdd = () => {
    if (!form.supplier || !form.containers) { toast.error("يرجى ملء جميع الحقول"); return; }
    setShipments([{
      id: `SHP-${String(shipments.length + 1).padStart(3, "0")}`,
      supplier: form.supplier, origin: form.origin, containers: Number(form.containers),
      currency: form.currency, shippingCost: form.shippingCost, status: "shipped", eta: form.eta,
    }, ...shipments]);
    setOpen(false);
    setForm({ supplier: "", origin: "", containers: "", shippingCost: "", currency: "USD", eta: "" });
    toast.success("تم إضافة الشحنة");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الشحنات" subtitle="تتبع وإدارة الشحنات الواردة" actionLabel="شحنة جديدة" onAction={() => setOpen(true)} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="شحنات في الطريق" value={String(shipments.filter(s => s.status === "shipped").length)} icon={Ship} iconColor="bg-info/10 text-info" />
        <StatCard title="بالجمارك" value={String(shipments.filter(s => s.status === "customs").length)} icon={FileCheck} iconColor="bg-warning/10 text-warning" />
        <StatCard title="إجمالي الحاويات" value={String(shipments.reduce((a, s) => a + s.containers, 0))} icon={Boxes} iconColor="bg-primary/10 text-primary" />
      </div>
      <DataTable columns={columns} data={shipments} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>شحنة جديدة</DialogTitle></DialogHeader>
          <div className="space-y-4 py-4">
            <div><Label>المورد</Label><Input value={form.supplier} onChange={e => setForm({...form, supplier: e.target.value})} /></div>
            <div><Label>بلد المنشأ</Label><Input value={form.origin} onChange={e => setForm({...form, origin: e.target.value})} /></div>
            <div><Label>عدد الحاويات</Label><Input type="number" value={form.containers} onChange={e => setForm({...form, containers: e.target.value})} /></div>
            <div><Label>تكلفة الشحن</Label><Input type="number" value={form.shippingCost} onChange={e => setForm({...form, shippingCost: e.target.value})} /></div>
            <div><Label>العملة</Label>
              <Select value={form.currency} onValueChange={v => setForm({...form, currency: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="EUR">EUR</SelectItem><SelectItem value="CNY">CNY</SelectItem></SelectContent>
              </Select>
            </div>
            <div><Label>تاريخ الوصول المتوقع</Label><Input type="date" value={form.eta} onChange={e => setForm({...form, eta: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleAdd}>إضافة الشحنة</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
