import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Edit, Trash2, Printer } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import { loadEmployees, DEFAULT_EMPLOYEES } from "@/lib/employeesStorage";
import {
  loadInventory,
  DEFAULT_INVENTORY,
  type InventoryItem,
} from "@/lib/inventoryStorage";
import {
  loadTransfers,
  saveTransfers,
  formatTransferFromTo,
  nextTransferIds,
  type TransferRow,
} from "@/lib/transferStorage";
import { DEFAULT_COLUMN_NAME, effectiveColumnName } from "@/lib/warehouses";
import {
  transferStockBetweenLocations,
  findInventoryBySkuOrName,
  catalogSkuForName,
} from "@/lib/inventorySync";

type LocForm = {
  warehouseName: string;
  roomName: string;
  bayName: string;
  columnName: string;
  shelfName: string;
};

function emptyLoc(): LocForm {
  return { warehouseName: "", roomName: "", bayName: "", columnName: "", shelfName: "" };
}

type ExtraBatchLine = { id: string; itemName: string; qty: string };

function firstColumnName(
  warehouses: ReturnType<typeof useWarehouseStructure>,
  warehouseName: string,
  roomName: string,
  bayName: string
): string {
  const wh = warehouses.find((w) => w.name === warehouseName);
  const room = wh?.rooms.find((r) => r.name === roomName);
  const bay = room?.bays.find((b) => b.name === bayName);
  return bay?.columns[0]?.name ?? DEFAULT_COLUMN_NAME;
}

function useLocSelectors(warehouses: ReturnType<typeof useWarehouseStructure>, loc: LocForm) {
  const wh = warehouses.find((w) => w.name === loc.warehouseName);
  const room = wh?.rooms.find((r) => r.name === loc.roomName);
  const bay = room?.bays.find((b) => b.name === loc.bayName);
  const col = bay?.columns.find((c) => c.name === loc.columnName);
  return {
    wh,
    room,
    bay,
    col,
    roomOptions: wh?.rooms.map((r) => r.name) ?? [],
    bayOptions: room?.bays.map((b) => b.name) ?? [],
    columnOptions: bay?.columns.map((c) => c.name) ?? [],
    shelfOptions: col?.slots.map((s) => s.name) ?? [],
  };
}

