import { useState, useEffect, useMemo, useRef } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Warehouse as WarehouseIcon, Plus, Edit, Trash2, ChevronDown, ChevronLeft,
  MapPin, Box, Layers, Grid3X3, Eye, Columns3, PanelRight,
} from "lucide-react";
import { toast } from "sonner";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  loadWarehouses,
  saveWarehouses,
  notifyWarehousesUpdated,
  generateWarehouseCode,
  type Warehouse,
  type WarehouseRoom,
  type WarehouseBay,
  type WarehouseSlot,
  type BayKind,
  DEFAULT_COLUMN_NAME,
  slotCountInBay,
  effectiveColumnName,
  isSideBay,
  bayKindLabel,
} from "@/lib/warehouses";
import { loadActivityBranches, assignWarehouseBranch, ensureBranchWarehouseSync, saveActivityBranches, branchLabel } from "@/lib/activityBranchesStorage";
import { recomputeWarehouseOccupancy, warehouseEffectiveCapacity } from "@/lib/warehouseOccupancy";
import {
  loadInventory,
  DEFAULT_INVENTORY,
  type InventoryItem,
} from "@/lib/inventoryStorage";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { SearchableSelect } from "@/components/SearchableSelect";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import { filterWarehousesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";

export default function WarehouseManagementPage() {
  const { isAdmin, accessScope } = useAuth();
  // احسب الإشغال عند التحميل حتى لا تبقى النسبة 0 بعد التسكين
  const [warehouses, setWarehouses] = useState<Warehouse[]>(() => {
    ensureBranchWarehouseSync();
    return recomputeWarehouseOccupancy();
  });
  const [activityBranches, setActivityBranches] = useState(() => loadActivityBranches());
  const employees = useMemo(
    () => loadEmployees(DEFAULT_EMPLOYEES).filter((e) => e.status !== "inactive"),
    []
  );
  const [inventoryRows, setInventoryRows] = usePersistentRows<InventoryItem>(
    "erp_inventory_v1",
    DEFAULT_INVENTORY,
  );
  const skipWarehousePersist = useRef(true);

  useEffect(() => {
    setInventoryRows(loadInventory(DEFAULT_INVENTORY));
  }, []);

  useEffect(() => {
    const refresh = () => {
      skipWarehousePersist.current = true;
      setWarehouses(loadWarehouses());
      setInventoryRows(loadInventory(DEFAULT_INVENTORY));
    };
    window.addEventListener("erp-warehouses-updated", refresh);
    return () => window.removeEventListener("erp-warehouses-updated", refresh);
  }, []);

  useEffect(() => {
    const reloadBranches = () => setActivityBranches(loadActivityBranches());
    window.addEventListener("erp-activity-branches-updated", reloadBranches);
    return () => window.removeEventListener("erp-activity-branches-updated", reloadBranches);
  }, []);

  useEffect(() => {
    // تجنّب إعادة حفظ حالة قديمة (used=0) فوق نتيجة recomputed عند أول mount
    if (skipWarehousePersist.current) {
      skipWarehousePersist.current = false;
      return;
    }
    let cancelled = false;
    void Promise.resolve(saveWarehouses(warehouses))
      .then(() => {
        if (!cancelled) notifyWarehousesUpdated();
      })
      .catch((err) => {
        if (!cancelled) toast.error(err instanceof Error ? err.message : "تعذر حفظ هيكل المخازن");
      });
    return () => {
      cancelled = true;
    };
  }, [warehouses]);
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(loadWarehouses().map((w) => w.id))
  );
  const [expandedRooms, setExpandedRooms] = useState<Set<string>>(new Set());
  const [expandedBays, setExpandedBays] = useState<Set<string>>(new Set());

  // Dialogs
  const [whDialog, setWhDialog] = useState(false);
  const [roomDialog, setRoomDialog] = useState(false);
  const [bayDialog, setBayDialog] = useState(false);
  const [columnDialog, setColumnDialog] = useState(false);
  const [slotDialog, setSlotDialog] = useState(false);
  const [editWh, setEditWh] = useState<Warehouse | null>(null);
  const [parentWhId, setParentWhId] = useState("");
  const [parentRoomId, setParentRoomId] = useState("");
  const [parentBayId, setParentBayId] = useState("");
  const [slotTargetColumnId, setSlotTargetColumnId] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    count: "6",
    prefix: "رقم-",
    startFrom: "1",
    type: "number" as "number" | "letter",
  });

  const [whForm, setWhForm] = useState({
    name: "",
    location: "",
    type: "عادي" as Warehouse["type"],
    capacity: "",
    notes: "",
    managerName: "",
    code: "",
    branchId: "",
  });
  const [roomForm, setRoomForm] = useState({ name: "" });
  const [bayForm, setBayForm] = useState({
    name: "",
    bayKind: "bay" as BayKind,
    columnsCount: "1",
    shelvesPerColumn: "0",
  });
  const [columnForm, setColumnForm] = useState({ name: "" });
  const [slotForm, setSlotForm] = useState({ name: "", type: "letter" as "number" | "letter" });

  const [viewWh, setViewWh] = useState<Warehouse | null>(null);
  const [viewRoom, setViewRoom] = useState<{
    warehouseName: string;
    room: WarehouseRoom;
  } | null>(null);
  const [viewBay, setViewBay] = useState<{
    warehouseName: string;
    roomName: string;
    bay: WarehouseBay;
  } | null>(null);
  const [viewShelf, setViewShelf] = useState<{
    warehouseName: string;
    roomName: string;
    bayName: string;
    columnName: string;
    shelf: WarehouseSlot;
  } | null>(null);
  type WarehousePendingDelete =
    | { kind: "warehouse"; whId: string; label: string }
    | { kind: "room"; whId: string; roomId: string; label: string }
    | { kind: "bay"; whId: string; roomId: string; bayId: string; label: string }
    | { kind: "column"; whId: string; roomId: string; bayId: string; columnId: string; label: string }
    | { kind: "slot"; whId: string; roomId: string; bayId: string; columnId: string; slotId: string; label: string };
  const [pendingDelete, setPendingDelete] = useState<WarehousePendingDelete | null>(null);

  const toggle = (set: Set<string>, id: string, setter: (s: Set<string>) => void) => {
    const next = new Set(set);
    next.has(id) ? next.delete(id) : next.add(id);
    setter(next);
  };

  const visibleWarehouses = useMemo(
    () => filterWarehousesByScope(warehouses, accessScope, isAdmin),
    [warehouses, accessScope, isAdmin],
  );
  const canCreateWarehouse = isAdmin || !Array.isArray(accessScope.warehouseIds);
  const totalCapacity = visibleWarehouses.reduce((s, w) => s + warehouseEffectiveCapacity(w), 0);
  const totalUsed = visibleWarehouses.reduce((s, w) => s + w.used, 0);
  const totalRooms = visibleWarehouses.reduce((s, w) => s + w.rooms.length, 0);
  const totalBays = visibleWarehouses.reduce((s, w) => s + w.rooms.reduce((s2, r) => s2 + r.bays.length, 0), 0);

  const genId = (prefix: string) => `${prefix}-${String(Date.now()).slice(-6)}`;

  // Warehouse CRUD
  const openAddWh = () => {
    setEditWh(null);
    setWhForm({
      name: "",
      location: "",
      type: "عادي",
      capacity: "",
      notes: "",
      managerName: "",
      code: "",
      branchId: "",
    });
    setWhDialog(true);
  };
  const openEditWh = (wh: Warehouse) => {
    setEditWh(wh);
    setWhForm({
      name: wh.name,
      location: wh.location,
      type: wh.type,
      capacity: String(wh.capacity),
      notes: wh.notes,
      managerName: wh.managerName ?? "",
      code: wh.code,
      branchId: wh.branchId ?? "",
    });
    setWhDialog(true);
  };
  const saveWh = () => {
    if (!whForm.name) { toast.error("أدخل اسم المخزن"); return; }
    if (!whForm.managerName.trim()) { toast.error("اختر مسؤول المخزن من الموظفين"); return; }
    const year = new Date().getFullYear();
    const code = (whForm.code.trim() || (editWh?.code) || generateWarehouseCode(warehouses, year)).toUpperCase();
    if (warehouses.some((w) => w.code === code && w.id !== editWh?.id)) {
      toast.error("كود المخزن مستخدم بالفعل");
      return;
    }
    const branchId = whForm.branchId || undefined;
    if (editWh) {
      const next = warehouses.map((w) =>
        w.id === editWh.id
          ? {
              ...w,
              name: whForm.name,
              location: whForm.location,
              type: whForm.type,
              capacity: Number(whForm.capacity) || 0,
              notes: whForm.notes,
              managerName: whForm.managerName.trim() || undefined,
              year,
              code,
              branchId,
            }
          : w
      );
      const synced = assignWarehouseBranch(editWh.id, branchId, activityBranches, next);
      setWarehouses(synced.warehouses);
      setActivityBranches(synced.branches);
      toast.success("تم تعديل المخزن ومزامنة فرع النشاط");
    } else {
      const id = genId("WH");
      const created: Warehouse = {
        id,
        code,
        year,
        name: whForm.name,
        location: whForm.location,
        type: whForm.type,
        capacity: Number(whForm.capacity) || 0,
        used: 0,
        rooms: [],
        isActive: true,
        notes: whForm.notes,
        managerName: whForm.managerName.trim() || undefined,
        branchId,
      };
      const next = [...warehouses, created];
      const synced = assignWarehouseBranch(id, branchId, activityBranches, next);
      setWarehouses(synced.warehouses);
      setActivityBranches(synced.branches);
      toast.success("تم إضافة المخزن وربطه بفرع النشاط");
    }
    setWhDialog(false);
  };
  const deleteWh = (id: string) => {
    const synced = assignWarehouseBranch(id, undefined, activityBranches, warehouses);
    const nextWh = synced.warehouses.filter((w) => w.id !== id);
    const nextBr = synced.branches.map((b) => ({
      ...b,
      warehouseIds: b.warehouseIds.filter((wid) => wid !== id),
    }));
    saveWarehouses(nextWh);
    notifyWarehousesUpdated();
    saveActivityBranches(nextBr);
    setWarehouses(nextWh);
    setActivityBranches(nextBr);
    toast.success("تم حذف المخزن");
  };

  // Room CRUD
  const openAddRoom = (whId: string) => { setParentWhId(whId); setRoomForm({ name: "" }); setRoomDialog(true); };
  const saveRoom = () => {
    if (!roomForm.name) { toast.error("أدخل اسم الغرفة"); return; }
    setWarehouses(warehouses.map(w => w.id === parentWhId ? { ...w, rooms: [...w.rooms, { id: genId("R"), name: roomForm.name, bays: [] }] } : w));
    setRoomDialog(false);
    toast.success("تم إضافة الغرفة");
  };
  const deleteRoom = (whId: string, roomId: string) => {
    setWarehouses(warehouses.map(w => w.id === whId ? { ...w, rooms: w.rooms.filter(r => r.id !== roomId) } : w));
    toast.success("تم حذف الغرفة");
  };

  // Bay CRUD
  const openAddBay = (whId: string, roomId: string) => {
    setParentWhId(whId);
    setParentRoomId(roomId);
    setBayForm({ name: "", bayKind: "bay", columnsCount: "1", shelvesPerColumn: "0" });
    setBayDialog(true);
  };
  const saveBay = () => {
    if (!bayForm.name.trim()) {
      toast.error(bayForm.bayKind === "side" ? "أدخل اسم الجانب" : "أدخل اسم الباكية");
      return;
    }
    const bayKind = bayForm.bayKind === "side" ? "side" : "bay";
    let columns: WarehouseBay["columns"] = [];
    if (bayKind === "bay") {
      const colCount = Math.max(1, Math.min(40, Number(bayForm.columnsCount) || 1));
      const shelfCount = Math.max(0, Math.min(120, Number(bayForm.shelvesPerColumn) || 0));
      columns = Array.from({ length: colCount }, (_, ci) => {
        const colName = colCount === 1 ? DEFAULT_COLUMN_NAME : `عمود ${ci + 1}`;
        const slots =
          shelfCount > 0
            ? Array.from({ length: shelfCount }, (_, si) => ({
                id: genId("S"),
                name: String(si + 1),
                type: "number" as const,
              }))
            : [];
        return { id: genId("C"), name: colName, slots };
      });
    }
    setWarehouses(
      warehouses.map((w) =>
        w.id === parentWhId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === parentRoomId
                  ? {
                      ...r,
                      bays: [
                        ...r.bays,
                        {
                          id: genId("B"),
                          name: bayForm.name.trim(),
                          bayKind,
                          columns,
                        },
                      ],
                    }
                  : r
              ),
            }
          : w
      )
    );
    setBayDialog(false);
    toast.success(
      bayKind === "side"
        ? `تم إضافة الجانب «${bayForm.name.trim()}» — التخزين مباشر بدون أعمدة أو رفوف`
        : `تم إضافة الباكية «${bayForm.name.trim()}»`
    );
  };
  const deleteBay = (whId: string, roomId: string, bayId: string) => {
    setWarehouses(warehouses.map(w => w.id === whId ? {
      ...w, rooms: w.rooms.map(r => r.id === roomId ? { ...r, bays: r.bays.filter(b => b.id !== bayId) } : r)
    } : w));
    toast.success("تم حذف الباكية");
  };

  // Column CRUD
  const openAddColumn = (whId: string, roomId: string, bayId: string) => {
    const bay = warehouses
      .find((w) => w.id === whId)
      ?.rooms.find((r) => r.id === roomId)
      ?.bays.find((b) => b.id === bayId);
    if (isSideBay(bay)) {
      toast.error("الجانب للتخزين المباشر — لا يُضاف له أعمدة أو رفوف");
      return;
    }
    setParentWhId(whId);
    setParentRoomId(roomId);
    setParentBayId(bayId);
    setColumnForm({ name: "" });
    setColumnDialog(true);
  };
  const saveColumn = () => {
    const label = columnForm.name.trim() || `عمود ${Date.now().toString(36).slice(-4)}`;
    setWarehouses(
      warehouses.map((w) =>
        w.id === parentWhId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === parentRoomId
                  ? {
                      ...r,
                      bays: r.bays.map((b) =>
                        b.id === parentBayId
                          ? {
                              ...b,
                              columns: [...b.columns, { id: genId("C"), name: label, slots: [] }],
                            }
                          : b
                      ),
                    }
                  : r
              ),
            }
          : w
      )
    );
    setColumnDialog(false);
    toast.success("تمت إضافة العمود");
  };
  const deleteColumn = (whId: string, roomId: string, bayId: string, columnId: string) => {
    setWarehouses(
      warehouses.map((w) =>
        w.id === whId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === roomId
                  ? {
                      ...r,
                      bays: r.bays.map((b) =>
                        b.id === bayId
                          ? { ...b, columns: b.columns.filter((c) => c.id !== columnId) }
                          : b
                      ),
                    }
                  : r
              ),
            }
          : w
      )
    );
    toast.success("تم حذف العمود");
  };

  // Slot CRUD (داخل عمود)
  const openAddSlot = (whId: string, roomId: string, bayId: string, columnId: string) => {
    setParentWhId(whId);
    setParentRoomId(roomId);
    setParentBayId(bayId);
    setSlotTargetColumnId(columnId);
    setSlotForm({ name: "", type: "letter" });
    setSlotDialog(true);
  };
  const saveSlot = () => {
    if (!slotForm.name) {
      toast.error("أدخل رقم أو اسم الرف");
      return;
    }
    setWarehouses(
      warehouses.map((w) =>
        w.id === parentWhId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === parentRoomId
                  ? {
                      ...r,
                      bays: r.bays.map((b) =>
                        b.id === parentBayId
                          ? {
                              ...b,
                              columns: b.columns.map((c) =>
                                c.id === slotTargetColumnId
                                  ? {
                                      ...c,
                                      slots: [
                                        ...c.slots,
                                        { id: genId("S"), name: slotForm.name, type: slotForm.type },
                                      ],
                                    }
                                  : c
                              ),
                            }
                          : b
                      ),
                    }
                  : r
              ),
            }
          : w
      )
    );
    setSlotDialog(false);
    toast.success("تم إضافة الرف");
  };

  const openBulkSlots = (whId: string, roomId: string, bayId: string, columnId: string) => {
    setParentWhId(whId);
    setParentRoomId(roomId);
    setParentBayId(bayId);
    setSlotTargetColumnId(columnId);
    setBulkForm({ count: "6", prefix: "رقم-", startFrom: "1", type: "number" });
    setBulkOpen(true);
  };

  const saveBulkSlots = () => {
    const count = Math.max(1, Math.min(120, Number(bulkForm.count) || 0));
    const start = Math.max(0, Number(bulkForm.startFrom) || 1);
    const prefix = bulkForm.prefix.trim() || "رف-";
    const newSlots: WarehouseSlot[] = [];
    for (let i = 0; i < count; i++) {
      const num = start + i;
      const name =
        bulkForm.type === "letter" && num >= 1 && num <= 26
          ? `${prefix}${String.fromCharCode(64 + num)}`
          : `${prefix}${num}`;
      newSlots.push({ id: genId("S"), name, type: bulkForm.type });
    }
    setWarehouses(
      warehouses.map((w) =>
        w.id === parentWhId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === parentRoomId
                  ? {
                      ...r,
                      bays: r.bays.map((b) =>
                        b.id === parentBayId
                          ? {
                              ...b,
                              columns: b.columns.map((c) =>
                                c.id === slotTargetColumnId
                                  ? { ...c, slots: [...c.slots, ...newSlots] }
                                  : c
                              ),
                            }
                          : b
                      ),
                    }
                  : r
              ),
            }
          : w
      )
    );
    setBulkOpen(false);
    toast.success(`تمت إضافة ${count} رف`);
  };
  const deleteSlot = (whId: string, roomId: string, bayId: string, columnId: string, slotId: string) => {
    setWarehouses(
      warehouses.map((w) =>
        w.id === whId
          ? {
              ...w,
              rooms: w.rooms.map((r) =>
                r.id === roomId
                  ? {
                      ...r,
                      bays: r.bays.map((b) =>
                        b.id === bayId
                          ? {
                              ...b,
                              columns: b.columns.map((c) =>
                                c.id === columnId
                                  ? { ...c, slots: c.slots.filter((s) => s.id !== slotId) }
                                  : c
                              ),
                            }
                          : b
                      ),
                    }
                  : r
              ),
            }
          : w
      )
    );
    toast.success("تم حذف الرف");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة المخازن"
        subtitle="مخزن ← غرفة ← باكية (أعمدة ورفوف) أو جانب (تخزين مباشر) — كروت عريضة واضحة"
        actionLabel={canCreateWarehouse ? "مخزن جديد" : undefined}
        onAction={canCreateWarehouse ? openAddWh : undefined}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard title="عدد المخازن" value={String(visibleWarehouses.length)} icon={WarehouseIcon} iconColor="bg-primary/10 text-primary" />
        <StatCard title="إجمالي الغرف" value={String(totalRooms)} icon={Layers} iconColor="bg-info/10 text-info" />
        <StatCard title="إجمالي الباكيات" value={String(totalBays)} icon={Grid3X3} iconColor="bg-success/10 text-success" />
        <StatCard title="نسبة الإشغال" value={`${totalCapacity > 0 ? Math.round((totalUsed / totalCapacity) * 100) : 0}%`} icon={Box} iconColor="bg-warning/10 text-warning" />
      </div>

      <div className="flex flex-col gap-8">
        {visibleWarehouses.map((wh) => (
          <Card key={wh.id} className="w-full overflow-hidden shadow-md border-2">
            <CardHeader
              className="p-5 cursor-pointer hover:bg-muted/40 transition-colors bg-gradient-to-l from-primary/5 to-transparent"
              onClick={() => toggle(expanded, wh.id, setExpanded)}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {expanded.has(wh.id) ? <ChevronDown className="h-6 w-6 text-muted-foreground shrink-0 mt-1" /> : <ChevronLeft className="h-6 w-6 text-muted-foreground shrink-0 mt-1" />}
                  <WarehouseIcon className="h-8 w-8 text-primary shrink-0" />
                  <div className="min-w-0 flex-1">
                    <CardTitle className="text-xl font-bold leading-tight truncate" title={wh.name}>
                      {wh.name}
                    </CardTitle>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground truncate max-w-full" title={wh.location || undefined}>
                        {wh.location}
                      </span>
                      <Badge variant="default" className="font-mono">{wh.code}</Badge>
                      <Badge variant="secondary">{wh.type}</Badge>
                      <Badge variant="outline">{wh.rooms.length} غرفة</Badge>
                      <Badge className="bg-sky-600 text-white hover:bg-sky-600 border-0">
                        {wh.branchId ? branchLabel(wh.branchId) : "بدون فرع"}
                      </Badge>
                    </div>
                    {wh.managerName ? (
                      <p className="text-xs text-muted-foreground mt-1">مدير المخزن: <span className="font-medium text-foreground">{wh.managerName}</span></p>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:items-end" onClick={(e) => e.stopPropagation()}>
                  <div className="w-full sm:w-40">
                    <div className="text-xs text-muted-foreground mb-1">الإشغال: {wh.used} / {warehouseEffectiveCapacity(wh)}</div>
                    <Progress value={warehouseEffectiveCapacity(wh) > 0 ? (wh.used / warehouseEffectiveCapacity(wh)) * 100 : 0} className="h-2.5" />
                  </div>
                  <div className="flex gap-1 justify-end">
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => setViewWh(wh)}><Eye className="h-4 w-4" /></Button>
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEditWh(wh)}><Edit className="h-4 w-4" /></Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 text-destructive"
                      onClick={() =>
                        setPendingDelete({ kind: "warehouse", whId: wh.id, label: wh.name })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardHeader>

            {expanded.has(wh.id) && (
              <CardContent className="p-4 pt-2 border-t border-border space-y-4">
                <Button variant="default" size="lg" className="w-full sm:w-auto h-11 text-base" onClick={() => openAddRoom(wh.id)}>
                  <Plus className="h-4 w-4 ml-2" /> إضافة غرفة
                </Button>

                <div className="flex flex-col gap-4 w-full">
                  {wh.rooms.map((room) => {
                    const bayCount = room.bays.filter((b) => !isSideBay(b)).length;
                    const sideCount = room.bays.filter((b) => isSideBay(b)).length;
                    return (
                    <div key={room.id} className="w-full rounded-xl border-2 border-border bg-card shadow-sm overflow-hidden">
                      <div
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 cursor-pointer hover:bg-muted/30 transition-colors"
                        onClick={() => toggle(expandedRooms, room.id, setExpandedRooms)}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {expandedRooms.has(room.id) ? <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" /> : <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />}
                          <div className="h-10 w-10 rounded-lg bg-sky-600/10 flex items-center justify-center shrink-0">
                            <Layers className="h-5 w-5 text-sky-700" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-lg leading-tight break-words" title={room.name}>{room.name}</p>
                            <div className="flex flex-wrap gap-2 mt-1.5">
                              <Badge variant="outline">{room.bays.length} موقع تخزين</Badge>
                              {bayCount > 0 ? <Badge variant="secondary">{bayCount} باكية</Badge> : null}
                              {sideCount > 0 ? <Badge className="bg-amber-600 text-white border-0 hover:bg-amber-600">{sideCount} جانب</Badge> : null}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <Button variant="outline" size="sm" className="h-9 gap-1" onClick={() => setViewRoom({ warehouseName: wh.name, room })}>
                            <Eye className="h-4 w-4" /> عرض
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-destructive"
                            onClick={() =>
                              setPendingDelete({
                                kind: "room",
                                whId: wh.id,
                                roomId: room.id,
                                label: room.name,
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      {expandedRooms.has(room.id) && (
                        <div className="space-y-3 px-5 pb-5 pt-1 border-t bg-muted/10">
                          <Button variant="secondary" className="w-full sm:w-auto h-10" onClick={() => openAddBay(wh.id, room.id)}>
                            <Plus className="h-4 w-4 ml-2" /> إضافة باكية أو جانب
                          </Button>

                          <div className="flex flex-col gap-3 w-full">
                            {room.bays.map((bay) => {
                              const side = isSideBay(bay);
                              return (
                              <div key={bay.id} className={`w-full rounded-xl border-2 bg-background p-4 space-y-3 ${side ? "border-amber-500/40" : "border-border"}`}>
                                <div
                                  className="flex flex-wrap items-start justify-between gap-3 cursor-pointer"
                                  onClick={() => toggle(expandedBays, bay.id, setExpandedBays)}
                                >
                                  <div className="flex min-w-0 flex-1 items-start gap-3">
                                    {expandedBays.has(bay.id) ? <ChevronDown className="h-5 w-5 shrink-0 mt-1 text-muted-foreground" /> : <ChevronLeft className="h-5 w-5 shrink-0 mt-1 text-muted-foreground" />}
                                    <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${side ? "bg-amber-500/15" : "bg-emerald-600/10"}`}>
                                      {side ? <PanelRight className="h-5 w-5 text-amber-700" /> : <Columns3 className="h-5 w-5 text-emerald-700" />}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-base leading-snug break-words" title={bay.name}>{bay.name}</span>
                                        <Badge className={side ? "bg-amber-600 text-white border-0" : "bg-emerald-700 text-white border-0"}>
                                          {bayKindLabel(bay.bayKind)}
                                        </Badge>
                                      </div>
                                      <p className="text-sm text-muted-foreground">
                                        {side
                                          ? "تخزين مباشر داخل الجانب — بدون أعمدة أو رفوف"
                                          : `${bay.columns.length} عمود · ${slotCountInBay(bay)} رف`}
                                      </p>
                                      <p className="text-xs text-muted-foreground font-mono" dir="ltr">
                                        {wh.name} ← {room.name} ← {bay.name}
                                        {!side ? " ← أعمدة/رفوف" : " ← جانب"}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-9 gap-1"
                                      onClick={() =>
                                        setViewBay({
                                          warehouseName: wh.name,
                                          roomName: room.name,
                                          bay,
                                        })
                                      }
                                    >
                                      <Eye className="h-4 w-4" /> عرض
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="icon"
                                      className="h-9 w-9 text-destructive"
                                      onClick={() =>
                                        setPendingDelete({
                                          kind: "bay",
                                          whId: wh.id,
                                          roomId: room.id,
                                          bayId: bay.id,
                                          label: bay.name,
                                        })
                                      }
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>

                                {expandedBays.has(bay.id) && (
                                  <div className="space-y-3 pt-2 border-t">
                                    {side ? (
                                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm space-y-1">
                                        <p className="font-semibold text-amber-900 dark:text-amber-200">جانب — تخزين مباشر</p>
                                        <p className="text-muted-foreground">
                                          البضاعة تُسكَّن داخل هذا الجانب مباشرة من التسكين وفواتير الشراء بدون اختيار عمود أو رف.
                                        </p>
                                      </div>
                                    ) : (
                                      <>
                                    <Button variant="secondary" size="sm" className="h-9 w-full sm:w-auto" onClick={() => openAddColumn(wh.id, room.id, bay.id)}>
                                      <Plus className="h-3 w-3 ml-1" /> عمود جديد
                                    </Button>
                                    {bay.columns.map((col) => (
                                      <div key={col.id} className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div>
                                            <span className="text-sm font-bold">{col.name}</span>
                                            <span className="text-xs text-muted-foreground mr-2"> · {col.slots.length} رف</span>
                                          </div>
                                          <div className="flex flex-wrap gap-1">
                                            <Button variant="outline" size="sm" className="h-8" onClick={() => openAddSlot(wh.id, room.id, bay.id, col.id)}>
                                              <Plus className="h-3 w-3 ml-1" /> رف
                                            </Button>
                                            <Button variant="outline" size="sm" className="h-8" onClick={() => openBulkSlots(wh.id, room.id, bay.id, col.id)}>
                                              <Grid3X3 className="h-3 w-3 ml-1" /> رفوف مرقمة
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="icon"
                                              className="h-8 w-8 text-destructive"
                                              disabled={col.slots.length > 0}
                                              title={col.slots.length > 0 ? "احذف الرفوف أولاً" : "حذف العمود"}
                                              onClick={() =>
                                                col.slots.length === 0
                                                  ? setPendingDelete({
                                                      kind: "column",
                                                      whId: wh.id,
                                                      roomId: room.id,
                                                      bayId: bay.id,
                                                      columnId: col.id,
                                                      label: col.name,
                                                    })
                                                  : undefined
                                              }
                                            >
                                              <Trash2 className="h-3 w-3" />
                                            </Button>
                                          </div>
                                        </div>
                                        <div className="grid w-full min-w-0 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
                                          {col.slots.map((slot) => (
                                            <div
                                              key={slot.id}
                                              title={`${wh.name} ← ${room.name} ← ${bay.name} ← ${col.name} ← رف ${slot.name}`}
                                              className="relative isolate flex min-h-[5rem] flex-col items-center justify-center rounded-lg border-2 bg-background p-3 pt-8 pb-3 text-center group/slot hover:border-primary/40"
                                            >
                                              <Box className="h-4 w-4 shrink-0 text-muted-foreground mb-1" />
                                              <span className="w-full truncate font-mono text-sm font-bold" title={slot.name}>
                                                رف {slot.name}
                                              </span>
                                              <Badge variant="outline" className="mt-1 text-[10px]">
                                                {slot.type === "number" ? "رقم" : "حرف"}
                                              </Badge>
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                className="absolute top-1 start-1 z-10 h-6 w-6 shrink-0 opacity-0 group-hover/slot:opacity-100 text-destructive"
                                                onClick={() =>
                                                  setPendingDelete({
                                                    kind: "slot",
                                                    whId: wh.id,
                                                    roomId: room.id,
                                                    bayId: bay.id,
                                                    columnId: col.id,
                                                    slotId: slot.id,
                                                    label: slot.name,
                                                  })
                                                }
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </Button>
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                className="absolute top-1 end-1 z-10 h-6 w-6 shrink-0 opacity-0 group-hover/slot:opacity-100"
                                                onClick={() =>
                                                  setViewShelf({
                                                    warehouseName: wh.name,
                                                    roomName: room.name,
                                                    bayName: bay.name,
                                                    columnName: col.name,
                                                    shelf: slot,
                                                  })
                                                }
                                              >
                                                <Eye className="h-3 w-3" />
                                              </Button>
                                            </div>
                                          ))}
                                        </div>
                                        {col.slots.length === 0 && (
                                          <p className="text-xs text-muted-foreground text-center py-1">لا رفوف في هذا العمود — أضف رفاً أو رفوف مرقمة</p>
                                        )}
                                      </div>
                                    ))}
                                    {bay.columns.length === 0 && (
                                      <p className="text-sm text-muted-foreground text-center py-2 rounded-lg border border-dashed">لا أعمدة بعد — أضف عموداً ثم رفوفاً</p>
                                    )}
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                              );
                            })}
                          </div>
                          {room.bays.length === 0 && (
                            <p className="text-sm text-muted-foreground rounded-lg border border-dashed px-4 py-6 text-center">
                              لا توجد باكيات أو جوانب — أضف باكية (رفوف) أو جانب (تخزين مباشر)
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
                {wh.rooms.length === 0 && <p className="text-muted-foreground text-center py-6">لا توجد غرف — ابدأ بإضافة غرفة</p>}
              </CardContent>
            )}
          </Card>
        ))}
      </div>

      {/* Warehouse Dialog */}
      <Dialog open={whDialog} onOpenChange={setWhDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{editWh ? "تعديل مخزن" : "مخزن جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>كود المخزن</Label>
                <Input
                  dir="ltr"
                  className="font-mono"
                  value={whForm.code}
                  onChange={(e) => setWhForm({ ...whForm, code: e.target.value })}
                  placeholder="يدوي أو يُولَّد تلقائياً"
                />
              </div>
              <div>
                <Label>تابع لفرع النشاط</Label>
                <Select
                  value={whForm.branchId || "none"}
                  onValueChange={(v) => setWhForm({ ...whForm, branchId: v === "none" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="اختر الفرع…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">— بدون فرع</SelectItem>
                    {activityBranches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.code} — {b.name} ({b.warehouseIds?.length || 0} مخزن)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>اسم المخزن</Label><Input value={whForm.name} onChange={e => setWhForm({ ...whForm, name: e.target.value })} /></div>
            <div>
              <Label>مسؤول المخزن</Label>
              <SearchableSelect
                options={[
                  ...(whForm.managerName &&
                  !employees.some((e) => e.name === whForm.managerName)
                    ? [{ value: whForm.managerName, label: whForm.managerName, hint: "محفوظ سابقاً" }]
                    : []),
                  ...employees.map((e) => ({
                    value: e.name,
                    label: e.name,
                    hint: [e.position, e.department].filter(Boolean).join(" · "),
                  })),
                ]}
                value={whForm.managerName}
                onChange={(managerName) => setWhForm({ ...whForm, managerName })}
                placeholder="اختر الموظف المسؤول عن المخزن..."
                emptyText="لا يوجد موظفين"
              />
              <p className="mt-1 text-xs text-muted-foreground">يظهر تلقائي في إذن الفاتورة عند اختيار هذا المخزن</p>
            </div>
            <div><Label>الموقع</Label><Input value={whForm.location} onChange={e => setWhForm({ ...whForm, location: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>النوع</Label>
                <Select value={whForm.type} onValueChange={v => setWhForm({ ...whForm, type: v as Warehouse["type"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="عادي">عادي</SelectItem>
                    <SelectItem value="تبريد">تبريد</SelectItem>
                    <SelectItem value="خارجي">خارجي</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>السعة</Label><Input type="number" value={whForm.capacity} onChange={e => setWhForm({ ...whForm, capacity: e.target.value })} /></div>
            </div>
            <div><Label>ملاحظات</Label><Textarea value={whForm.notes} onChange={e => setWhForm({ ...whForm, notes: e.target.value })} rows={2} /></div>
          </div>
          <DialogFooter><Button onClick={saveWh}>{editWh ? "حفظ" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Room Dialog */}
      <Dialog open={roomDialog} onOpenChange={setRoomDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إضافة غرفة</DialogTitle></DialogHeader>
          <div className="py-2"><Label>اسم الغرفة</Label><Input value={roomForm.name} onChange={e => setRoomForm({ name: e.target.value })} placeholder="مثال: غرفة الاسكوترات" /></div>
          <DialogFooter><Button onClick={saveRoom}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bay / Side Dialog */}
      <Dialog open={bayDialog} onOpenChange={setBayDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة باكية أو جانب</DialogTitle>
          </DialogHeader>
          <div className="py-2 space-y-4">
            <div>
              <Label>نوع التخزين</Label>
              <div className="grid grid-cols-2 gap-2 mt-1.5">
                <button
                  type="button"
                  onClick={() => setBayForm({ ...bayForm, bayKind: "bay" })}
                  className={`rounded-lg border-2 p-3 text-right transition-colors ${
                    bayForm.bayKind === "bay"
                      ? "border-emerald-600 bg-emerald-600/10"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <Columns3 className="h-5 w-5 text-emerald-700 mb-1" />
                  <div className="font-bold text-sm">باكية</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">أعمدة ورفوف</div>
                </button>
                <button
                  type="button"
                  onClick={() => setBayForm({ ...bayForm, bayKind: "side" })}
                  className={`rounded-lg border-2 p-3 text-right transition-colors ${
                    bayForm.bayKind === "side"
                      ? "border-amber-600 bg-amber-600/10"
                      : "border-border hover:bg-muted/40"
                  }`}
                >
                  <PanelRight className="h-5 w-5 text-amber-700 mb-1" />
                  <div className="font-bold text-sm">جانب</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">تخزين مباشر</div>
                </button>
              </div>
            </div>
            <div>
              <Label>{bayForm.bayKind === "side" ? "اسم الجانب" : "اسم الباكية"}</Label>
              <Input
                value={bayForm.name}
                onChange={(e) => setBayForm({ ...bayForm, name: e.target.value })}
                placeholder={bayForm.bayKind === "side" ? "مثال: جانب اليسار" : "مثال: باكية A"}
              />
            </div>
            {bayForm.bayKind === "bay" ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>عدد الأعمدة</Label>
                    <Input
                      type="number"
                      min={1}
                      max={40}
                      value={bayForm.columnsCount}
                      onChange={(e) => setBayForm({ ...bayForm, columnsCount: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>رفوف لكل عمود</Label>
                    <Input
                      type="number"
                      min={0}
                      max={120}
                      value={bayForm.shelvesPerColumn}
                      onChange={(e) => setBayForm({ ...bayForm, shelvesPerColumn: e.target.value })}
                      placeholder="0 = بدون رفوف الآن"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  الباكية تحتوي أعمدة ورفوف — يمكن إضافة الرفوف لاحقاً.
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                الجانب للتخزين المباشر: بدون أعمدة أو رفوف. عند التسكين أو فاتورة الشراء تُختار الغرفة ثم هذا الجانب فقط.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={saveBay}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={columnDialog} onOpenChange={setColumnDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>عمود جديد داخل الباكية</DialogTitle></DialogHeader>
          <div className="py-2 space-y-2">
            <Label>اسم العمود</Label>
            <Input
              value={columnForm.name}
              onChange={(e) => setColumnForm({ name: e.target.value })}
              placeholder={`مثال: عمود 2`}
            />
            <p className="text-xs text-muted-foreground">بعدها أضف الرفوف داخل هذا العمود.</p>
          </div>
          <DialogFooter><Button onClick={saveColumn}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk numbered shelves */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إنشاء رفوف مرقمة داخل الباكية</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>عدد الرفوف</Label><Input type="number" min={1} max={120} value={bulkForm.count} onChange={e => setBulkForm({ ...bulkForm, count: e.target.value })} /></div>
            <div><Label>بادئة الاسم (قبل الرقم)</Label><Input value={bulkForm.prefix} onChange={e => setBulkForm({ ...bulkForm, prefix: e.target.value })} placeholder="مثال: رف- أو R" /></div>
            <div><Label>ابدأ الترقيم من</Label><Input type="number" min={1} value={bulkForm.startFrom} onChange={e => setBulkForm({ ...bulkForm, startFrom: e.target.value })} /></div>
            <div>
              <Label>نوع الترقيم</Label>
              <Select value={bulkForm.type} onValueChange={v => setBulkForm({ ...bulkForm, type: v as "number" | "letter" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="number">أرقام (1، 2، 3…)</SelectItem>
                  <SelectItem value="letter">حروف عند الإمكان (A، B… ثم يكمل أرقاماً)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={saveBulkSlots}>إنشاء</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Slot Dialog */}
      <Dialog open={slotDialog} onOpenChange={setSlotDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>إضافة رف</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>رقم أو اسم الرف</Label><Input value={slotForm.name} onChange={e => setSlotForm({ ...slotForm, name: e.target.value })} placeholder="مثال: 12 أو A-01" /></div>
            <div>
              <Label>نوع الترقيم</Label>
              <Select value={slotForm.type} onValueChange={v => setSlotForm({ ...slotForm, type: v as "number" | "letter" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="letter">حروف (A, B, C)</SelectItem>
                  <SelectItem value="number">أرقام (1, 2, 3)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter><Button onClick={saveSlot}>إضافة</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Warehouse Dialog */}
      <Dialog open={!!viewWh} onOpenChange={() => setViewWh(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل المخزن - {viewWh?.name}</DialogTitle></DialogHeader>
          {viewWh && (
            <div className="space-y-3 py-2">
              {(() => {
                const allInWarehouse = inventoryRows.filter(
                  (i) => i.warehouseName === viewWh.name
                );
                const roomGoods = viewWh.rooms.map((room) => {
                  const rows = allInWarehouse.filter((i) => i.roomName === room.name);
                  const qty = rows.reduce((s, r) => s + r.qty, 0);
                  return {
                    roomName: room.name,
                    items: rows.length,
                    qty,
                    names: rows.map((r) => r.name),
                  };
                });
                const whQty = allInWarehouse.reduce((s, r) => s + r.qty, 0);
                return (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                    <p className="text-sm font-semibold">البضاعة داخل المخزن بالكامل</p>
                    <p className="text-xs text-muted-foreground">
                      إجمالي الأصناف المسجلة: {allInWarehouse.length} — إجمالي الكمية: {whQty}
                    </p>
                    <div className="space-y-2 pt-1">
                      {roomGoods.map((rg) => (
                        <div key={rg.roomName} className="rounded-md border border-border/60 bg-background p-2">
                          <p className="text-sm font-medium">
                            {rg.roomName} <span className="text-muted-foreground">({rg.items} صنف / {rg.qty} كمية)</span>
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {rg.names.length ? rg.names.join("، ") : "لا توجد بضاعة مسجلة في هذه الغرفة"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {[
                { label: "معرّف المخزن", value: viewWh.id },
                { label: "كود المخزن", value: viewWh.code },
                { label: "فرع النشاط", value: branchLabel(viewWh.branchId) },
                { label: "سنة الكود", value: String(viewWh.year) },
                { label: "الاسم", value: viewWh.name },
                { label: "الموقع", value: viewWh.location },
                { label: "النوع", value: viewWh.type },
                { label: "السعة", value: `${viewWh.capacity} وحدة` },
                { label: "المستخدم", value: `${viewWh.used} وحدة (${viewWh.capacity > 0 ? Math.round((viewWh.used / viewWh.capacity) * 100) : 0}%)` },
                { label: "عدد الغرف", value: String(viewWh.rooms.length) },
                { label: "عدد الباكيات", value: String(viewWh.rooms.reduce((s, r) => s + r.bays.length, 0)) },
                { label: "عدد الرفوف", value: String(viewWh.rooms.reduce((s, r) => s + r.bays.reduce((s2, b) => s2 + slotCountInBay(b), 0), 0)) },
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border/50 pb-2">
                  <span className="text-sm text-muted-foreground">{r.label}</span>
                  <span className="text-sm font-medium">{r.value}</span>
                </div>
              ))}
              {viewWh.notes && (
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">ملاحظات</span>
                  <span className="text-sm">{viewWh.notes}</span>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewRoom} onOpenChange={() => setViewRoom(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>تفاصيل الغرفة - {viewRoom?.room.name}</DialogTitle>
          </DialogHeader>
          {viewRoom && (
            <div className="space-y-3 py-2">
              {(() => {
                const rows = inventoryRows.filter(
                  (i) =>
                    i.warehouseName === viewRoom.warehouseName &&
                    i.roomName === viewRoom.room.name
                );
                const qty = rows.reduce((s, r) => s + r.qty, 0);
                return (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <p className="text-sm font-semibold">البضاعة داخل الغرفة</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      إجمالي الأصناف: {rows.length} — إجمالي الكمية: {qty}
                    </p>
                    <div className="mt-2 max-h-48 overflow-y-auto rounded-md border border-border/60 bg-background p-2 space-y-1.5">
                      {rows.length ? rows.map((r) => (
                        <div key={r.id} className="rounded border border-border/50 bg-muted/20 px-2 py-1 text-xs">
                          <span className="font-medium">{r.name}</span>
                          <span className="text-muted-foreground"> — {r.qty} {r.unit}</span>
                        </div>
                      )) : (
                        <p className="text-xs text-muted-foreground">لا توجد بضاعة مسجلة في هذه الغرفة</p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewBay} onOpenChange={() => setViewBay(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              تفاصيل {viewBay ? bayKindLabel(viewBay.bay.bayKind) : "الموقع"} - {viewBay?.bay.name}
            </DialogTitle>
          </DialogHeader>
          {viewBay && (
            <div className="space-y-3 py-2">
              {(() => {
                const side = isSideBay(viewBay.bay);
                const rows = inventoryRows.filter(
                  (i) =>
                    i.warehouseName === viewBay.warehouseName &&
                    i.roomName === viewBay.roomName &&
                    i.bayName === viewBay.bay.name
                );
                const qty = rows.reduce((s, r) => s + r.qty, 0);
                return (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <p className="text-sm font-semibold">
                      البضاعة داخل {side ? "الجانب" : "الباكية"}
                    </p>
                    {side ? (
                      <p className="text-xs text-amber-800 mt-1">تخزين مباشر — بدون أعمدة أو رفوف</p>
                    ) : null}
                    <p className="text-xs text-muted-foreground mt-1">
                      إجمالي الأصناف: {rows.length} — إجمالي الكمية: {qty}
                    </p>
                    <div className="mt-2 max-h-[420px] overflow-y-auto rounded-md border border-border/60 bg-background p-2 space-y-1.5">
                      {rows.length ? rows.map((r) => (
                        <div key={r.id} className="rounded border border-border/50 bg-muted/20 px-2 py-1 text-xs">
                          <span className="font-medium">{r.name}</span>
                          <span className="text-muted-foreground"> — {r.qty} {r.unit}</span>
                        </div>
                      )) : (
                        <p className="text-xs text-muted-foreground">
                          لا توجد بضاعة مسجلة في هذا {side ? "الجانب" : "الباكية"}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewShelf} onOpenChange={() => setViewShelf(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              تفاصيل الرف - {viewShelf?.columnName ? `${viewShelf.columnName} ← ` : ""}
              {viewShelf?.shelf.name}
            </DialogTitle>
          </DialogHeader>
          {viewShelf && (
            <div className="space-y-3 py-2">
              {(() => {
                const rows = inventoryRows.filter(
                  (i) =>
                    i.warehouseName === viewShelf.warehouseName &&
                    i.roomName === viewShelf.roomName &&
                    i.bayName === viewShelf.bayName &&
                    i.shelfName === viewShelf.shelf.name &&
                    effectiveColumnName(i) === viewShelf.columnName
                );
                const qty = rows.reduce((s, r) => s + r.qty, 0);
                return (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
                    <p className="text-sm font-semibold">البضاعة داخل الرف</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      إجمالي الأصناف: {rows.length} — إجمالي الكمية: {qty}
                    </p>
                    <div className="mt-2 max-h-[480px] overflow-y-auto rounded-md border border-border/60 bg-background p-2 space-y-1.5">
                      {rows.length ? rows.map((r) => (
                        <div key={r.id} className="rounded border border-border/50 bg-muted/20 px-2 py-1 text-xs">
                          <span className="font-medium">{r.name}</span>
                          <span className="text-muted-foreground"> — {r.qty} {r.unit}</span>
                        </div>
                      )) : (
                        <p className="text-xs text-muted-foreground">لا توجد بضاعة مسجلة في هذا الرف</p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(o) => {
          if (!o) setPendingDelete(null);
        }}
        title="تأكيد الحذف"
        description={
          pendingDelete
            ? pendingDelete.kind === "warehouse"
              ? `هل تريد حذف المخزن «${pendingDelete.label}» وكل الغرف والباكيات والرفوف بداخله؟`
              : pendingDelete.kind === "room"
                ? `هل تريد حذف الغرفة «${pendingDelete.label}» وكل الباكيات والرفوف بداخلها؟`
                : pendingDelete.kind === "bay"
                  ? `هل تريد حذف الباكية «${pendingDelete.label}» وكل الأعمدة والرفوف بداخلها؟`
                  : pendingDelete.kind === "column"
                    ? `هل تريد حذف العمود «${pendingDelete.label}»؟`
                    : `هل تريد حذف الرف «${pendingDelete.label}»؟`
            : ""
        }
        onConfirm={() => {
          if (!pendingDelete) return;
          const p = pendingDelete;
          if (p.kind === "warehouse") deleteWh(p.whId);
          else if (p.kind === "room") deleteRoom(p.whId, p.roomId);
          else if (p.kind === "bay") deleteBay(p.whId, p.roomId, p.bayId);
          else if (p.kind === "column") deleteColumn(p.whId, p.roomId, p.bayId, p.columnId);
          else deleteSlot(p.whId, p.roomId, p.bayId, p.columnId, p.slotId);
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
