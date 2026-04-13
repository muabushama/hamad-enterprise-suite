import { useState } from "react";
import { getDemoData } from "@/lib/demoData";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCode, Search, Eye, Edit, Trash2 , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";

const initialSerials = [
  { id: "SN-001", chassisNo: "YD-T9-2026-00001", motorNo: "MOT-58921", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "in_stock", customer: "", soldDate: "" },
  { id: "SN-002", chassisNo: "YD-T9-2026-00002", motorNo: "MOT-58922", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "sold", customer: "أحمد محمد", soldDate: "2026-03-15" },
  { id: "SN-003", chassisNo: "JP-TRK-2026-00001", motorNo: "MOT-74521", batteryExpiry: "", product: "تروسيكل Jinpeng", category: "تروسيكل", warehouse: "مخزن المكتب", status: "in_stock", customer: "", soldDate: "" },
  { id: "SN-004", chassisNo: "GT-BK-2026-00001", motorNo: "", batteryExpiry: "", product: "دراجة Giant Escape", category: "دراجة هوائية", warehouse: "مخزن المحل الرئيسي", status: "reserved", customer: "خالد إبراهيم", soldDate: "" },
  { id: "SN-005", chassisNo: "YD-T9-2026-00003", motorNo: "MOT-58923", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن الفرع - الإسكندرية", status: "maintenance", customer: "سامي حسن", soldDate: "2026-01-20" },
  { id: "SN-006", chassisNo: "YD-G5-2026-00001", motorNo: "MOT-63101", batteryExpiry: "2028-06-01", product: "اسكوتر Yadea G5", category: "اسكوتر كهربائي", warehouse: "مخزن المكتب", status: "assembly", customer: "", soldDate: "" },
];

const statusLabels: Record<string, string> = { in_stock: "بالمخزن", sold: "مباع", reserved: "محجوز", maintenance: "صيانة", assembly: "تحت التجميع", returned: "مرتجع" };
const statusColors: Record<string, string> = { in_stock: "default", sold: "secondary", reserved: "outline", maintenance: "destructive", assembly: "outline", returned: "destructive" };

export default function SerialNumbersPage() {
  const [serials, setSerials] = useState(() => getDemoData(initialSerials));
  const [search, setSearch] = useState("");
  const [viewItem, setViewItem] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ chassisNo: "", motorNo: "", batteryExpiry: "", product: "", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "in_stock" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<any>(null);

  const filtered = serials.filter(s => !search || s.chassisNo.includes(search) || s.motorNo.includes(search) || s.product.includes(search) || s.customer.includes(search));

  const columns = [
    { key: "chassisNo", label: "رقم الشاسيه", render: (v: string) => <span className="font-mono text-xs font-bold">{v}</span> },
    { key: "motorNo", label: "رقم الموتور", render: (v: string) => v ? <span className="font-mono text-xs">{v}</span> : "—" },
    { key: "product", label: "المنتج" },
    { key: "warehouse", label: "المخزن" },
    { key: "batteryExpiry", label: "صلاحية البطارية", render: (v: string) => v || "—" },
    { key: "status", label: "الحالة", render: (v: string) => <Badge variant={statusColors[v] as any}>{statusLabels[v]}</Badge> },
    { key: "customer", label: "العميل", render: (v: string) => v || "—" },
    { key: "actions", label: "", render: (_: any, row: any) => (
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setViewItem(row); }}><Eye className="h-4 w-4" /></Button>
    )}
  ];

  const handleSave = () => {
    if (!form.chassisNo) { toast.error("أدخل رقم الشاسيه"); return; }
    setSerials([{ id: `SN-${String(serials.length + 1).padStart(3, "0")}`, ...form, customer: "", soldDate: "" }, ...serials]);
    setOpen(false);
    toast.success("تم إضافة الرقم التسلسلي");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الأرقام التسلسلية" subtitle="تتبع الشاسيه والموتور والبطارية" actionLabel="إضافة" onAction={() => { setForm({ chassisNo: "", motorNo: "", batteryExpiry: "", product: "", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "in_stock" }); setOpen(true); }} onPrint={() => printTable({ title: "الأرقام التسلسلية", columns, data: filtered })} />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard title="بالمخزن" value={String(serials.filter(s => s.status === "in_stock").length)} icon={QrCode} iconColor="bg-primary/10 text-primary" />
        <StatCard title="مباع" value={String(serials.filter(s => s.status === "sold").length)} icon={QrCode} iconColor="bg-success/10 text-success" />
        <StatCard title="محجوز" value={String(serials.filter(s => s.status === "reserved").length)} icon={QrCode} iconColor="bg-warning/10 text-warning" />
        <StatCard title="صيانة" value={String(serials.filter(s => s.status === "maintenance").length)} icon={QrCode} iconColor="bg-destructive/10 text-destructive" />
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="بحث بالشاسيه أو الموتور أو المنتج..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" />
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={row => setViewItem(row)} />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل - {viewItem?.chassisNo}</DialogTitle></DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({ "رقم الشاسيه": viewItem.chassisNo, "رقم الموتور": viewItem.motorNo || "—", "المنتج": viewItem.product, "التصنيف": viewItem.category, "المخزن": viewItem.warehouse, "صلاحية البطارية": viewItem.batteryExpiry || "لا ينطبق", "الحالة": statusLabels[viewItem.status], "العميل": viewItem.customer || "—", "تاريخ البيع": viewItem.soldDate || "—" }).map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-border/50 pb-1.5">
                  <span className="text-sm text-muted-foreground">{k}</span>
                  <span className="text-sm font-medium">{v}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>إضافة رقم تسلسلي</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2"><Label>رقم الشاسيه</Label><Input value={form.chassisNo} onChange={e => setForm({...form, chassisNo: e.target.value})} placeholder="YD-T9-2026-XXXXX" /></div>
            <div><Label>رقم الموتور</Label><Input value={form.motorNo} onChange={e => setForm({...form, motorNo: e.target.value})} /></div>
            <div><Label>صلاحية البطارية</Label><Input type="date" value={form.batteryExpiry} onChange={e => setForm({...form, batteryExpiry: e.target.value})} /></div>
            <div className="col-span-2"><Label>المنتج</Label><Input value={form.product} onChange={e => setForm({...form, product: e.target.value})} /></div>
            <div><Label>التصنيف</Label>
              <Select value={form.category} onValueChange={v => setForm({...form, category: v})}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="اسكوتر كهربائي">اسكوتر كهربائي</SelectItem><SelectItem value="دراجة هوائية">دراجة هوائية</SelectItem><SelectItem value="تروسيكل">تروسيكل</SelectItem></SelectContent></Select>
            </div>
            <div><Label>المخزن</Label><Input value={form.warehouse} onChange={e => setForm({...form, warehouse: e.target.value})} /></div>
          </div>
          <DialogFooter><Button onClick={handleSave}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setSerials(serials.filter((item: any) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