export default function TransferPage() {
  const warehouses = useWarehouseStructure();
  const employees = useMemo(() => loadEmployees(DEFAULT_EMPLOYEES), []);
  const [inventory] = useState<InventoryItem[]>(() => loadInventory(DEFAULT_INVENTORY));
  const [transfers, setTransfers] = useState<TransferRow[]>(() => loadTransfers());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<TransferRow | null>(null);
  const [sourceInvId, setSourceInvId] = useState("");
  const [fromLoc, setFromLoc] = useState<LocForm>(emptyLoc());
  const [toLoc, setToLoc] = useState<LocForm>(emptyLoc());
  const [itemName, setItemName] = useState("");
  const [qty, setQty] = useState("");
  const [by, setBy] = useState("");
  const [transferOrderId, setTransferOrderId] = useState("");
  const [handedByEmployeeId, setHandedByEmployeeId] = useState("");
  const [receivedByEmployeeId, setReceivedByEmployeeId] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<TransferRow | null>(null);
  /** أسطر إضافية بنفس المصدر والوجهة وأمر النقل (إضافة فقط) */
  const [extraBatchLines, setExtraBatchLines] = useState<ExtraBatchLine[]>([]);

  useEffect(() => {
    saveTransfers(transfers);
  }, [transfers]);

  const fromSel = useLocSelectors(warehouses, fromLoc);
  const toSel = useLocSelectors(warehouses, toLoc);

  const inventoryOptions = useMemo(
    () =>
      inventory.map((it) => ({
        id: it.id,
        label: `${it.name} — ${it.warehouseName} ← ${it.roomName} ← ${it.bayName} ← ${effectiveColumnName(it)} ← ${it.shelfName}`,
        it,
      })),
    [inventory]
  );

  const onPickSource = (invId: string) => {
    setSourceInvId(invId);
    const row = inventory.find((x) => x.id === invId);
    if (!row) return;
    setItemName(row.name);
    setFromLoc({
      warehouseName: row.warehouseName,
      roomName: row.roomName,
      bayName: row.bayName,
      columnName: effectiveColumnName(row),
      shelfName: row.shelfName,
    });
  };

  const openAdd = () => {
    setEditItem(null);
    setSourceInvId("");
    setItemName("");
    setFromLoc(emptyLoc());
    setToLoc({
      warehouseName: warehouses[0]?.name ?? "",
      roomName: "",
      bayName: "",
      columnName: "",
      shelfName: "",
    });
    setQty("");
    setBy("");
    setTransferOrderId("");
    setHandedByEmployeeId("");
    setReceivedByEmployeeId("");
    setExtraBatchLines([]);
    setOpen(true);
  };

  const openEdit = (row: TransferRow) => {
    setEditItem(row);
    setSourceInvId("");
    setItemName(row.item);
    setFromLoc({
      warehouseName: row.fromWarehouse,
      roomName: row.fromRoom,
      bayName: row.fromBay,
      columnName: row.fromColumn || DEFAULT_COLUMN_NAME,
      shelfName: row.fromShelf,
    });
    setToLoc({
      warehouseName: row.toWarehouse,
      roomName: row.toRoom,
      bayName: row.toBay,
      columnName: row.toColumn || DEFAULT_COLUMN_NAME,
      shelfName: row.toShelf,
    });
    setQty(String(row.qty));
    setBy(row.by);
    setTransferOrderId(row.transferOrderId ?? "");
    setHandedByEmployeeId(row.handedByEmployeeId ?? "");
    setReceivedByEmployeeId(row.receivedByEmployeeId ?? "");
    setExtraBatchLines([]);
    setOpen(true);
  };

  const handleSave = () => {
    const batchSegments =
      editItem != null
        ? [{ item: itemName, qty }]
        : [
            { item: itemName, qty },
            ...extraBatchLines.map((l) => ({ item: l.itemName, qty: l.qty })),
          ];
    const bad = batchSegments.find(
      (s) => !String(s.item).trim() || !(Number(String(s.qty).replace(/,/g, "")) > 0)
    );
    if (bad) {
      toast.error("أدخل اسم كل منتج وكمية صحيحة لكل سطر");
      return;
    }
    if (
      !fromLoc.warehouseName ||
      !toLoc.warehouseName ||
      !fromLoc.roomName ||
      !toLoc.roomName
    ) {
      toast.error("حدد المخزن والغرفة على الأقل في المصدر والوجهة");
      return;
    }
    const hand = employees.find((e) => e.id === handedByEmployeeId);
    const recv = employees.find((e) => e.id === receivedByEmployeeId);
    if (editItem) {
      const q = Number(qty) || 0;
      if (q <= 0) {
        toast.error("كمية غير صحيحة");
        return;
      }
      setTransfers((prev) =>
        prev.map((t) =>
          t.id === editItem.id
            ? {
                ...t,
                item: itemName.trim(),
                qty: q,
                by: by.trim(),
                fromWarehouse: fromLoc.warehouseName,
                fromRoom: fromLoc.roomName,
                fromBay: fromLoc.bayName,
                fromColumn: fromLoc.columnName || undefined,
                fromShelf: fromLoc.shelfName,
                toWarehouse: toLoc.warehouseName,
                toRoom: toLoc.roomName,
                toBay: toLoc.bayName,
                toColumn: toLoc.columnName || undefined,
                toShelf: toLoc.shelfName,
                transferOrderId: transferOrderId.trim() || undefined,
                handedByEmployeeId: handedByEmployeeId || undefined,
                handedByEmployeeName: hand?.name,
                receivedByEmployeeId: receivedByEmployeeId || undefined,
                receivedByEmployeeName: recv?.name,
              }
            : t
        )
      );
      toast.success("تم تعديل عملية النقل");
    } else {
      const ids = nextTransferIds(batchSegments.length, transfers);
      const date = new Date().toISOString().split("T")[0];
      const orderId = transferOrderId.trim() || undefined;
      const newRows: TransferRow[] = batchSegments.map((seg, i) => {
        const inv = findInventoryBySkuOrName(
          sourceInvId ? inventory.find((x) => x.id === sourceInvId)?.productCode : undefined,
          String(seg.item).trim()
        );
        const sku = inv?.productCode || inv?.id || catalogSkuForName(String(seg.item).trim());
        return {
          id: ids[i],
          item: String(seg.item).trim(),
          sku,
          qty: Number(String(seg.qty).replace(/,/g, "")) || 0,
          date,
          by: by.trim(),
          fromWarehouse: fromLoc.warehouseName,
          fromRoom: fromLoc.roomName,
          fromBay: fromLoc.bayName,
          fromColumn: fromLoc.columnName || undefined,
          fromShelf: fromLoc.shelfName,
          toWarehouse: toLoc.warehouseName,
          toRoom: toLoc.roomName,
          toBay: toLoc.bayName,
          toColumn: toLoc.columnName || undefined,
          toShelf: toLoc.shelfName,
          transferOrderId: orderId,
          handedByEmployeeId: handedByEmployeeId || undefined,
          handedByEmployeeName: hand?.name,
          receivedByEmployeeId: receivedByEmployeeId || undefined,
          receivedByEmployeeName: recv?.name,
          permitStatus: "draft" as const,
        };
      });
      // إذن صرف/استلام — لا يُحرَّك المخزون إلا عند التنفيذ
      setTransfers([...newRows, ...transfers]);
      toast.success(
        newRows.length > 1
          ? `تم إنشاء إذن نقل لـ ${newRows.length} منتجات (مسودة) — نفّذ الإذن لصرف واستلام المخزون`
          : "تم إنشاء إذن النقل (مسودة) — اضغط تنفيذ لصرف واستلام المخزون"
      );
    }
    setOpen(false);
    setEditItem(null);
  };

  const executePermit = (row: TransferRow) => {
    if (row.permitStatus === "executed") {
      toast.info("الإذن منفَّذ بالفعل");
      return;
    }
    try {
      const fromWh = warehouses.find((w) => w.name === row.fromWarehouse);
      const toWh = warehouses.find((w) => w.name === row.toWarehouse);
      const sku =
        row.sku ||
        findInventoryBySkuOrName(undefined, row.item)?.productCode ||
        catalogSkuForName(row.item);
      transferStockBetweenLocations({
        sku,
        productName: row.item,
        qty: row.qty,
        refId: row.id,
        date: row.date,
        from: {
          warehouseName: row.fromWarehouse,
          bayName: row.fromBay,
          shelfName: row.fromShelf,
          warehouseId: fromWh?.code,
        },
        to: {
          warehouseName: row.toWarehouse,
          bayName: row.toBay,
          shelfName: row.toShelf,
          warehouseId: toWh?.code,
        },
        note: row.transferOrderId ? `إذن نقل ${row.transferOrderId}` : `إذن نقل ${row.id}`,
      });
      setTransfers((prev) =>
        prev.map((t) => (t.id === row.id ? { ...t, permitStatus: "executed" } : t))
      );
      toast.success("تم تنفيذ إذن الصرف والاستلام وتحديث المخزون");
    } catch (err) {
      toast.error((err as Error).message);
    }
  };

  const tableData = useMemo(
    () =>
      transfers.map((t) => {
        const { from, to } = formatTransferFromTo(t);
        return { ...t, from, to };
      }),
    [transfers]
  );

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "item", label: "المنتج" },
    { key: "from", label: "من (مخزن ← غرفة ← باكية ← رف)" },
    { key: "to", label: "إلى (مخزن ← غرفة ← باكية ← رف)" },
    { key: "qty", label: "الكمية" },
    { key: "date", label: "التاريخ" },
    { key: "by", label: "بواسطة" },
    {
      key: "permitStatus",
      label: "حالة الإذن",
      render: (v: string | undefined) => {
        const s = v || "executed";
        const label =
          s === "draft" ? "مسودة" : s === "approved" ? "معتمد" : s === "executed" ? "منفَّذ" : s;
        return <Badge variant={s === "executed" ? "secondary" : "outline"}>{label}</Badge>;
      },
    },
    {
      key: "handedByEmployeeName",
      label: "سلّم (موظف)",
      render: (v: string) => v || "—",
    },
    {
      key: "receivedByEmployeeName",
      label: "استلم (موظف)",
      render: (v: string) => v || "—",
    },
    {
      key: "transferOrderId",
      label: "رقم أمر النقل",
      render: (v: string) => v || "—",
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: TransferRow & { from: string; to: string }) => (
        <div className="flex gap-1">
          {(row.permitStatus === "draft" || row.permitStatus === "approved") && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-primary"
              onClick={(e) => {
                e.stopPropagation();
                executePermit(row);
              }}
            >
              تنفيذ
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-info"
            onClick={(e) => {
              e.stopPropagation();
              const base = transfers.find((t) => t.id === row.id);
              if (base) openEdit(base);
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
              const base = transfers.find((t) => t.id === row.id);
              if (base) {
                setDeleteItem(base);
                setDeleteOpen(true);
              }
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="نقل البضاعة"
        subtitle="من مخزن إلى مخزن، ومن غرفة إلى غرفة، وباكية إلى باكية، ورف إلى رف — حسب هيكل المخازن في «إدارة المخازن»"
        actionLabel="نقل جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: "نقل البضاعة", columns, data: tableData })}
      />

      <Card className="border-border/80 bg-muted/20">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-2">
          <p>
            اختر رفاً من <strong className="text-foreground">المخزون الحالي</strong> كمصدر (يُملأ موقعه تلقائياً)، ثم حدد{" "}
            <strong className="text-foreground">الوجهة</strong> بالمخزن والغرفة والباكية والرف من القوائم.
          </p>
          <p>
            البضاعة المعروضة حسب الموقع تظهر أيضاً في صفحة <strong className="text-foreground">المخزون</strong> ضمن جدول
            «البضاعة حسب المخزن والغرفة والباكية والرف» وشجرة المواقع.
          </p>
        </CardContent>
      </Card>

      <DataTable columns={columns} data={tableData} />

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) {
            setEditItem(null);
            setExtraBatchLines([]);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل عملية النقل" : "نقل بضاعة بين المواقع"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {!editItem && (
              <div>
                <Label>اختيار صنف من المخزون (مصدر تلقائي)</Label>
                <Select value={sourceInvId || "__manual__"} onValueChange={(v) => (v === "__manual__" ? setSourceInvId("") : onPickSource(v))}>
                  <SelectTrigger>
                    <SelectValue placeholder="— اختياري —" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__manual__">إدخال يدوي للاسم والمصدر</SelectItem>
                    {inventoryOptions.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>اسم الصنف</Label>
              <Input value={itemName} onChange={(e) => setItemName(e.target.value)} />
            </div>

            <p className="text-xs font-medium text-primary">من (المصدر)</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <Label>المخزن</Label>
                <Select
                  value={fromLoc.warehouseName}
                  onValueChange={(v) =>
                    setFromLoc({
                      warehouseName: v,
                      roomName: "",
                      bayName: "",
                      columnName: "",
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="المخزن" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.name}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>الغرفة</Label>
                <Select
                  value={fromLoc.roomName}
                  onValueChange={(v) =>
                    setFromLoc({ ...fromLoc, roomName: v, bayName: "", columnName: "", shelfName: "" })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {fromSel.roomOptions.map((r) => (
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
                  value={fromLoc.bayName}
                  onValueChange={(v) =>
                    setFromLoc({
                      ...fromLoc,
                      bayName: v,
                      columnName: firstColumnName(warehouses, fromLoc.warehouseName, fromLoc.roomName, v),
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {fromSel.bayOptions.map((b) => (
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
                  value={fromLoc.columnName || fromSel.columnOptions[0] || ""}
                  onValueChange={(v) => setFromLoc({ ...fromLoc, columnName: v, shelfName: "" })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {fromSel.columnOptions.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <Label>الرف</Label>
                <Select
                  value={fromLoc.shelfName}
                  onValueChange={(v) => setFromLoc({ ...fromLoc, shelfName: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {fromSel.shelfOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="text-xs font-medium text-primary">إلى (الوجهة)</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <Label>المخزن</Label>
                <Select
                  value={toLoc.warehouseName}
                  onValueChange={(v) =>
                    setToLoc({
                      warehouseName: v,
                      roomName: "",
                      bayName: "",
                      columnName: "",
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="المخزن" />
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.name}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>الغرفة</Label>
                <Select
                  value={toLoc.roomName}
                  onValueChange={(v) =>
                    setToLoc({ ...toLoc, roomName: v, bayName: "", columnName: "", shelfName: "" })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {toSel.roomOptions.map((r) => (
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
                  value={toLoc.bayName}
                  onValueChange={(v) =>
                    setToLoc({
                      ...toLoc,
                      bayName: v,
                      columnName: firstColumnName(warehouses, toLoc.warehouseName, toLoc.roomName, v),
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {toSel.bayOptions.map((b) => (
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
                  value={toLoc.columnName || toSel.columnOptions[0] || ""}
                  onValueChange={(v) => setToLoc({ ...toLoc, columnName: v, shelfName: "" })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {toSel.columnOptions.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2">
                <Label>الرف</Label>
                <Select
                  value={toLoc.shelfName}
                  onValueChange={(v) => setToLoc({ ...toLoc, shelfName: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {toSel.shelfOptions.map((s) => (
                      <SelectItem key={s} value={s}>
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>الكمية</Label>
                <Input type="number" value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
              <div>
                <Label>بواسطة</Label>
                <Input value={by} onChange={(e) => setBy(e.target.value)} />
              </div>
            </div>
            {!editItem && (
              <div className="rounded-lg border border-border/70 bg-muted/15 p-3 space-y-2">
                <p className="text-sm font-medium">بضائع إضافية من نفس المصدر والوجهة</p>
                <p className="text-xs text-muted-foreground">
                  لكل سطر صنف وكمية؛ يُحفظ كحركة منفصلة مع نفس رقم أمر النقل والمواقع (مناسب لدفعة واحدة بعدة أصناف).
                </p>
                {extraBatchLines.map((row) => (
                  <div key={row.id} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-7">
                      <Label className="text-xs">صنف</Label>
                      <Input
                        value={row.itemName}
                        onChange={(e) =>
                          setExtraBatchLines((prev) =>
                            prev.map((x) =>
                              x.id === row.id ? { ...x, itemName: e.target.value } : x
                            )
                          )
                        }
                        placeholder="اسم الصنف"
                      />
                    </div>
                    <div className="col-span-8 sm:col-span-3">
                      <Label className="text-xs">كمية</Label>
                      <Input
                        type="number"
                        min={1}
                        value={row.qty}
                        onChange={(e) =>
                          setExtraBatchLines((prev) =>
                            prev.map((x) =>
                              x.id === row.id ? { ...x, qty: e.target.value } : x
                            )
                          )
                        }
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2 flex justify-end pb-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() =>
                          setExtraBatchLines((prev) => prev.filter((x) => x.id !== row.id))
                        }
                      >
                        حذف
                      </Button>
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExtraBatchLines((prev) => [
                      ...prev,
                      { id: crypto.randomUUID(), itemName: "", qty: "" },
                    ])
                  }
                >
                  + سطر بضاعة آخر
                </Button>
              </div>
            )}
            <div>
              <Label>رقم أمر النقل (اختياري — لربط عدة أسطر)</Label>
              <Input value={transferOrderId} onChange={(e) => setTransferOrderId(e.target.value)} placeholder="مثال: TO-2026-001" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>سلّم الموظف</Label>
                <Select value={handedByEmployeeId || "__none__"} onValueChange={(v) => setHandedByEmployeeId(v === "__none__" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— غير محدد —</SelectItem>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>استلم الموظف</Label>
                <Select value={receivedByEmployeeId || "__none__"} onValueChange={(v) => setReceivedByEmployeeId(v === "__none__" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— غير محدد —</SelectItem>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إنشاء إذن نقل"}</Button>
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
            setTransfers(transfers.filter((t) => t.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
