import { useEffect, useMemo, useRef, useState } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { StatCard } from "@/components/StatCard";
import {
  Warehouse,
  Package,
  AlertTriangle,
  Eye,
  Edit,
  Trash2,
  Printer,
  MapPin,
} from "lucide-react";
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
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { OriginCountrySelect } from "@/components/OriginCountrySelect";
import {
  loadInventory,
  saveInventory,
  DEFAULT_INVENTORY,
  type InventoryItem,
} from "@/lib/inventoryStorage";
import { useAuth } from "@/hooks/useAuth";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import { DEFAULT_COLUMN_NAME, effectiveColumnName, loadWarehouses } from "@/lib/warehouses";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MindMapTree, type MindMapNodeData } from "@/components/MindMapTree";
import {
  ensureBranchWarehouseSync,
  loadActivityBranches,
  branchLabel,
} from "@/lib/activityBranchesStorage";

export default function InventoryPage() {
  const navigate = useNavigate();
  const { isAdmin, accessScope } = useAuth();
  const warehouseStructure = useWarehouseStructure();
  const [branches] = useState(() => {
    ensureBranchWarehouseSync();
    return loadActivityBranches();
  });
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [items, setItems] = useState<InventoryItem[]>(() =>
    loadInventory(DEFAULT_INVENTORY)
  );
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<InventoryItem | null>(null);
  const [reviewItem, setReviewItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState({
    name: "",
    category: "",
    origin: "",
    warehouseName: "",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    qty: "",
    unit: "قطعة",
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<InventoryItem | null>(null);
  const persistReady = useRef(false);

  useEffect(() => {
    const refresh = () => setItems(loadInventory());
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);

  useEffect(() => {
    if (!persistReady.current) {
      persistReady.current = true;
      return;
    }
    saveInventory(items);
  }, [items]);

  const warehouseOptions = warehouseStructure.map((w) => w.name);
  const selectedWh = warehouseStructure.find((w) => w.name === form.warehouseName);
  const roomOptions = selectedWh?.rooms.map((r) => r.name) ?? [];
  const selectedRoom = selectedWh?.rooms.find((r) => r.name === form.roomName);
  const bayOptions = selectedRoom?.bays.map((b) => b.name) ?? [];
  const selectedBay = selectedRoom?.bays.find((b) => b.name === form.bayName);
  const selectedColumn =
    selectedBay?.columns.find((c) => c.name === form.columnName) ?? selectedBay?.columns[0];
  const shelfOptions = selectedColumn?.slots.map((s) => s.name) ?? [];

  const itemsAtSlot = (wn: string, rn: string, bn: string, cn: string, sn: string) =>
    items.filter(
      (i) =>
        i.warehouseName === wn &&
        i.roomName === rn &&
        i.bayName === bn &&
        i.shelfName === sn &&
        effectiveColumnName(i) === effectiveColumnName({ columnName: cn })
    );

  const warehouseBranchId = (warehouseName: string) => {
    const w =
      warehouseStructure.find((x) => x.name === warehouseName) ||
      loadWarehouses().find((x) => x.name === warehouseName);
    return w?.branchId;
  };

  const filteredItems = useMemo(() => {
    const scoped =
      isAdmin || !Array.isArray(accessScope.warehouseIds)
        ? items
        : items.filter((i) => warehouseStructure.some((w) => w.name === i.warehouseName || w.code === i.warehouseCode));
    if (branchFilter === "all") return scoped;
    if (branchFilter === "none") {
      return scoped.filter((i) => !warehouseBranchId(i.warehouseName));
    }
    return scoped.filter((i) => warehouseBranchId(i.warehouseName) === branchFilter);
  }, [items, branchFilter, warehouseStructure, isAdmin, accessScope]);

  const locationSummary = useMemo(() => {
    const m = new Map<string, { qty: number; names: string[] }>();
    for (const i of filteredItems) {
      const br = warehouseBranchId(i.warehouseName);
      const brName = br ? branchLabel(br) : "بدون فرع";
      const k = [brName, i.warehouseName, i.roomName, i.bayName, effectiveColumnName(i), i.shelfName].join(
        " ← "
      );
      const cur = m.get(k) ?? { qty: 0, names: [] };
      cur.qty += i.qty;
      cur.names.push(i.name);
      m.set(k, cur);
    }
    return [...m.entries()].map(([location, v]) => ({
      location,
      qty: v.qty,
      items: v.names.length,
    }));
  }, [filteredItems, warehouseStructure]);

  const locationMindRoots: MindMapNodeData[] = useMemo(() => {
    const buildWhNode = (w: (typeof warehouseStructure)[0]): MindMapNodeData => ({
      id: w.id,
      title: w.name,
      subtitle: w.branchId ? branchLabel(w.branchId) : "مخزن",
      tone: "warehouse" as const,
      badge: w.rooms.length || undefined,
      defaultExpanded: true,
      children: w.rooms.map((room) => ({
        id: room.id,
        title: room.name,
        subtitle: "غرفة",
        tone: "room" as const,
        badge: room.bays.length || undefined,
        defaultExpanded: true,
        children: room.bays.map((bay) => ({
          id: bay.id,
          title: bay.name,
          subtitle: "باكية",
          tone: "bay" as const,
          defaultExpanded: false,
          children: bay.columns.map((col) => ({
            id: col.id,
            title: col.name,
            subtitle: "عمود",
            tone: "column" as const,
            defaultExpanded: false,
            children: col.slots.map((slot) => {
              const at = itemsAtSlot(w.name, room.name, bay.name, col.name, slot.name);
              return {
                id: `${col.id}-${slot.id}`,
                title: `رف ${slot.name}`,
                subtitle:
                  at.length === 0
                    ? "لا توجد أصناف"
                    : at.map((it) => `${it.name} (${it.qty})`).join(" · "),
                badge: at.length || undefined,
                tone: "slot" as const,
                children: at.map((it) => ({
                  id: it.id,
                  title: it.name,
                  subtitle: `${it.qty} ${it.unit}`,
                  tone: "product" as const,
                  badge: it.qty,
                })),
              };
            }),
          })),
        })),
      })),
    });

    const branchNodes: MindMapNodeData[] = branches.map((b) => {
      const whs = warehouseStructure.filter(
        (w) => w.branchId === b.id || b.warehouseIds.includes(w.id)
      );
      return {
        id: b.id,
        title: b.name,
        subtitle: `فرع نشاط · ${b.code}`,
        tone: "root" as const,
        badge: whs.length,
        defaultExpanded: true,
        children: whs.map(buildWhNode),
      };
    });

    const unlinked = warehouseStructure.filter(
      (w) => !w.branchId && !branches.some((b) => b.warehouseIds.includes(w.id))
    );
    if (unlinked.length) {
      branchNodes.push({
        id: "__no_branch",
        title: "بدون فرع",
        subtitle: "مخازن غير مربوطة بفرع",
        tone: "leaf" as const,
        badge: unlinked.length,
        defaultExpanded: true,
        children: unlinked.map(buildWhNode),
      });
    }

    if (branchFilter !== "all") {
      if (branchFilter === "none") {
        return branchNodes.filter((n) => n.id === "__no_branch");
      }
      return branchNodes.filter((n) => n.id === branchFilter);
    }
    return branchNodes;
  }, [warehouseStructure, items, branches, branchFilter]);

  const openEdit = (row: InventoryItem) => {
    setEditItem(row);
    setForm({
      name: row.name,
      category: row.category,
      origin: row.origin,
      warehouseName: row.warehouseName,
      roomName: row.roomName,
      bayName: row.bayName,
      columnName: effectiveColumnName(row),
      shelfName: row.shelfName,
      qty: String(row.qty),
      unit: row.unit,
    });
    setOpen(true);
  };

  const columns = [
    {
      key: "productCode",
      label: "كود الصنف",
      render: (_: unknown, row: InventoryItem) => (
        <span className="font-mono text-xs">{row.productCode || row.id}</span>
      ),
    },
    { key: "name", label: "الصنف" },
    { key: "category", label: "التصنيف" },
    { key: "origin", label: "بلد المنشأ" },
    {
      key: "branch",
      label: "فرع النشاط",
      render: (_: unknown, row: InventoryItem) => {
        const id = warehouseBranchId(row.warehouseName);
        return id ? branchLabel(id) : "—";
      },
    },
    { key: "warehouseName", label: "المخزن" },
    { key: "roomName", label: "الغرفة" },
    {
      key: "bayName",
      label: "الباكية",
      render: (v: string) => <span className="font-semibold text-primary">{v || "غير محددة"}</span>,
    },
    {
      key: "columnName",
      label: "العمود",
      render: (_: unknown, row: InventoryItem) => effectiveColumnName(row),
    },
    { key: "shelfName", label: "الرف" },
    { key: "qty", label: "الكمية" },
    { key: "unit", label: "الوحدة" },
    {
      key: "salePrice",
      label: "سعر البيع بالمخزن",
      render: (v: number | undefined) => v ? `${v.toLocaleString("ar-EG")} ج.م` : "—",
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: InventoryItem) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            onClick={(e) => {
              e.stopPropagation();
              setReviewItem(row);
            }}
          >
            <Eye className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-info"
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
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteItem(row);
              setDeleteOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  const summaryCols = [
    { key: "location", label: "المسار (فرع ← مخزن ← غرفة ← باكية ← عمود ← رف)" },
    { key: "items", label: "عدد الأصناف" },
    { key: "qty", label: "إجمالي الكمية" },
  ];

  const handleSave = () => {
    if (!editItem) {
      toast.error("إضافة الأصناف تتم من قسم المنتجات ثم التسكين");
      navigate("/warehouse/placement");
      return;
    }
    if (!form.name) {
      toast.error("يرجى ملء اسم الصنف");
      return;
    }
    const qty = Number(form.qty) || 0;
    const status =
      qty === 0 ? "out_of_stock" : qty < 10 ? "low_stock" : "in_stock";
    setItems(
      items.map((i) =>
        i.id === editItem.id
          ? {
              ...i,
              ...form,
              qty,
              status,
              minQty: i.minQty,
            }
          : i
      )
    );
    toast.success("تم تعديل موقع/بيانات الصنف في المخزن");
    setOpen(false);
    setEditItem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="المخزون"
        subtitle="عرض البضاعة حسب الموقع — المنتجات تُضاف من قسم المنتجات وتُسكَّن هنا في المخزن"
        actionLabel="تسكين المنتجات"
        actionIcon={MapPin}
        onAction={() => navigate("/warehouse/placement")}
        onPrint={() =>
          printTable({ title: "المخزون", columns, data: items })
        }
      />
      <Card className="border-muted bg-muted/30">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-1">
          <p>
            هنا لا تُضاف منتجات جديدة. أضف المنتج من{" "}
            <strong className="text-foreground">قسم المنتجات</strong>، ثم اضغط{" "}
            <strong className="text-foreground">تسكين المنتجات</strong> وابحث عن المنتج
            وحدد: مخزن ← غرفة ← باكية ← عمود ← رف.
          </p>
          <p>
            للعد الدوري استخدم <strong className="text-foreground">الجرد</strong>؛
            ولنقل صنف بين مواقع استخدم <strong className="text-foreground">نقل البضاعة</strong>.
          </p>
        </CardContent>
      </Card>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full max-w-xs">
          <Label>تصفية بفرع النشاط</Label>
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الفروع</SelectItem>
              <SelectItem value="none">بدون فرع</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.code} — {b.name} ({b.warehouseIds.length} مخزن)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="إجمالي الأصناف"
          value={String(filteredItems.length)}
          icon={Package}
          iconColor="bg-primary/10 text-primary"
        />
        <StatCard
          title="مخزون منخفض"
          value={String(filteredItems.filter((i) => i.status === "low_stock").length)}
          icon={AlertTriangle}
          iconColor="bg-warning/10 text-warning"
        />
        <StatCard
          title="نفد المخزون"
          value={String(
            filteredItems.filter((i) => i.status === "out_of_stock").length
          )}
          icon={Warehouse}
          iconColor="bg-destructive/10 text-destructive"
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">البضاعة حسب المخزن والغرفة والباكية والعمود والرف</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable columns={summaryCols} data={locationSummary} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            شجرة المواقع — فرع نشاط ← مخازن متعددة ← غرفة ← باكية ← عمود ← رف
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            كل فرع يضم أكثر من مخزن؛ الربط يتزامن مع فروع النشاط وإدارة المخازن.
          </p>
        </CardHeader>
        <CardContent>
          <MindMapTree
            roots={locationMindRoots}
            emptyMessage="لا يوجد هيكل مخازن بعد"
            minHeight="56vh"
          />
        </CardContent>
      </Card>

      <Tabs defaultValue="cards" className="w-full">
        <TabsList className="grid h-12 w-full max-w-lg grid-cols-2 text-base">
          <TabsTrigger value="cards">بطاقات</TabsTrigger>
          <TabsTrigger value="table">جدول</TabsTrigger>
        </TabsList>
        <TabsContent value="cards" className="mt-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((it) => (
              <Card
                key={it.id}
                className="cursor-pointer border-2 shadow-sm transition-shadow hover:shadow-md"
                onClick={() => setReviewItem(it)}
              >
                <CardHeader className="pb-2 min-w-0">
                  <CardTitle className="text-lg leading-snug truncate" title={it.name}>
                    {it.name}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground truncate" title={it.category || undefined}>
                    {it.category}
                  </p>
                </CardHeader>
                <CardContent className="space-y-3 text-sm min-w-0">
                  <div className="rounded-lg bg-muted/50 p-3 space-y-1.5">
                    <p className="font-medium text-foreground">موقع التخزين</p>
                    <p className="truncate" title={it.warehouseName}>{it.warehouseName}</p>
                    <p
                      className="text-muted-foreground truncate"
                      title={`${it.warehouseName} ← ${it.roomName} ← ${it.bayName} ← ${effectiveColumnName(it)} ← رف ${it.shelfName}`}
                    >
                      {it.roomName} ← {it.bayName} ← {effectiveColumnName(it)} ←{" "}
                      <span className="font-mono font-semibold">رف {it.shelfName}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-2xl font-bold tabular-nums">
                      {it.qty} <span className="text-base font-normal text-muted-foreground">{it.unit}</span>
                    </span>
                    <StatusBadge status={it.status} />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(it);
                      }}
                    >
                      <Edit className="h-4 w-4 ml-1" /> تعديل
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteItem(it);
                        setDeleteOpen(true);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="table" className="mt-4">
          <DataTable
            columns={columns}
            data={filteredItems}
            onRowClick={(row) => setReviewItem(row)}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={!!reviewItem} onOpenChange={() => setReviewItem(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تفاصيل الصنف - {reviewItem?.name}</DialogTitle>
          </DialogHeader>
          {reviewItem && (
            <div className="space-y-3 py-4">
              {[
                { label: "الكود", value: reviewItem.productCode || reviewItem.id },
                { label: "كود المخزن", value: reviewItem.warehouseCode || "—" },
                { label: "الصنف", value: reviewItem.name },
                { label: "التصنيف", value: reviewItem.category },
                { label: "بلد المنشأ", value: reviewItem.origin },
                { label: "المخزن", value: reviewItem.warehouseName },
                { label: "الغرفة", value: reviewItem.roomName },
                { label: "الباكية", value: reviewItem.bayName },
                { label: "العمود", value: effectiveColumnName(reviewItem) },
                { label: "الرف", value: reviewItem.shelfName },
                {
                  label: "الكمية",
                  value: `${reviewItem.qty} ${reviewItem.unit}`,
                },
                {
                  label: "الحد الأدنى",
                  value: `${reviewItem.minQty} ${reviewItem.unit}`,
                },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="flex justify-between items-center py-2 border-b border-border/50"
                >
                  <span className="text-sm text-muted-foreground">{label}</span>
                  <span className="text-sm font-medium">{value}</span>
                </div>
              ))}
              <div className="flex justify-between items-center py-2">
                <span className="text-sm text-muted-foreground">الحالة</span>
                <StatusBadge status={reviewItem.status} />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setEditItem(null);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              تعديل موقع الصنف في المخزن
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="col-span-2">
              <Label>اسم الصنف</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>التصنيف</Label>
              <Input
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value })
                }
              />
            </div>
            <div>
              <Label>بلد المنشأ</Label>
              <OriginCountrySelect
                value={form.origin}
                onChange={(origin) => setForm({ ...form, origin: origin || "" })}
                placeholder="ابحث عن بلد المنشأ…"
              />
            </div>
            <div className="col-span-2">
              <Label>المخزن</Label>
              <Select
                value={form.warehouseName}
                onValueChange={(v) =>
                  setForm({
                    ...form,
                    warehouseName: v,
                    roomName: "",
                    bayName: "",
                    columnName: "",
                    shelfName: "",
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {warehouseOptions.map((w) => (
                    <SelectItem key={w} value={w}>
                      {w}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الغرفة</Label>
              <Select
                value={form.roomName}
                onValueChange={(v) =>
                  setForm({ ...form, roomName: v, bayName: "", columnName: "", shelfName: "" })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الغرفة" />
                </SelectTrigger>
                <SelectContent>
                  {roomOptions.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الباكية</Label>
              <Select
                value={form.bayName}
                onValueChange={(v) => {
                  const b = selectedWh?.rooms.find((r) => r.name === form.roomName)?.bays.find((bb) => bb.name === v);
                  const firstCol = b?.columns[0]?.name ?? DEFAULT_COLUMN_NAME;
                  setForm({ ...form, bayName: v, columnName: firstCol, shelfName: "" });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الباكية" />
                </SelectTrigger>
                <SelectContent>
                  {bayOptions.map((b) => (
                    <SelectItem key={b} value={b}>
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>العمود</Label>
              <Select
                value={form.columnName || selectedBay?.columns[0]?.name || ""}
                onValueChange={(v) => setForm({ ...form, columnName: v, shelfName: "" })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر العمود" />
                </SelectTrigger>
                <SelectContent>
                  {selectedBay?.columns.map((c) => (
                    <SelectItem key={c.id} value={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>الرف</Label>
              <Select
                value={form.shelfName}
                onValueChange={(v) => setForm({ ...form, shelfName: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="اختر الرف" />
                </SelectTrigger>
                <SelectContent>
                  {shelfOptions.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>الكمية</Label>
              <Input
                type="number"
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
              />
            </div>
            <div>
              <Label>الوحدة</Label>
              <Select
                value={form.unit}
                onValueChange={(v) => setForm({ ...form, unit: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="قطعة">قطعة</SelectItem>
                  <SelectItem value="دستة">دستة</SelectItem>
                  <SelectItem value="كرتونة">كرتونة</SelectItem>
                  <SelectItem value="متر">متر</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>
              حفظ التعديلات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            setItems(items.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
