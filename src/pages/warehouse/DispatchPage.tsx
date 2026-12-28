import { useState, useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Edit, Trash2, Printer, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  loadDispatches,
  saveDispatches,
  DEFAULT_DISPATCHES,
  type DispatchRow,
} from "@/lib/dispatchStorage";
import { DEFAULT_COLUMN_NAME } from "@/lib/warehouses";
import { loadSalesInvoiceRows, saveSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { applySalesInvoiceStock, cogsAmountForLines } from "@/lib/invoiceStockOps";
import { createCogsJournal } from "@/lib/journalEntries";

export default function DispatchPage() {
  const warehouseStructure = useWarehouseStructure();
  const [dispatches, setDispatches] = useState<DispatchRow[]>(() =>
    loadDispatches(DEFAULT_DISPATCHES)
  );
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<DispatchRow | null>(null);
  const [form, setForm] = useState({
    invoice: "",
    items: "",
    warehouseName: "",
    roomName: "",
    bayName: "",
    columnName: "",
    shelfName: "",
    preparedBy: "",
    approvalDate: "",
  });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<DispatchRow | null>(null);

  useEffect(() => {
    saveDispatches(dispatches);
  }, [dispatches]);

  const wh = warehouseStructure.find((w) => w.name === form.warehouseName);
  const room = wh?.rooms.find((r) => r.name === form.roomName);
  const bay = room?.bays.find((b) => b.name === form.bayName);
  const columnObj =
    bay?.columns.find((c) => c.name === form.columnName) ?? bay?.columns[0];

  const openEdit = (row: DispatchRow) => {
    setEditItem(row);
    setForm({
      invoice: row.invoice,
      items: String(row.items),
      warehouseName: row.warehouseName,
      roomName: row.roomName,
      bayName: row.bayName,
      columnName: row.columnName || DEFAULT_COLUMN_NAME,
      shelfName: row.shelfName,
      preparedBy: row.preparedBy,
      approvalDate: row.approvalDate || "",
    });
    setOpen(true);
  };

  const confirmDispatch = (row: DispatchRow) => {
    if (row.status === "completed") {
      toast.info("إذن الصرف معتمد بالفعل");
      return;
    }
    if (!row.invoice?.trim()) {
      toast.error("أدخل رقم فاتورة البيع المرتبطة");
      return;
    }
    const inv = loadSalesInvoiceRows().find(
      (i) => i.id === row.invoice.trim() || i.id.includes(row.invoice.trim())
    );
    if (!inv) {
      toast.error(`فاتورة البيع ${row.invoice} غير موجودة`);
      return;
    }
    let dispensed = 0;
    const stockItems = (inv.invoiceItems || []).map((it) => ({
      ...it,
      warehouseName: row.warehouseName,
      bayName: row.bayName,
      shelfName: row.shelfName,
      columnName: row.columnName,
      roomName: row.roomName,
    }));
    try {
      dispensed = applySalesInvoiceStock({
        invoiceId: inv.id,
        items: stockItems,
        note: `صرف ${row.id}`,
        date: row.date,
      }).deducted;
      if (dispensed > 0) {
        createCogsJournal({
          invoiceId: inv.id,
          amount: cogsAmountForLines(stockItems),
          date: row.date,
          customer: { id: inv.customerId, name: inv.customer },
          statement: `تكلفة بضاعة — إذن صرف ${row.id}`,
        });
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    const allInv = loadSalesInvoiceRows();
    saveSalesInvoiceRows(
      allInv.map((i) => (i.id === inv.id ? { ...i, confirmed: true } : i))
    );
    setDispatches((prev) =>
      prev.map((d) =>
        d.id === row.id
          ? {
              ...d,
              status: "completed",
              approvalDate: d.approvalDate || new Date().toISOString().split("T")[0],
            }
          : d
      )
    );
    toast.success(
      dispensed
        ? `تم اعتماد الصرف وخصم ${dispensed} صنف من المخزون`
        : "تم اعتماد إذن الصرف (بدون حركة مخزون إضافية)"
    );
  };

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "date", label: "تاريخ الإذن" },
    { key: "invoice", label: "رقم الفاتورة" },
    { key: "items", label: "عدد الأصناف" },
    { key: "warehouseName", label: "المخزن" },
    { key: "roomName", label: "غرفة" },
    { key: "bayName", label: "باكية" },
    { key: "columnName", label: "عمود" },
    { key: "shelfName", label: "رف" },
    { key: "preparedBy", label: "تم التجهيز بواسطة" },
    { key: "approvalDate", label: "تاريخ الاعتماد" },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: DispatchRow) => (
        <div className="flex gap-1">
          {row.status !== "completed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-success"
              title="اعتماد الصرف"
              onClick={(e) => {
                e.stopPropagation();
                confirmDispatch(row);
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
            </Button>
          )}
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

  const handleSave = () => {
    if (!form.invoice || !form.preparedBy) {
      toast.error("يرجى ملء رقم الفاتورة ومسؤول التجهيز");
      return;
    }
    if (editItem) {
      setDispatches(
        dispatches.map((d) =>
          d.id === editItem.id
            ? {
                ...d,
                invoice: form.invoice,
                items: Number(form.items) || 0,
                warehouseName: form.warehouseName,
                roomName: form.roomName,
                bayName: form.bayName,
                columnName: form.columnName.trim() || DEFAULT_COLUMN_NAME,
                shelfName: form.shelfName,
                preparedBy: form.preparedBy,
                approvalDate: form.approvalDate,
                status: form.approvalDate ? "completed" : d.status,
              }
            : d
        )
      );
      toast.success("تم تعديل إذن الصرف");
    } else {
      setDispatches([
        {
          id: `DSP-${String(dispatches.length + 1).padStart(3, "0")}`,
          date: new Date().toISOString().split("T")[0],
          invoice: form.invoice,
          items: Number(form.items) || 0,
          warehouseName: form.warehouseName,
          roomName: form.roomName,
          bayName: form.bayName,
          columnName: form.columnName.trim() || DEFAULT_COLUMN_NAME,
          shelfName: form.shelfName,
          preparedBy: form.preparedBy,
          approvalDate: form.approvalDate,
          status: form.approvalDate ? "completed" : "pending",
        },
        ...dispatches,
      ]);
      toast.success("تم إضافة إذن الصرف");
    }
    setOpen(false);
    setEditItem(null);
    resetForm();
  };

  const resetForm = () => {
    const w = warehouseStructure[0];
    const r = w?.rooms[0];
    const b = r?.bays[0];
    const col0 = b?.columns?.[0];
    const s = col0?.slots[0];
    setForm({
      invoice: "",
      items: "",
      warehouseName: w?.name ?? "",
      roomName: r?.name ?? "",
      bayName: b?.name ?? "",
      columnName: col0?.name ?? DEFAULT_COLUMN_NAME,
      shelfName: s?.name ?? "",
      preparedBy: "",
      approvalDate: "",
    });
  };

  const openAdd = () => {
    setEditItem(null);
    resetForm();
    setOpen(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="أذون الصرف"
        subtitle="الفاتورة، الموقع بالمخزن (غرفة / باكية / صف)، التجهيز وتاريخ الاعتماد"
        actionLabel="إذن صرف جديد"
        onAction={openAdd}
        onPrint={() =>
          printTable({ title: "أذون الصرف", columns, data: dispatches })
        }
      />
      <DataTable columns={columns} data={dispatches} />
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
              {editItem ? "تعديل إذن الصرف" : "إذن صرف جديد"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div>
              <Label>رقم الفاتورة</Label>
              <Input
                value={form.invoice}
                onChange={(e) =>
                  setForm({ ...form, invoice: e.target.value })
                }
                placeholder="INV-XXX"
                dir="ltr"
                className="font-mono"
              />
            </div>
            <div>
              <Label>عدد الأصناف</Label>
              <Input
                type="number"
                value={form.items}
                onChange={(e) => setForm({ ...form, items: e.target.value })}
              />
            </div>
            <div>
              <Label>خرجت من (المخزن)</Label>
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
                  {warehouseStructure.map((w) => (
                    <SelectItem key={w.id} value={w.name}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>غرفة</Label>
                <Select
                  value={form.roomName}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      roomName: v,
                      bayName: "",
                      columnName: "",
                      shelfName: "",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {wh?.rooms.map((r) => (
                      <SelectItem key={r.id} value={r.name}>
                        {r.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>باكية</Label>
                <Select
                  value={form.bayName}
                  onValueChange={(v) => {
                    const nb = room?.bays.find((b) => b.name === v);
                    const c0 = nb?.columns?.[0];
                    const s0 = c0?.slots[0];
                    setForm({
                      ...form,
                      bayName: v,
                      columnName: c0?.name ?? DEFAULT_COLUMN_NAME,
                      shelfName: s0?.name ?? "",
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    {room?.bays.map((b) => (
                      <SelectItem key={b.id} value={b.name}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label>عمود</Label>
              <Select
                value={form.columnName}
                onValueChange={(v) => {
                  const c = bay?.columns.find((x) => x.name === v);
                  const s0 = c?.slots[0];
                  setForm({
                    ...form,
                    columnName: v,
                    shelfName: s0?.name ?? "",
                  });
                }}
                disabled={!bay?.columns?.length}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {(bay?.columns ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.name}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>رف</Label>
              <Select
                value={form.shelfName}
                onValueChange={(v) => setForm({ ...form, shelfName: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="—" />
                </SelectTrigger>
                <SelectContent>
                  {(columnObj?.slots ?? []).map((s) => (
                    <SelectItem key={s.id} value={s.name}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>تم التجهيز بواسطة</Label>
              <Input
                value={form.preparedBy}
                onChange={(e) =>
                  setForm({ ...form, preparedBy: e.target.value })
                }
              />
            </div>
            <div>
              <Label>تاريخ الاعتماد</Label>
              <Input
                type="date"
                value={form.approvalDate}
                onChange={(e) =>
                  setForm({ ...form, approvalDate: e.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>
              {editItem ? "حفظ التعديلات" : "إضافة"}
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
            setDispatches(dispatches.filter((item) => item.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
