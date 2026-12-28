import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
import { Edit, Trash2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  loadGoodsReceipts,
  saveGoodsReceipts,
  nextGoodsReceiptId,
  previouslyReceivedByLine,
  splitEmployeeNames,
  buildLinesFromVoucher,
  syncGoodsReceiptsFromConfirmedVouchers,
  type GoodsReceiptLine,
  type GoodsReceiptRow,
} from "@/lib/goodsReceiptsStorage";
import { loadReceipts, DEFAULT_RECEIPTS } from "@/lib/receiptsStorage";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { applyGoodsReceiptStock } from "@/lib/invoiceStockOps";
import { createGoodsReceiptJournal } from "@/lib/journalEntries";
import { useAuth } from "@/hooks/useAuth";
import { useWarehouseStructure } from "@/hooks/useWarehouseStructure";

function lineSum(line: GoodsReceiptLine): number {
  return line.allocations.reduce((s, a) => s + (Number(a.qty) || 0), 0);
}

function confirmedVouchers() {
  return loadReceipts(DEFAULT_RECEIPTS).filter((v) => v.status === "completed");
}

function mergeLines(
  employees: string[],
  nextLines: GoodsReceiptLine[],
  prevLines: GoodsReceiptLine[]
): GoodsReceiptLine[] {
  return nextLines.map((line) => {
    const prev = prevLines.find((p) => p.key === line.key);
    return {
      ...line,
      allocations: employees.map((employeeName) => ({
        employeeName,
        qty: prev?.allocations.find((a) => a.employeeName === employeeName)?.qty ?? 0,
      })),
    };
  });
}

