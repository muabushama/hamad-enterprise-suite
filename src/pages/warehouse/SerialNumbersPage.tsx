import { useState, useEffect, useMemo } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QrCode, Search, Eye, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadSerials,
  saveSerials,
  type SerialRow,
} from "@/lib/serialsStorage";
import { loadCatalog, DEFAULT_CATALOG } from "@/lib/productCatalogStorage";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";

const statusLabels: Record<string, string> = {
  in_stock: "بالمخزن",
  sold: "مباع",
  reserved: "محجوز",
  maintenance: "صيانة",
  assembly: "تحت التجميع",
  returned: "مرتجع",
};
const statusColors: Record<string, string> = {
  in_stock: "default",
  sold: "secondary",
  reserved: "outline",
  maintenance: "destructive",
  assembly: "outline",
  returned: "destructive",
};

const CATEGORY_PRESETS = [
  "اسكوتر كهربائي",
  "دراجة هوائية",
  "تروسيكل",
  "أخرى",
];

export default function SerialNumbersPage() {
  const warehouseStructure = useWarehouseStructure();
  const catalogProducts = useMemo(() => loadCatalog(DEFAULT_CATALOG), []);
  const warehouseNames = useMemo(() => warehouseStructure.map((w) => w.name), [warehouseStructure]);
  const [serials, setSerials] = useState<SerialRow[]>(() => loadSerials());
  const [search, setSearch] = useState("");
  const [fChassis, setFChassis] = useState("");
  const [fMotor, setFMotor] = useState("");
  const [fProduct, setFProduct] = useState("");
  const [fWarehouse, setFWarehouse] = useState("");
  const [fCustomer, setFCustomer] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [viewItem, setViewItem] = useState<SerialRow | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    chassisNo: "",
    motorNo: "",
    batteryExpiry: "",
    product: "",
    category: "اسكوتر كهربائي",
    warehouse: "مخزن المحل الرئيسي",
    status: "in_stock",
    entryDate: "",
  });

  useEffect(() => {
    saveSerials(serials);
  }, [serials]);

  const categoryFilterOptions = useMemo(() => {
    const u = new Set<string>();
    serials.forEach((s) => {
      if (s.category?.trim()) u.add(s.category.trim());
    });
    CATEGORY_PRESETS.forEach((c) => u.add(c));
    return [...u].sort((a, b) => a.localeCompare(b, "ar"));
  }, [serials]);

  const includesAr = (hay: string, needle: string) => {
    const h = (hay || "").toLowerCase();
    const n = needle.trim().toLowerCase();
    if (!n) return true;
    return h.includes(n);
  };

  const filtered = useMemo(() => {
    return serials.filter((s) => {
      if (
        search &&
        !`${s.chassisNo} ${s.motorNo} ${s.product} ${s.customer}`.includes(
          search
        )
      )
        return false;
      if (!includesAr(s.chassisNo, fChassis)) return false;
      if (!includesAr(s.motorNo, fMotor)) return false;
      if (!includesAr(s.product, fProduct)) return false;
      if (!includesAr(s.warehouse, fWarehouse)) return false;
      if (!includesAr(s.customer || "", fCustomer)) return false;
      if (filterCategory !== "all" && s.category !== filterCategory)
        return false;
      if (filterStatus !== "all" && s.status !== filterStatus) return false;
      if (filterDateFrom && s.entryDate < filterDateFrom) return false;
      if (filterDateTo && s.entryDate > filterDateTo) return false;
      return true;
    });
  }, [
    serials,
    search,
    fChassis,
    fMotor,
    fProduct,
    fWarehouse,
    fCustomer,
    filterCategory,
    filterStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  const columns = [
    {
      key: "chassisNo",
      label: "رقم الشاسيه",
      render: (v: string) => (
        <span className="font-mono text-xs font-bold">{v}</span>
      ),
    },
    {
      key: "motorNo",
      label: "رقم الموتور",
      render: (v: string) =>
        v ? <span className="font-mono text-xs">{v}</span> : "—",
    },
    { key: "product", label: "المنتج" },
    { key: "category", label: "النوع" },
    { key: "entryDate", label: "تاريخ الدخول" },
    { key: "warehouse", label: "المخزن" },
    {
      key: "batteryExpiry",
      label: "صلاحية البطارية",
      render: (v: string) => v || "—",
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => (
        <Badge variant={statusColors[v] as "default" | "secondary" | "outline" | "destructive"}>
          {statusLabels[v] || v}
        </Badge>
      ),
    },
    {
      key: "customer",
      label: "العميل",
      render: (v: string) => v || "—",
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: SerialRow) => (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={(e) => {
            e.stopPropagation();
            setViewItem(row);
          }}
        >
          <Eye className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.chassisNo.trim()) {
      toast.error("أدخل رقم الشاسيه");
      return;
    }
    if (serials.some((s) => s.chassisNo === form.chassisNo.trim())) {
      toast.error("رقم الشاسيه مسجل مسبقاً");
      return;
    }
    const entryDate =
      form.entryDate || new Date().toISOString().split("T")[0];
    setSerials([
      {
        id: `SN-${String(serials.length + 1).padStart(4, "0")}-${Date.now().toString().slice(-4)}`,
        chassisNo: form.chassisNo.trim(),
        motorNo: form.motorNo.trim(),
        batteryExpiry: form.batteryExpiry,
        product: form.product,
        category: form.category,
        warehouse: form.warehouse,
        status: form.status,
        customer: "",
        soldDate: "",
        entryDate,
      },
      ...serials,
    ]);
    setOpen(false);
    toast.success("تم إضافة الرقم التسلسلي");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="الأرقام التسلسلية"
        subtitle="بحث عام وفلاتر لكل خانة (شاسيه، موتور، منتج، مخزن، عميل) مع النوع والحالة والتاريخ"
        actionLabel="إضافة"
        onAction={() => {
          setForm({
            chassisNo: "",
            motorNo: "",
            batteryExpiry: "",
            product: catalogProducts[0]?.nameAr ?? "",
            category: CATEGORY_PRESETS[0],
            warehouse: warehouseNames[0] ?? "",
            status: "in_stock",
            entryDate: new Date().toISOString().split("T")[0],
          });
          setOpen(true);
        }}
        onPrint={() =>
          printTable({ title: "الأرقام التسلسلية", columns, data: filtered })
        }
      />
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <StatCard
          title="بالمخزن"
          value={String(serials.filter((s) => s.status === "in_stock").length)}
          icon={QrCode}
          iconColor="bg-primary/10 text-primary"
        />
        <StatCard
          title="مباع"
          value={String(serials.filter((s) => s.status === "sold").length)}
          icon={QrCode}
          iconColor="bg-success/10 text-success"
        />
        <StatCard
          title="محجوز"
          value={String(serials.filter((s) => s.status === "reserved").length)}
          icon={QrCode}
          iconColor="bg-warning/10 text-warning"
        />
        <StatCard
          title="صيانة"
          value={String(
            serials.filter((s) => s.status === "maintenance").length
          )}
          icon={QrCode}
          iconColor="bg-destructive/10 text-destructive"
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">فلترة أساسية: النوع وتاريخ الدخول والحالة</CardTitle>
          <p className="text-xs text-muted-foreground">
            اختر نوع الصنف ونطاق تاريخ الدخول؛ مع بحث سريع في الأعلى.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Label className="text-xs text-muted-foreground">بحث عام</Label>
            <div className="relative mt-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="شاسيه، موتور، منتج، عميل..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pr-9"
              />
            </div>
          </div>
          <div className="w-full sm:w-44">
            <Label className="text-xs text-muted-foreground">النوع</Label>
            <Select
              value={filterCategory}
              onValueChange={setFilterCategory}
            >
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="الكل" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الأنواع</SelectItem>
                {categoryFilterOptions.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-full sm:w-40">
            <Label className="text-xs text-muted-foreground">الحالة</Label>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="الكل" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل الحالات</SelectItem>
                {Object.entries(statusLabels).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2 flex-wrap">
            <div>
              <Label className="text-xs text-muted-foreground">تاريخ دخول من</Label>
              <Input
                type="date"
                className="mt-1"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground">تاريخ دخول إلى</Label>
              <Input
                type="date"
                className="mt-1"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <p className="text-sm font-medium text-foreground">فلترة تفصيلية حسب كل خانة</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
        <div>
          <Label className="text-xs text-muted-foreground">فلتر الشاسيه</Label>
          <Input
            placeholder="رقم الشاسيه"
            value={fChassis}
            onChange={(e) => setFChassis(e.target.value)}
            className="font-mono text-xs"
            dir="ltr"
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">فلتر الموتور</Label>
          <Input
            placeholder="رقم الموتور"
            value={fMotor}
            onChange={(e) => setFMotor(e.target.value)}
            className="font-mono text-xs"
            dir="ltr"
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">فلتر المنتج</Label>
          <Input
            placeholder="اسم المنتج"
            value={fProduct}
            onChange={(e) => setFProduct(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">فلتر المخزن</Label>
          <Input
            placeholder="المخزن"
            value={fWarehouse}
            onChange={(e) => setFWarehouse(e.target.value)}
          />
        </div>
        <div>
          <Label className="text-xs text-muted-foreground">فلتر العميل</Label>
          <Input
            placeholder="العميل"
            value={fCustomer}
            onChange={(e) => setFCustomer(e.target.value)}
          />
        </div>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        onRowClick={(row) => setViewItem(row)}
      />

      <Dialog open={!!viewItem} onOpenChange={() => setViewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تفاصيل - {viewItem?.chassisNo}</DialogTitle>
          </DialogHeader>
          {viewItem && (
            <div className="space-y-2 py-4">
              {Object.entries({
                "رقم الشاسيه": viewItem.chassisNo,
                "رقم الموتور": viewItem.motorNo || "—",
                المنتج: viewItem.product,
                النوع: viewItem.category,
                "تاريخ الدخول": viewItem.entryDate,
                المخزن: viewItem.warehouse,
                "صلاحية البطارية": viewItem.batteryExpiry || "لا ينطبق",
                الحالة: statusLabels[viewItem.status] || viewItem.status,
                العميل: viewItem.customer || "—",
                "تاريخ البيع": viewItem.soldDate || "—",
              }).map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between border-b border-border/50 pb-1.5"
                >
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
          <DialogHeader>
            <DialogTitle>إضافة رقم تسلسلي</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2">
              <Label>رقم الشاسيه</Label>
              <Input
                value={form.chassisNo}
                onChange={(e) =>
                  setForm({ ...form, chassisNo: e.target.value })
                }
                placeholder="YD-T9-2026-XXXXX"
                dir="ltr"
                className="font-mono"
              />
            </div>
            <div>
              <Label>رقم الموتور</Label>
              <Input
                value={form.motorNo}
                onChange={(e) =>
                  setForm({ ...form, motorNo: e.target.value })
                }
                dir="ltr"
                className="font-mono"
              />
            </div>
            <div>
              <Label>صلاحية البطارية</Label>
              <Input
                type="date"
                value={form.batteryExpiry}
                onChange={(e) =>
                  setForm({ ...form, batteryExpiry: e.target.value })
                }
              />
            </div>
            <div className="col-span-2">
              <Label>المنتج</Label>
              <Select
                value={form.product}
                onValueChange={(v) => setForm({ ...form, product: v })}
              >
                <SelectTrigger><SelectValue placeholder="اختر من الكتالوج" /></SelectTrigger>
                <SelectContent>
                  {catalogProducts.map((p) => (
                    <SelectItem key={p.id} value={p.nameAr}>{p.nameAr}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>النوع / التصنيف</Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm({ ...form, category: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categoryFilterOptions.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>تاريخ الدخول</Label>
              <Input
                type="date"
                value={form.entryDate}
                onChange={(e) =>
                  setForm({ ...form, entryDate: e.target.value })
                }
              />
            </div>
            <div>
              <Label>المخزن</Label>
              <Select
                value={form.warehouse}
                onValueChange={(v) => setForm({ ...form, warehouse: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {warehouseNames.map((w) => (
                    <SelectItem key={w} value={w}>{w}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الحالة</Label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm({ ...form, status: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(statusLabels).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
