import { useMemo, useState } from "react";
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
  nextTransferOrderId,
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

  const persistTransfers = (next: TransferRow[]) => {
    setTransfers(next);
    saveTransfers(next);
  };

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
    setTransferOrderId(nextTransferOrderId(loadTransfers()));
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
    if (
      !fromLoc.warehouseName ||
      !toLoc.warehouseName ||
      !fromLoc.roomName ||
      !toLoc.roomName
    ) {
      toast.error("حدد المخزن والغرفة على الأقل في المصدر والوجهة");
      return;
    }
    const locPatch = {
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
    };
    if (editItem) {
      persistTransfers(
        transfers.map((t) =>
          t.id === editItem.id
            ? {
                ...t,
                ...locPatch,
                transferOrderId: transferOrderId.trim() || t.transferOrderId,
              }
            : t
        )
      );
      toast.success("تم تعديل مواقع إذن النقل");
    } else {
      const [id] = nextTransferIds(1, transfers);
      const orderId = transferOrderId.trim() || nextTransferOrderId(transfers);
      const newRow: TransferRow = {
        id,
        item: "",
        sku: "",
        qty: 0,
        date: new Date().toISOString().split("T")[0],
        by: "",
        ...locPatch,
        transferOrderId: orderId,
        permitStatus: "approved",
      };
      persistTransfers([newRow, ...transfers]);
      toast.success(`تم إنشاء إذن النقل ${orderId} — جاهز للاختيار في مهمة نقل مخازن`);
    }
    setOpen(false);
    setEditItem(null);
  };

  const executePermit = (row: TransferRow) => {
    if (row.permitStatus === "executed") {
      toast.info("الإذن منفَّذ بالفعل");
      return;
    }
    if (!String(row.item || "").trim() || !(row.qty > 0)) {
      toast.error("أكمل اسم المنتج والكمية من مهمة نقل مخازن أولاً");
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
      persistTransfers(transfers.map((t) => (t.id === row.id ? { ...t, permitStatus: "executed" } : t)));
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
    {
      key: "transferOrderId",
      label: "كود العملية",
      render: (_: unknown, row: TransferRow) => (
        <span className="font-mono" dir="ltr">
          {row.transferOrderId || row.id}
        </span>
      ),
    },
    { key: "id", label: "رقم الإذن" },
    { key: "from", label: "من (مخزن ← غرفة ← باكية ← رف)" },
    { key: "to", label: "إلى (مخزن ← غرفة ← باكية ← رف)" },
    { key: "date", label: "التاريخ" },
    {
      key: "item",
      label: "التفاصيل",
      render: (_: unknown, row: TransferRow) =>
        String(row.item || "").trim() && row.qty > 0
          ? `${row.item} × ${row.qty}`
          : "تُستكمل من المهمة",
    },
    {
      key: "permitStatus",
      label: "حالة الإذن",
      render: (v: string | undefined, row: TransferRow) => {
        const s = v || "executed";
        const waitingDetails = !String(row.item || "").trim() || !(row.qty > 0);
        const label =
          waitingDetails && s !== "cancelled"
            ? "جاهز للمهمة"
            : s === "draft"
              ? "مسودة"
              : s === "approved"
                ? "معتمد"
                : s === "executed"
                  ? "منفَّذ"
                  : s;
        return <Badge variant={s === "executed" && !waitingDetails ? "secondary" : "outline"}>{label}</Badge>;
      },
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: TransferRow & { from: string; to: string }) => (
        <div className="flex gap-1">
          {(row.permitStatus === "draft" || row.permitStatus === "approved") &&
            String(row.item || "").trim() &&
            row.qty > 0 && (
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
        title="إذن نقل (صرف / استلام)"
        subtitle="هنا بتحدد من وين وإلى وين والكود يتولد تلقائي. اسم المنتج والكمية ومين سلّم/استلم تتكتب في مهمة نقل مخازن."
        actionLabel="إذن نقل جديد"
        onAction={openAdd}
        onPrint={() => printTable({ title: "إذن نقل (صرف / استلام)", columns, data: tableData })}
      />

      <Card className="border-border/80 bg-muted/20">
        <CardContent className="pt-4 text-sm text-muted-foreground space-y-2">
          <p>
            حدّد <strong className="text-foreground">المصدر والوجهة</strong> (مخزن ← غرفة ← باكية ← رف). السيستم يولّد كود{" "}
            <strong className="text-foreground">TO-###</strong>.
          </p>
          <p>
            الأصناف والكميات ومين سلّم ومين استلم تتكمل لما الأدمن يعمل مهمة تصنيفها{" "}
            <strong className="text-foreground">نقل مخازن</strong> ويختار الكود.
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
            <DialogTitle>{editItem ? "تعديل إذن النقل" : "إذن نقل صرف / استلام"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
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

            <div>
              <Label>كود عملية النقل (تلقائي من السيستم)</Label>
              <Input dir="ltr" className="font-mono" value={transferOrderId} readOnly />
              <p className="text-xs text-muted-foreground mt-1">
                الكود يظهر في فورم المهام عند اختيار تصنيف نقل مخازن. هناك تكتب المنتج والكمية ومين سلّم/استلم.
              </p>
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
            persistTransfers(transfers.filter((t) => t.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