export default function GoodsReceiptsPage() {
  const { isAdmin, accessScope } = useAuth();
  const warehouses = useWarehouseStructure();
  const [searchParams] = useSearchParams();
  const fromVoucherOpened = useRef(false);
  const [vouchers, setVouchers] = useState(() => confirmedVouchers());
  const [rows, setRows] = useState<GoodsReceiptRow[]>(() =>
    syncGoodsReceiptsFromConfirmedVouchers(confirmedVouchers())
  );
  const visibleRows = useMemo(() => {
    if (isAdmin || !Array.isArray(accessScope.warehouseIds)) return rows;
    const names = new Set(warehouses.map((w) => w.name));
    return rows.filter((r) => names.has(r.warehouseName));
  }, [rows, warehouses, isAdmin, accessScope]);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<GoodsReceiptRow | null>(null);
  const [voucherId, setVoucherId] = useState("");
  const [lines, setLines] = useState<GoodsReceiptLine[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<GoodsReceiptRow | null>(null);

  const rowsHydrated = useRef(false);
  useEffect(() => {
    if (!rowsHydrated.current) {
      rowsHydrated.current = true;
      return;
    }
    saveGoodsReceipts(rows);
  }, [rows]);

  useEffect(() => {
    const refresh = () => {
      const confirmed = confirmedVouchers();
      setVouchers(confirmed);
      setRows(syncGoodsReceiptsFromConfirmedVouchers(confirmed));
    };
    if (open) setVouchers(confirmedVouchers());
    window.addEventListener("erp-receipts-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("erp-receipts-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [open]);

  const selectedVoucher = vouchers.find((v) => v.id === voucherId);
  const employees = splitEmployeeNames(selectedVoucher?.receivedBy);
  const prevByLine = useMemo(
    () => previouslyReceivedByLine(voucherId, editItem?.id),
    [voucherId, editItem?.id, rows]
  );

  const applyVoucher = (id: string, keepPrev = false) => {
    const voucher =
      vouchers.find((v) => v.id === id) ||
      loadReceipts(DEFAULT_RECEIPTS).find((v) => v.id === id);
    setVoucherId(id);
    if (!voucher) {
      setLines([]);
      return;
    }
    if (voucher.status !== "completed") {
      toast.error("إذن الفاتورة لسه متعتمدش — اعتمده أولاً");
      setLines([]);
      return;
    }
    const next = buildLinesFromVoucher(voucher);
    setLines(keepPrev ? mergeLines(splitEmployeeNames(voucher.receivedBy), next, lines) : next);
  };

  useEffect(() => {
    const from = searchParams.get("fromVoucher");
    if (!from || fromVoucherOpened.current) return;
    fromVoucherOpened.current = true;
    setEditItem(null);
    applyVoucher(from);
    setOpen(true);
  }, [searchParams]);

  const openAdd = () => {
    setEditItem(null);
    setVoucherId("");
    setLines([]);
    setOpen(true);
  };

  const openEdit = (row: GoodsReceiptRow) => {
    setEditItem(row);
    setVoucherId(row.invoiceVoucherId);
    const voucher = vouchers.find((v) => v.id === row.invoiceVoucherId);
    const built = voucher ? buildLinesFromVoucher(voucher) : row.lines;
    setLines(mergeLines(splitEmployeeNames(voucher?.receivedBy || row.employees.join("،")), built, row.lines));
    setOpen(true);
  };

  const setQty = (lineKey: string, employeeName: string, qty: string) => {
    const n = Math.max(0, Number(qty) || 0);
    setLines((prev) =>
      prev.map((line) =>
        line.key !== lineKey
          ? line
          : {
              ...line,
              allocations: line.allocations.map((a) =>
                a.employeeName === employeeName ? { ...a, qty: n } : a
              ),
            }
      )
    );
  };

  const handleSave = () => {
    if (!selectedVoucher) {
      toast.error("اختر إذن الفاتورة أولاً");
      return;
    }
    if (!employees.length) {
      toast.error("إذن الفاتورة مفيهوش موظفين مستلمين");
      return;
    }
    if (!lines.length) {
      toast.error("مفيش منتجات على إذن الفاتورة المختار");
      return;
    }
    for (const line of lines) {
      const prev = prevByLine.get(line.key) || 0;
      const now = lineSum(line);
      if (now + prev > line.invoiceQty + 0.0001) {
        toast.error(
          `كمية «${line.name}» أكبر من كمية الفاتورة (${line.invoiceQty} ${line.unit})`
        );
        return;
      }
    }
    const payload: GoodsReceiptRow = {
      id: editItem?.id || nextGoodsReceiptId(rows),
      date: editItem?.date || new Date().toISOString().split("T")[0],
      invoiceVoucherId: selectedVoucher.id,
      purchaseInvoiceRef: selectedVoucher.purchaseInvoiceRef,
      warehouseName: selectedVoucher.warehouseName,
      warehouseManager: selectedVoucher.warehouseManager,
      employees,
      lines,
      status: editItem?.status || "pending",
    };
    if (editItem) {
      setRows((prev) => prev.map((r) => (r.id === editItem.id ? payload : r)));
      toast.success("تم تعديل إذن الاستلام");
    } else {
      setRows((prev) => [payload, ...prev]);
      toast.success("تم إضافة إذن الاستلام");
    }
    setOpen(false);
    setEditItem(null);
  };

  const confirmRow = (row: GoodsReceiptRow) => {
    if (row.status === "completed") {
      toast.info("إذن الاستلام معتمد بالفعل");
      return;
    }
    const voucher =
      vouchers.find((v) => v.id === row.invoiceVoucherId) ||
      loadReceipts(DEFAULT_RECEIPTS).find((v) => v.id === row.invoiceVoucherId);
    const po = row.purchaseInvoiceRef
      ? loadPurchaseInvoiceRows().find((p) => p.id === row.purchaseInvoiceRef)
      : undefined;
    const stockItems = row.lines
      .map((line) => {
        const qty = lineSum(line);
        const poItem = po?.items?.find(
          (it) =>
            (line.productId && it.productId === line.productId) ||
            (line.sku && it.sku === line.sku) ||
            it.name === line.name,
        );
        return {
          productId: line.productId || poItem?.productId,
          sku: line.sku || poItem?.sku,
          name: line.name,
          qty,
          unit: line.unit || poItem?.unit,
          warehouseName: row.warehouseName || voucher?.warehouseName,
          roomName: voucher?.roomName,
          bayName: voucher?.bayName,
          columnName: voucher?.columnName,
          shelfName: voucher?.shelfName,
          salePrice: poItem?.salePrice,
          costPrice: poItem?.unitPrice,
        };
      })
      .filter((it) => it.qty > 0);
    let added = 0;
    try {
      added = applyGoodsReceiptStock({
        receiptId: row.id,
        items: stockItems,
        purchaseInvoiceId: row.purchaseInvoiceRef,
        note: `إذن استلام ${row.id}`,
        date: row.date,
      });
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    const rate =
      po?.currency && po.currency !== "EGP" ? Number(po.exchangeRate) || 1 : 1;
    const amount = Math.round(
      stockItems.reduce((s, it) => s + it.qty * (Number(it.costPrice) || 0) * rate, 0),
    );
    if (added > 0) {
      try {
        createGoodsReceiptJournal({
          receiptId: row.id,
          amount,
          invoiceKind: po?.invoiceKind || (po?.shippingType ? "import" : "local"),
          date: row.date,
          statement: `إذن استلام ${row.id}${po ? ` — فاتورة ${po.id}` : ""}`,
          supplier: po ? { id: po.supplierId, name: po.supplier } : undefined,
        });
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
    }
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "completed" } : r)));
    toast.success(
      added
        ? `تم اعتماد إذن الاستلام وإضافة ${added} صنف للمخزون`
        : "تم اعتماد إذن الاستلام (المخزون مُحدَّث مسبقاً أو لا كميات)",
    );
  };

  const columns = [
    { key: "id", label: "رقم الإذن" },
    { key: "date", label: "التاريخ" },
    { key: "invoiceVoucherId", label: "إذن الفاتورة" },
    {
      key: "purchaseInvoiceRef",
      label: "فاتورة شراء",
      render: (v: string) => v || "—",
    },
    { key: "warehouseName", label: "المخزن" },
    { key: "warehouseManager", label: "مسؤول المخزن" },
    {
      key: "employees",
      label: "المستلمون",
      render: (_: string[], row: GoodsReceiptRow) => row.employees.join("، ") || "—",
    },
    {
      key: "lines",
      label: "الكميات",
      render: (_: GoodsReceiptLine[], row: GoodsReceiptRow) => {
        const total = row.lines.reduce((s, l) => s + lineSum(l), 0);
        return `${total} / ${row.lines.reduce((s, l) => s + l.invoiceQty, 0)}`;
      },
    },
    {
      key: "status",
      label: "الحالة",
      render: (v: string) => <StatusBadge status={v} />,
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: GoodsReceiptRow) => (
        <div className="flex gap-1">
          {row.status !== "completed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-success"
              title="اعتماد"
              onClick={(e) => {
                e.stopPropagation();
                confirmRow(row);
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="إذن استلام"
        subtitle="أذون الفاتورة المعتمدة تظهر هنا تلقائي — سجّل كمية كل موظف من الأصناف"
        actionLabel="إذن استلام جديد"
        onAction={openAdd}
        onPrint={() =>
          printTable({
            title: "إذن استلام",
            columns,
            data: rows,
          })
        }
      />
      <DataTable columns={columns} data={visibleRows} emptyMessage="لا توجد أذون استلام بعد" />

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setEditItem(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>{editItem ? "تعديل إذن استلام" : "إذن استلام جديد"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>إذن الفاتورة</Label>
              <SearchableSelect
                options={vouchers.map((v) => ({
                  value: v.id,
                  label: v.id,
                  hint: [v.purchaseInvoiceRef, v.warehouseName, v.receivedBy]
                    .filter(Boolean)
                    .join(" · "),
                }))}
                value={voucherId}
                onChange={(id) => applyVoucher(id)}
                placeholder="اختر إذن فاتورة معتمد..."
                emptyText="مفيش أذون فاتورة معتمدة"
              />
            </div>

            {selectedVoucher ? (
              <div className="grid gap-2 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-2">
                <p>
                  <span className="text-muted-foreground">فاتورة شراء: </span>
                  {selectedVoucher.purchaseInvoiceRef || "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">المخزن: </span>
                  {selectedVoucher.warehouseName || "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">مسؤول المخزن: </span>
                  {selectedVoucher.warehouseManager || "—"}
                </p>
                <p>
                  <span className="text-muted-foreground">المستلمون: </span>
                  {employees.join("، ") || "لم يُعيَّن موظفين"}
                </p>
              </div>
            ) : null}

            {selectedVoucher && !employees.length ? (
              <p className="text-sm text-destructive">
                إذن الفاتورة ده مفيهوش موظفين مستلمين — عدّله وعيّن المستلمين أولاً
              </p>
            ) : null}

            {selectedVoucher && employees.length && lines.length ? (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-right font-semibold">المنتج</th>
                      <th className="px-3 py-2 text-right font-semibold">كمية الفاتورة</th>
                      <th className="px-3 py-2 text-right font-semibold">مستلم سابقاً</th>
                      {employees.map((emp) => (
                        <th key={emp} className="px-3 py-2 text-right font-semibold">
                          {emp}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right font-semibold">هذا الإذن</th>
                      <th className="px-3 py-2 text-right font-semibold">المتبقي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const prev = prevByLine.get(line.key) || 0;
                      const now = lineSum(line);
                      const leftover = Math.max(0, line.invoiceQty - prev - now);
                      return (
                        <tr key={line.key} className="border-t">
                          <td className="px-3 py-2">
                            <div className="font-medium">{line.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {[line.sku, line.unit].filter(Boolean).join(" · ")}
                            </div>
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {line.invoiceQty} {line.unit}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-muted-foreground">{prev}</td>
                          {employees.map((emp) => (
                            <td key={emp} className="px-2 py-2">
                              <Input
                                type="number"
                                min={0}
                                className="h-9 w-24"
                                value={
                                  line.allocations.find((a) => a.employeeName === emp)?.qty ?? 0
                                }
                                onChange={(e) => setQty(line.key, emp, e.target.value)}
                              />
                            </td>
                          ))}
                          <td className="px-3 py-2 tabular-nums font-semibold">{now}</td>
                          <td className="px-3 py-2 tabular-nums">{leftover}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : selectedVoucher && employees.length && !lines.length ? (
              <p className="text-sm text-muted-foreground">
                مفيش منتجات محفوظة على فاتورة الشراء المرتبطة بإذن الفاتورة
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف إذن الاستلام؟"
        onConfirm={() => {
          if (deleteItem) {
            setRows((prev) => prev.filter((r) => r.id !== deleteItem.id));
            toast.success("تم الحذف بنجاح");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
