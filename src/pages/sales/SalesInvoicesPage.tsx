import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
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
import { ArrowRight, Eye, Edit, Trash2, Printer, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { InvoiceReviewDialog } from "@/components/InvoiceReviewDialog";
import { getInvoiceTotalsFromLines, findBelowCostLines, minAllowedPrice } from "@/components/InvoiceLinesSection";
import { splitCategoryPath } from "@/components/SalesInvoiceCard";
import { InvoiceFormOverview, DEFERRED_WAREHOUSE_LABEL } from "@/components/InvoiceFormOverview";
import { resolveProductWarehouseName } from "@/lib/productWarehouse";
import {
  newHoldSessionId,
  upsertLineHold,
  releaseLineHold,
  releaseSessionHolds,
  rekeySessionHolds,
  getSellableQty,
} from "@/lib/salesHoldStorage";
import { createLastCustomerSaleFinder, findLastProductSale } from "@/lib/lastCustomerPrice";
import { useInvoiceSuggestions, type InvoiceSuggestion } from "@/hooks/useInvoiceSuggestions";
import { convertPriceBetweenUnits, priceForUnit } from "@/lib/unitPricing";
import {
  createSalesInvoiceJournal,
  createCogsJournal,
  upsertCustomerReceiptJournal,
  createCustomerAdvanceJournal,
  repostSalesInvoiceJournal,
  voidInvoiceWithRelatedPayments,
  getJournalEntries,
} from "@/lib/journalEntries";
import { OverpaymentDialog } from "@/components/finance/OverpaymentDialog";
import { type OverpaymentChoice } from "@/lib/overpaymentDecision";
import { reverseStockByRef, getAvailableQty } from "@/lib/stockMovementsStorage";
import {
  applySalesInvoiceStock,
  assertSalesStockAvailable,
  replaceSalesInvoiceStock,
  cogsAmountForLines,
} from "@/lib/invoiceStockOps";
import {
  loadCustomers,
  saveCustomers,
  nextCustomerId,
  adjustCustomerWallet,
  getCustomerOpening,
  getCustomerAccountSummary,
  type Customer,
} from "@/lib/customersStorage";
import { buildPartyLedger, partyLiveBalance } from "@/lib/partyLedger";
import {
  loadSalesInvoiceRows,
  saveSalesInvoiceRows,
  upsertSalesInvoiceDoc,
  type SalesInvoiceRow,
} from "@/lib/salesInvoicesStorage";
import { loadPosInvoiceRows, savePosInvoiceRows, upsertPosInvoiceDoc, POS_PAYMENT_LABELS, POS_INVOICES_UPDATED_EVENT, type PosPaymentMethod } from "@/lib/posInvoicesStorage";
import {
  posDiscountNeedsApproval,
  submitPosDiscountRequest,
} from "@/lib/posDiscountRequestsStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { useDeleteErpRecord, useErpRecords } from "@/lib/db/queries";
import { persistBusinessRecord, readBusinessRaw } from "@/lib/erpStore";
import { listSalesParties, findSalesParty } from "@/lib/partyOptions";
import type { InvoiceLine } from "@/hooks/useInvoiceSuggestions";
import {
  catalogPriceForSaleType,
  catalogPurchaseForSaleType,
  catalogBasePrice,
  inventorySalePrice,
} from "@/lib/invoicePricing";
import { activeSalesGroupNames, salesGroupByName } from "@/lib/salesGroupsStorage";
import { loadCatalog, DEFAULT_CATALOG, catalogUnitCost, resolveSaleUnits, colorSaleAmount, colorPurchaseAmount, normalizeNamedPrices } from "@/lib/productCatalogStorage";
import { loadInventory, DEFAULT_INVENTORY } from "@/lib/inventoryStorage";
import { loadActivityBranches } from "@/lib/activityBranchesStorage";
import { loadWarehouses } from "@/lib/warehouses";
import { filterBranchesByScope, filterWarehousesByScope } from "@/lib/accessScope";
import { useAuth } from "@/hooks/useAuth";
import { resolveCurrentUserDisplayName } from "@/lib/currentUserDisplay";
import {
  formatMoney,
  parseAmount,
  linesToStored,
  storedToLines,
  lineId,
} from "@/lib/invoiceFormUtils";

function defaultBranchName() {
  try {
    return loadActivityBranches().find((b) => b.isActive)?.name || "";
  } catch {
    return "";
  }
}

function defaultWarehouseName() {
  return "";
}

function branchQtyForSku(sku: string, productId: string | undefined, branchName: string): number {
  try {
    const branches = loadActivityBranches();
    const br = branches.find((b) => b.name === branchName);
    const catalog = loadCatalog(DEFAULT_CATALOG);
    const cat = catalog.find(
      (p) =>
        p.id === productId ||
        p.sku === sku ||
        p.warehouseSku === sku ||
        p.id === sku
    );
    if (cat && br && cat.branchStocks?.length) {
      const hit = cat.branchStocks.find((s) => s.branchId === br.id);
      if (hit) return Math.max(0, Number(hit.qty) || 0);
    }
    if (sku) return getAvailableQty(sku);
  } catch {
    /* ignore */
  }
  return 0;
}

const emptyForm = {
  customerId: "",
  customer: "",
  type: "جملة",
  amount: "",
  salesperson: "",
  statement: "",
  date: new Date().toISOString().split("T")[0],
  branch: defaultBranchName(),
  warehouse: defaultWarehouseName(),
};

function unitChoicesFor(l: InvoiceLine | null): string[] {
  if (!l) return ["قطعة", "دستة", "نص دستة", "أروسة", "جوز", "كرتونة"];
  const base = (l.availableUnits?.length
    ? l.availableUnits
    : ["قطعة", "دستة", "نص دستة", "أروسة", "جوز", "كرتونة"]
  ).map((u) => (u === "عروسة" ? "أروسة" : u));
  const unit = l.unit === "عروسة" ? "أروسة" : l.unit;
  if (unit && !base.includes(unit)) return [unit, ...base];
  return Array.from(new Set(base));
}

function repriceLines(lines: InvoiceLine[], saleType: string): InvoiceLine[] {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const inventory = loadInventory(DEFAULT_INVENTORY);
  return lines.map((l) => {
    const cat = catalog.find(
      (p) =>
        p.id === l.productId ||
        p.id === l.sku ||
        p.sku === l.sku ||
        p.warehouseSku === l.sku ||
        p.nameAr === l.name
    );
    if (cat) {
      const price = catalogPriceForSaleType(cat, saleType) || catalogBasePrice(cat);
      const units = resolveSaleUnits(cat).map((u) => u.unitName);
      return {
        ...l,
        productId: cat.id,
        price,
        basePrice: l.basePrice || catalogBasePrice(cat) || price,
        costPerPiece: catalogPurchaseForSaleType(cat, saleType) || catalogUnitCost(cat),
        tierMinPrice: price > 0 ? price : undefined,
        priceHints: {
          defaultSale: cat.defaultSalePrice || catalogBasePrice(cat) || undefined,
          wholesale: cat.priceWholesale || undefined,
          halfWholesale: cat.priceHalfWholesale || undefined,
          retail: cat.priceRetail || undefined,
        },
        availableUnits: units.length ? units : l.availableUnits,
      };
    }
    const inv = inventory.find((i) => i.id === l.sku || i.productCode === l.sku || i.name === l.name);
    if (inv) return { ...l, price: inventorySalePrice(inv), basePrice: l.basePrice || inventorySalePrice(inv) };
    return l;
  });
}

export default function SalesInvoicesPage({ channel = "sales" }: { channel?: "sales" | "pos" }) {
  const isPos = channel === "pos";
  const listPath = isPos ? "/sales/pos/invoices" : "/sales/invoices";
  const navigate = useNavigate();
  const location = useLocation();
  const { invoiceId: routeInvoiceId } = useParams<{ invoiceId?: string }>();
  const isNewRoute = isPos
    ? location.pathname.endsWith("/sales/pos/invoices/new") ||
      location.pathname === "/pos/new" ||
      location.pathname.endsWith("/pos/new")
    : location.pathname.endsWith("/sales/invoices/new");
  const isFormRoute = isNewRoute || Boolean(routeInvoiceId);
  const auth = useAuth();
  const currentUserName = useMemo(
    () =>
      resolveCurrentUserDisplayName({
        employeeName: auth.employeeName,
        hrStaffName: auth.hrStaffName,
        displayEmail: auth.displayEmail,
        demoSession: auth.demoSession,
      }),
    [auth.employeeName, auth.hrStaffName, auth.displayEmail, auth.demoSession]
  );

  const invoiceKey = isPos ? "erp_pos_invoice_rows_v1" : "erp_sales_invoice_rows_v1";
  const invoicesQuery = useErpRecords<SalesInvoiceRow>(invoiceKey, { select: "detail" });
  const deleteInvoice = useDeleteErpRecord(invoiceKey);
  const [invoices, setInvoices] = useState<SalesInvoiceRow[]>(() =>
    isPos ? loadPosInvoiceRows() : loadSalesInvoiceRows()
  );
  const [visibleInvoices, setVisibleInvoices] = useState<SalesInvoiceRow[]>(invoices);
  const invoicesHydrated = useRef(false);
  const applyingCloudInvoices = useRef(false);
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<SalesInvoiceRow | null>(null);
  const [form, setForm] = useState({ ...emptyForm, salesperson: currentUserName });
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("cash");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteItem, setDeleteItem] = useState<SalesInvoiceRow | null>(null);
  const [reviewInvoice, setReviewInvoice] = useState<SalesInvoiceRow | null>(null);

  const [customers, setCustomers] = useState<Customer[]>(() => listSalesParties());
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState({ name: "", phone: "", facebook: "", category: "جملة" });
  const saleTypes = activeSalesGroupNames();
  const branchOptions = useMemo(
    () =>
      filterBranchesByScope(
        loadActivityBranches().filter((b) => b.isActive !== false),
        auth.accessScope,
        auth.isAdmin,
      ).map((b) => b.name),
    [auth.accessScope, auth.isAdmin],
  );
  const warehouseOptions = useMemo(
    () => filterWarehousesByScope(loadWarehouses(), auth.accessScope, auth.isAdmin).map((w) => w.name),
    [auth.accessScope, auth.isAdmin],
  );

  /** السطر الجاري إدخاله حالياً في فورم الفاتورة */
  const [draft, setDraft] = useState<InvoiceLine | null>(null);
  const [draftPicker, setDraftPicker] = useState("");
  const [draftCategoryId, setDraftCategoryId] = useState<string | undefined>();
  const [draftCategoryPath, setDraftCategoryPath] = useState<string | undefined>();
  const [filterBrand, setFilterBrand] = useState("");
  const [filterOrigin, setFilterOrigin] = useState("");
  const [holdSessionId, setHoldSessionId] = useState(() => newHoldSessionId());
  const [overpayAsk, setOverpayAsk] = useState<{ paid: number; due: number } | null>(null);
  const draftSuggestions = useInvoiceSuggestions(draftPicker, form.type, draftCategoryId, {
    browseAll: true,
    brand: filterBrand,
    origin: filterOrigin,
    limit: 80,
  });

  const reserveLineStock = (line: InvoiceLine) => {
    if (!line.sku) return;
    const qty = line.side === "pair" ? line.qty * 2 : line.qty;
    upsertLineHold({
      sessionId: holdSessionId,
      lineId: line.id,
      sku: line.sku,
      productName: line.name,
      qty,
    });
  };

  const liveTotals = useMemo(
    () => getInvoiceTotalsFromLines(lines, form.amount, undefined, discountAmount),
    [lines, form.amount, discountAmount]
  );
  const productMeta = useMemo(() => {
    const first = lines[0];
    if (!first) return { categoryMain: "", category1: "", category2: "", brand: "", originCountry: "" };
    const catalog = loadCatalog(DEFAULT_CATALOG);
    const cat = catalog.find(
      (p) =>
        p.id === first.productId ||
        p.sku === first.sku ||
        p.warehouseSku === first.sku ||
        p.nameAr === first.name
    );
    if (!cat) {
      return {
        categoryMain: first.category || "",
        category1: "",
        category2: "",
        brand: "",
        originCountry: "",
      };
    }
    const parts = splitCategoryPath(cat.categoryPath);
    return {
      categoryMain: parts.main || cat.categoryPath || "",
      category1: parts.cat1 || cat.subCategory || "",
      category2: parts.cat2 || cat.subCategory2 || "",
      brand: cat.brandPath || cat.brand || "",
      originCountry: cat.originCountry || "",
    };
  }, [lines]);
  const reviewCustomer = useMemo(
    () =>
      reviewInvoice
        ? customers.find(
            (c) => c.id === reviewInvoice.customerId || c.name === reviewInvoice.customer
          )
        : undefined,
    [reviewInvoice, customers]
  );
  /** آخر سعر باعه هذا العميل لنفس منتج السطر الجاري إدخاله */
  const draftLastSale = useMemo(() => {
    if (!draft) return null;
    try {
      return createLastCustomerSaleFinder({
        customerId: form.customerId,
        customerName: form.customer,
        excludeInvoiceId: editItem?.id,
      })({
        productId: draft.productId,
        sku: draft.sku,
        name: draft.name,
      });
    } catch {
      return null;
    }
  }, [draft, form.customerId, form.customer, editItem?.id]);
  const draftLastProductSale = useMemo(() => {
    if (!draft?.name && !draft?.sku && !draft?.productId) return null;
    try {
      return findLastProductSale({
        product: { productId: draft?.productId, sku: draft?.sku, name: draft?.name },
        excludeInvoiceId: editItem?.id,
      });
    } catch {
      return null;
    }
  }, [draft?.productId, draft?.sku, draft?.name, editItem?.id]);
  const draftMinPrice = draft ? minAllowedPrice(draft) : 0;
  const draftBelowCost = draft ? draftMinPrice > 0 && draft.price < draftMinPrice - 0.001 : false;
  const draftBelowTier = draft
    ? !!draft.tierMinPrice && draft.tierMinPrice > 0 && draft.price < draft.tierMinPrice - 0.001
    : false;

  const customerAccount = useMemo(() => {
    const c = customers.find((x) => x.id === form.customerId);
    if (!c) return null;
    try {
      const opening = getCustomerOpening(c);
      const live = partyLiveBalance("customer", c.id, -opening);
      const summary = getCustomerAccountSummary(c, live);
      const ledger = buildPartyLedger("customer", c.id, opening);
      const lastReceipt = [...ledger.rows].reverse().find((r) => r.refType === "receipt");
      return {
        owedToCustomer: summary.owedToCustomer,
        owedByCustomer: summary.owedByCustomer,
        lastPaymentDate: lastReceipt?.date,
        lastPaymentAmount: lastReceipt ? lastReceipt.credit || lastReceipt.debit : undefined,
        previousBalance: live,
        owedAtInvoiceDate: form.date,
        owedAtInvoiceAmount: summary.owedByCustomer,
      };
    } catch {
      return null;
    }
  }, [customers, form.customerId, form.date]);

  useEffect(() => {
    const refresh = () => {
      applyingCloudInvoices.current = true;
      if (isPos) {
        setInvoices((prev) => {
          const stored = loadPosInvoiceRows();
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const row of stored) map.set(row.id, row);
          return Array.from(map.values());
        });
      } else {
        setInvoices(loadSalesInvoiceRows());
      }
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(POS_INVOICES_UPDATED_EVENT, refresh);
    };
  }, [isPos]);

  useEffect(() => {
    if (!invoicesQuery.data?.rows) return;
    applyingCloudInvoices.current = true;
    setInvoices(invoicesQuery.data.rows);
  }, [invoicesQuery.data]);

  useEffect(() => {
    if (!invoicesHydrated.current) {
      invoicesHydrated.current = true;
      return;
    }
    if (applyingCloudInvoices.current) {
      applyingCloudInvoices.current = false;
      return;
    }
    const serialized = JSON.stringify(invoices);
    const current = isPos
      ? readBusinessRaw("erp_pos_invoice_rows_v1")
      : readBusinessRaw("erp_sales_invoice_rows_v1");
    if (current === serialized) return;
    if (isPos) {
      const stored = loadPosInvoiceRows();
      const stateIds = new Set(invoices.map((r) => r.id));
      if (stored.some((r) => !stateIds.has(r.id))) return;
      savePosInvoiceRows(invoices);
    } else {
      saveSalesInvoiceRows(invoices);
    }
  }, [invoices, isPos]);

  const resetDraftPicker = () => {
    setDraft(null);
    setDraftPicker("");
    setDraftCategoryId(undefined);
    setDraftCategoryPath(undefined);
    setFilterBrand("");
    setFilterOrigin("");
  };

  const closeForm = () => {
    releaseSessionHolds(holdSessionId);
    setHoldSessionId(newHoldSessionId());
    setOpen(false);
    setEditItem(null);
    setLines([]);
    setDiscountAmount(0);
    setPaidAmount(0);
    setPaymentMethod("cash");
    resetDraftPicker();
    setForm({ ...emptyForm, salesperson: currentUserName });
    if (isFormRoute) navigate(listPath);
  };

  const hydrateEdit = (row: SalesInvoiceRow) => {
    if (row.isReturn || row.status === "returned") {
      toast.error("لا يمكن تعديل فاتورة مرتجعة");
      navigate(listPath);
      return;
    }
    setEditItem(row);
    setForm({
      customerId: row.customerId || "",
      customer: row.customer,
      type: row.type,
      amount: String(row.subtotal || parseAmount(row.amount)),
      salesperson: row.salesperson || currentUserName,
      statement: row.statement || "",
      date: row.date || new Date().toISOString().split("T")[0],
      branch: defaultBranchName(),
      warehouse: defaultWarehouseName(),
    });
    const restored = storedToLines(row.invoiceItems).map((l) => ({
      ...l,
      branch: l.branch || defaultBranchName(),
      warehouse: l.warehouse || defaultWarehouseName(),
      branchQty: branchQtyForSku(l.sku || "", l.productId, defaultBranchName()),
    }));
    setLines(restored);
    if (!row.confirmed) {
      const session = newHoldSessionId();
      setHoldSessionId(session);
      for (const l of restored) {
        if (!l.sku) continue;
        try {
          upsertLineHold({
            sessionId: session,
            lineId: l.id,
            sku: l.sku,
            productName: l.name,
            qty: l.side === "pair" ? l.qty * 2 : l.qty,
          });
        } catch {
          /* تعديل فاتورة: الكمية قد تكون صُرفت مسبقاً */
        }
      }
    }
    const lineDiscSum = restored.reduce((s, l) => s + (Number(l.discount) || 0), 0);
    setDiscountAmount(Math.max(0, (Number(row.discount) || 0) - lineDiscSum));
    setPaidAmount((Number(row.paidAmount) || 0) + (Number(row.overpayAmount) || 0));
    setPaymentMethod(row.paymentMethod || "cash");
    resetDraftPicker();
    setOpen(true);
  };

  const openEdit = (row: SalesInvoiceRow) => {
    navigate(`${listPath}/${row.id}/edit`);
  };

  useEffect(() => {
    if (isNewRoute) {
      setEditItem(null);
      setForm({
        ...emptyForm,
        type: saleTypes[0] || "جملة",
        salesperson: currentUserName,
        branch: defaultBranchName(),
        warehouse: defaultWarehouseName(),
      });
      setLines([]);
      setDiscountAmount(0);
      setPaidAmount(0);
      setPaymentMethod("cash");
      resetDraftPicker();
      setOpen(true);
      return;
    }
    if (routeInvoiceId) {
      const row = (isPos ? loadPosInvoiceRows() : loadSalesInvoiceRows()).find((r) => r.id === routeInvoiceId);
      if (!row) {
        toast.error("الفاتورة غير موجودة");
        navigate(listPath);
        return;
      }
      hydrateEdit(row);
    } else {
      setOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNewRoute, routeInvoiceId, currentUserName]);

  const columns = [
    {
      key: "id",
      label: "رقم الفاتورة",
      render: (v: string, row: SalesInvoiceRow) => (
        <span className="inline-flex items-center gap-2">
          {v}
          {(row.isReturn || row.status === "returned") && <StatusBadge status="returned" />}
        </span>
      ),
    },
    { key: "customer", label: "العميل" },
    { key: "type", label: "نوع البيع" },
    { key: "items", label: "عدد الأصناف" },
    { key: "amount", label: "الإجمالي (ج.م)" },
    {
      key: "paidAmount",
      label: "المدفوع",
      render: (_: unknown, row: SalesInvoiceRow) =>
        `${(Number(row.paidAmount) || 0).toLocaleString("ar-EG")}`,
    },
    ...(isPos
      ? [
          {
            key: "paymentMethod",
            label: "طريقة الدفع",
            render: (_: unknown, row: SalesInvoiceRow) =>
              POS_PAYMENT_LABELS[row.paymentMethod || "cash"],
          },
          { key: "salesperson", label: "الكاشير" },
          { key: "branch", label: "الفرع" },
        ]
      : []),
    { key: "date", label: "التاريخ" },
    {
      key: "status",
      label: "حالة الدفع",
      render: (v: string, row: SalesInvoiceRow) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge status={row.isReturn || v === "returned" ? "returned" : v || "unpaid"} />
          {row.preparationStatus && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                row.preparationStatus === "prepared" ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
              }`}
            >
              {row.preparationStatus === "prepared" ? "تم التجهيز" : "قيد التجهيز"}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      label: "إجراءات",
      render: (_: unknown, row: SalesInvoiceRow) => (
        <div className="flex gap-1">
          {!row.confirmed && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-success"
              title="اعتماد وصرف من المخزون"
              onClick={(e) => {
                e.stopPropagation();
                confirmInvoice(row);
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            onClick={(e) => {
              e.stopPropagation();
              setReviewInvoice(row);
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
            className="h-8 w-8 text-muted-foreground hover:text-primary"
            onClick={(e) => {
              e.stopPropagation();
              setReviewInvoice(row);
            }}
          >
            <Printer className="h-4 w-4" />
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

  const confirmInvoice = (row: SalesInvoiceRow) => {
    if (row.confirmed) {
      toast.info("الفاتورة معتمدة بالفعل");
      return;
    }
    if (row.isReturn || row.status === "returned") {
      toast.error("لا يمكن اعتماد فاتورة مرتجعة");
      return;
    }
    void (async () => {
      try {
        const { confirmSalesInvoice } = await import("@/lib/db/write");
        const result = await confirmSalesInvoice(row.id, {
          ...row,
          channel: isPos ? "pos" : "sales",
        }) as { deducted?: number };
        setInvoices((prev) =>
          prev.map((inv) =>
            inv.id === row.id
              ? {
                  ...inv,
                  confirmed: true,
                  status: inv.status === "paid" || inv.status === "partial" ? inv.status : "unpaid",
                }
              : inv
          )
        );
        const dispensed = Number(result?.deducted || 0);
        toast.success(
          isPos
            ? dispensed
              ? `تم اعتماد فاتورة نقطة البيع وصرف ${dispensed} صنف من المخزون`
              : "تم اعتماد فاتورة نقطة البيع"
            : "تم اعتماد الفاتورة وتسميع القيود — الصرف من المخزن بعد إذن الصرف"
        );
      } catch (err) {
        toast.error((err as Error).message);
      }
    })();
  };

  const handleSave = (overpayChoice?: OverpaymentChoice) => {
    if (saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
    const customer = customers.find((c) => c.id === form.customerId);
    if (!customer) {
      toast.error("يرجى اختيار العميل من القائمة");
      return;
    }
    const below = findBelowCostLines(lines);
    if (below.length) {
      toast.error(
        `لا يمكن حفظ الفاتورة: السعر أقل من سعر الشراء في «${below
          .map((l) => {
            const min = minAllowedPrice(l);
            return `${l.name || "صنف"} (الشراء ${min.toLocaleString("ar-EG")})`;
          })
          .join("، ")}»`
      );
      return;
    }
    const fromLines = lines.length > 0;
    const { subtotal, discount, tax, total, discountPct: appliedPct } = getInvoiceTotalsFromLines(
      lines,
      form.amount,
      undefined,
      discountAmount
    );
    if (!subtotal) {
      toast.error("أضف أصنافاً بأسعار أو أدخل مبلغ الفاتورة");
      return;
    }
    const amountStr = formatMoney(total);
    const itemCount = fromLines ? lines.length : Math.max(1, Math.round(parseAmount(form.amount) / 1000) || 1);
    const invoiceItems = fromLines ? linesToStored(lines) : undefined;
    const paidRaw = Math.max(0, Number(paidAmount) || 0);
    const rawOverpay = Math.max(0, Math.round(paidRaw - total));
    // الفائض كان بيروح للمحفظة صامتاً — المستخدم يقرر: رصيد للعميل أم المبلغ المطابق فقط
    if (rawOverpay > 0.009 && !overpayChoice) {
      setOverpayAsk({ paid: paidRaw, due: total });
      return;
    }
    const overpay = overpayChoice === "ignore" ? 0 : rawOverpay;
    const paidTowardInvoice = Math.min(paidRaw, total);
    const credit = Math.max(0, total - paidTowardInvoice);
    const status =
      paidTowardInvoice <= 0 ? "unpaid" : paidTowardInvoice + 0.001 >= total ? "paid" : "partial";
    const meta = {
      categoryMain: productMeta.categoryMain || undefined,
      category1: productMeta.category1 || undefined,
      category2: productMeta.category2 || undefined,
      brand: productMeta.brand || undefined,
      originCountry: productMeta.originCountry || undefined,
      paidAmount: paidTowardInvoice,
      overpayAmount: overpay,
      creditAmount: credit,
      discountPct: appliedPct,
      paymentMethod,
      branch: form.branch || undefined,
      warehouse: form.warehouse || undefined,
    };

    const postPaymentAndWallet = (invoiceId: string, prevOverpay = 0) => {
      upsertCustomerReceiptJournal({
        customer: { id: customer.id, name: customer.name },
        amount: paidTowardInvoice,
        payTo: isPos && paymentMethod !== "cash" ? "bank" : "cash",
        reference: `PAY-${invoiceId}`,
        statement: `تحصيل فاتورة ${invoiceId}${isPos ? ` — ${POS_PAYMENT_LABELS[paymentMethod]}` : ""}`,
      });
      const walletDelta = overpay - prevOverpay;
      if (walletDelta !== 0) {
        // الفائض بيتقيد على 3232 دفعات مقدمة — مش على حساب العملاء عشان ما يتحسبش مرتين
        createCustomerAdvanceJournal({
          customer: { id: customer.id, name: customer.name },
          amount: Math.abs(walletDelta),
          payTo: isPos && paymentMethod !== "cash" ? "bank" : "cash",
          reverse: walletDelta < 0,
          statement: `${walletDelta > 0 ? "فائض" : "تسوية فائض"} فاتورة ${invoiceId}`,
        });
        const wallet = adjustCustomerWallet(customer.id, walletDelta);
        setCustomers(listSalesParties());
        if (walletDelta > 0) {
          toast.info(
            `تم إضافة فائض ${walletDelta.toLocaleString("ar-EG")} ج.م لمحفظة العميل (الرصيد ${wallet.toLocaleString("ar-EG")})`
          );
        }
      }
    };

    try {
      if (fromLines && isPos) {
        assertSalesStockAvailable(
          lines.map((l) => ({
            sku: l.sku,
            productId: l.productId,
            name: l.name,
            qty: l.qty,
            side: l.side,
            sideKind: l.sideKind,
          })),
          {
            ...(editItem?.confirmed ? { creditInvoiceId: editItem.id } : {}),
            holdSessionId,
          }
        );
      }
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }

    if (isPos && posDiscountNeedsApproval(discount, auth.isAdmin)) {
      if (editItem) {
        toast.error("خصم فاتورة نقطة البيع يحتاج موافقة الأدمن — لا يمكن تعديله من هنا");
        return;
      }
      const newId = `POS-${String(invoices.length + 1).padStart(3, "0")}-${Date.now()
        .toString()
        .slice(-4)}`;
      const pendingInv: SalesInvoiceRow = {
        id: newId,
        customerId: customer.id,
        customer: customer.name,
        type: form.type,
        subtotal,
        discount,
        tax,
        amount: amountStr,
        date: form.date || new Date().toISOString().split("T")[0],
        status: "pending_discount",
        confirmed: false,
        items: itemCount,
        salesperson: form.salesperson || currentUserName || "نقطة البيع",
        statement: form.statement,
        invoiceItems,
        channel: "pos",
        ...meta,
      };
      const stockLines = (invoiceItems || []).map((it) => ({
        sku: it.sku,
        productId: it.productId,
        name: it.name,
        qty: it.qty,
        unit: it.unit,
        side: it.side,
        sideKind: it.sideKind,
        costPrice: it.costPrice,
      }));
      const holdKey = `POSDISC-${newId}`;
      rekeySessionHolds(holdSessionId, holdKey);
      submitPosDiscountRequest({
        invoice: pendingInv,
        items: stockLines,
        customer: { id: customer.id, name: customer.name },
        holdSessionId: holdKey,
        requestedBy: form.salesperson || currentUserName || "نقطة البيع",
        overpayCredit: overpay,
      });
      toast.success(
        "الخصم بانتظار موافقة الأدمن — الفاتورة مش هتتقبل غير بعد الموافقة من «خصم طلبات نقطة بيع POS»",
      );
      closeForm();
      return;
    }

    // تحويل الحجوزات إلى صرف فعلي عند الحفظ
    releaseSessionHolds(holdSessionId);

    if (editItem) {
      const updated: SalesInvoiceRow = {
        ...editItem,
        customerId: customer.id,
        customer: customer.name,
        type: form.type,
        subtotal,
        discount,
        tax,
        amount: amountStr,
        date: form.date || editItem.date,
        salesperson: form.salesperson,
        statement: form.statement,
        items: itemCount,
        invoiceItems,
        status,
        ...meta,
      };
      try {
        repostSalesInvoiceJournal({
          invoiceId: editItem.id,
          customer: { id: customer.id, name: customer.name },
          subtotal,
          discount,
          tax,
          date: updated.date,
          statement: form.statement || `فاتورة بيع ${editItem.id}`,
        });
        postPaymentAndWallet(editItem.id, Number(editItem.overpayAmount) || 0);
        const stockLines = (invoiceItems || []).map((it) => ({
          sku: it.sku,
          name: it.name,
          qty: it.qty,
          side: it.side,
          sideKind: it.sideKind,
          costPrice: it.costPrice,
        }));
        const prevStockLines = (editItem.invoiceItems || []).map((it) => ({
          sku: it.sku,
          name: it.name,
          qty: it.qty,
          side: it.side,
          sideKind: it.sideKind,
        }));
        let stocked = 0;
        if (isPos) {
          stocked = (editItem.confirmed
            ? replaceSalesInvoiceStock({
                invoiceId: editItem.id,
                items: stockLines,
                previousItems: prevStockLines,
                note: customer.name,
                date: updated.date,
              })
            : applySalesInvoiceStock({
                invoiceId: editItem.id,
                items: stockLines,
                note: customer.name,
                date: updated.date,
              })).deducted;
          createCogsJournal({
            invoiceId: editItem.id,
            amount: cogsAmountForLines(stockLines),
            date: updated.date,
            customer: { id: customer.id, name: customer.name },
          });
        }
        const withStock: SalesInvoiceRow = { ...updated, confirmed: true, channel: isPos ? "pos" : "sales" };
        void persistBusinessRecord(invoiceKey, withStock as unknown as Record<string, unknown>).catch((err) =>
          toast.error(err instanceof Error ? err.message : String(err)),
        );
        setInvoices(invoices.map((inv) => (inv.id === editItem.id ? withStock : inv)));
        if (isPos) upsertPosInvoiceDoc(withStock);
        else upsertSalesInvoiceDoc(withStock);
        toast.success(
          isPos && stocked
            ? "تم تعديل فاتورة نقطة البيع وتسميعها وتحديث المخزون"
            : "تم تعديل الفاتورة وتسميعها في الحسابات"
        );
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
    } else {
      const newId = `${isPos ? "POS" : "INV"}-${String(invoices.length + 1).padStart(3, "0")}-${Date.now()
        .toString()
        .slice(-4)}`;
      const newInv: SalesInvoiceRow = {
        id: newId,
        customerId: customer.id,
        customer: customer.name,
        type: form.type,
        subtotal,
        discount,
        tax,
        amount: amountStr,
        date: form.date || new Date().toISOString().split("T")[0],
        status,
        confirmed: true,
        items: itemCount,
        salesperson: form.salesperson || "غير محدد",
        statement: form.statement,
        invoiceItems,
        channel: isPos ? "pos" : "sales",
        ...meta,
      };
      try {
        createSalesInvoiceJournal({
          invoiceId: newInv.id,
          customer: { id: customer.id, name: customer.name },
          subtotal,
          discount,
          tax,
          statement: form.statement || `فاتورة بيع ${newInv.id}`,
        });
        postPaymentAndWallet(newInv.id, 0);
        if (isPos) {
          const stockLines = (invoiceItems || []).map((it) => ({
            sku: it.sku,
            name: it.name,
            qty: it.qty,
            side: it.side,
            sideKind: it.sideKind,
            costPrice: it.costPrice,
          }));
          try {
            applySalesInvoiceStock({
              invoiceId: newInv.id,
              items: stockLines,
              note: customer.name,
              date: newInv.date,
            });
            createCogsJournal({
              invoiceId: newInv.id,
              amount: cogsAmountForLines(stockLines),
              date: newInv.date,
              customer: { id: customer.id, name: customer.name },
            });
          } catch (stockErr) {
            voidInvoiceWithRelatedPayments(newInv.id, "sales");
            if (overpay > 0) {
              createCustomerAdvanceJournal({
                customer: { id: customer.id, name: customer.name },
                amount: overpay,
                reverse: true,
                statement: `تسوية فائض فاتورة ${newInv.id} بعد فشل الصرف`,
              });
              adjustCustomerWallet(customer.id, -overpay);
            }
            throw stockErr;
          }
        }
      } catch (err) {
        toast.error((err as Error).message);
        return;
      }
      void persistBusinessRecord(invoiceKey, newInv as unknown as Record<string, unknown>).catch((err) =>
        toast.error(err instanceof Error ? err.message : String(err)),
      );
      setInvoices([newInv, ...invoices]);
      if (isPos) upsertPosInvoiceDoc(newInv);
      else upsertSalesInvoiceDoc(newInv);
      toast.success(
        isPos
          ? status === "paid"
            ? "تمت إضافة فاتورة نقطة البيع — مدفوعة ومسحوبة من المخزون"
            : "تمت إضافة فاتورة نقطة البيع ومسحوبة من المخزون"
          : "تمت إضافة الفاتورة ومسمّعة في الحسابات — الصرف بعد إذن الصرف"
      );
    }
    closeForm();
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const openAdd = () => {
    navigate(`${listPath}/new`);
  };

  const saveQuickCustomer = () => {
    if (!quickCustomer.name.trim() || !quickCustomer.phone.trim()) {
      toast.error("أدخل اسم العميل والهاتف");
      return;
    }
    const reservedIds = getJournalEntries()
      .filter((e) => e.partyType === "customer" && e.partyId)
      .map((e) => e.partyId as string);
    const newCustomer: Customer = {
      id: nextCustomerId(customers, reservedIds),
      name: quickCustomer.name.trim(),
      type: "B2C",
      category: quickCustomer.category,
      phone: quickCustomer.phone.trim(),
      facebook: quickCustomer.facebook.trim() || undefined,
      balance: "0",
      openingBalance: "0",
      walletBalance: 0,
      status: "active",
      salesperson: form.salesperson || "غير محدد",
      source: isPos ? "pos" : "sales",
    };
    const stored = [newCustomer, ...loadCustomers()];
    saveCustomers(stored);
    setCustomers(listSalesParties());
    setForm((f) => ({ ...f, customerId: newCustomer.id, customer: newCustomer.name }));
    setQuickCustomer({ name: "", phone: "", facebook: "", category: saleTypes[0] || "جملة" });
    setQuickCustomerOpen(false);
    toast.success("تمت إضافة العميل واختياره في الفاتورة");
  };

  const changeCustomer = (v: string) => {
    const c = findSalesParty(v) || customers.find((x) => x.id === v);
    const nextType = c?.category && saleTypes.includes(c.category) ? c.category : form.type;
    setForm({ ...form, customerId: v, customer: c?.name || "", type: nextType });
    if (lines.length && nextType !== form.type) setLines(repriceLines(lines, nextType));
  };

  const changeSaleType = (v: string) => {
    setForm({ ...form, type: v });
    if (lines.length) setLines(repriceLines(lines, v));
    if (draft?.productId) {
      const cat = loadCatalog(DEFAULT_CATALOG).find((p) => p.id === draft.productId);
      if (cat) {
        const price = catalogPriceForSaleType(cat, v) || catalogBasePrice(cat);
        const cost = catalogPurchaseForSaleType(cat, v) || catalogUnitCost(cat);
        setDraft({
          ...draft,
          price,
          costPerPiece: cost,
          tierMinPrice: price > 0 ? price : draft.tierMinPrice,
          tierPricePerPiece: price || draft.tierPricePerPiece,
        });
      }
    }
  };

  /** أقصى كمية مسموحة للصنف في الفاتورة = المتاح ناقص المحجوز في سطور أخرى */
  const stockLimitForDraft = (line: Pick<InvoiceLine, "id" | "sku" | "side">) => {
    if (!line.sku) return Infinity;
    const available = getSellableQty(line.sku, { excludeSessionId: holdSessionId });
    const elsewhere = lines.reduce((sum, l) => {
      if (l.sku !== line.sku || l.id === line.id) return sum;
      return sum + (l.side === "pair" ? l.qty * 2 : l.qty);
    }, 0);
    const perUnit = line.side === "pair" ? 2 : 1;
    return Math.max(0, Math.floor((available - elsewhere) / perUnit));
  };

  const patchDraft = (patch: Partial<InvoiceLine>) => {
    if (patch.qty != null && draft?.sku) {
      const limit = stockLimitForDraft(draft);
      if (Number(patch.qty) > limit) {
        toast.error(`الكمية المتاحة من «${draft.name}» ${limit.toLocaleString("ar-EG")} فقط`);
        return;
      }
    }
    setDraft((prev) => {
      if (prev) return { ...prev, ...patch };
      return {
        id: lineId(),
        name: "",
        category: "",
        serial: "",
        qty: 1,
        unit: "قطعة",
        price: 0,
        ...patch,
      };
    });
  };

  const enrichLineMeta = (line: InvoiceLine): InvoiceLine => {
    const sku = line.sku || "";
    const cat = loadCatalog(DEFAULT_CATALOG).find(
      (p) =>
        p.id === line.productId ||
        p.sku === sku ||
        p.warehouseSku === sku ||
        p.id === sku
    );
    const supplierCode =
      line.supplierCode ||
      cat?.supplierCodes?.[0] ||
      "";
    return {
      ...line,
      branch: line.branch || form.branch,
      warehouse:
        resolveProductWarehouseName({ sku, productId: line.productId || cat?.id }) ||
        (line.warehouse && line.warehouse !== DEFERRED_WAREHOUSE_LABEL ? line.warehouse : "") ||
        "",
      supplierCode,
      branchQty: branchQtyForSku(sku, line.productId || cat?.id, form.branch),
      brand: line.brand || cat?.brandPath || cat?.brand || "",
      originCountry: line.originCountry || cat?.originCountry || "",
      imageUrl: line.imageUrl || cat?.imageUrl,
      imageUrl2: line.imageUrl2 || cat?.imageUrl2,
      note: line.note || "",
    };
  };

  const selectDraftSuggestion = (s: InvoiceSuggestion) => {
    if (s.line.serial && lines.some((l) => l.serial === s.line.serial)) {
      toast.error("هذا الرقم التسلسلي مضاف بالفعل في الفاتورة");
      return;
    }
    setDraft(
      enrichLineMeta({
        ...s.line,
        note: s.line.note || "",
        discount: s.line.discount || 0,
        category: s.line.category || draftCategoryPath || "",
      })
    );
    setDraftPicker("");
  };

  const resolveDraftByCode = (code: string) => {
    const q = code.trim().toLowerCase();
    if (!q) {
      patchDraft({ sku: "" });
      return;
    }
    const hit = draftSuggestions.find(
      (s) =>
        s.line.sku?.toLowerCase() === q ||
        s.line.productId?.toLowerCase() === q ||
        (s.line as InvoiceLine).supplierCode?.toLowerCase() === q ||
        s.title.toLowerCase() === q
    );
    if (hit) {
      selectDraftSuggestion(hit);
      return;
    }
    const cat = loadCatalog(DEFAULT_CATALOG).find((p) => {
      const keys = [p.sku, p.warehouseSku, p.id, ...(p.supplierCodes || [])]
        .filter(Boolean)
        .map((x) => String(x).toLowerCase());
      return keys.includes(q);
    });
    if (cat) {
      const fake: InvoiceSuggestion = {
        kind: "cat",
        key: `code-${cat.id}`,
        title: cat.nameAr,
        subtitle: cat.warehouseSku || cat.sku || cat.id,
        line: {
          id: lineId(),
          sku: cat.warehouseSku || cat.sku || cat.id,
          productId: cat.id,
          name: cat.nameAr,
          category: cat.categoryPath || "",
          serial: "",
          qty: 1,
          unit: cat.preferredUnit || cat.unitPiece || "قطعة",
          price: catalogPriceForSaleType(cat, form.type) || catalogBasePrice(cat),
          costPerPiece: catalogUnitCost(cat),
          brand: cat.brandPath || cat.brand || "",
          originCountry: cat.originCountry || "",
          preferredUnit: cat.preferredUnit || "",
          imageUrl: cat.imageUrl,
          imageUrl2: cat.imageUrl2,
          supplierCode: cat.supplierCodes?.[0] || "",
          sideKind: cat.sideKind,
          sideUnit: cat.sideUnit,
          sideStockA: cat.sideStock?.a,
          sideStockB: cat.sideStock?.b,
          side:
            cat.sideKind &&
            (!cat.sideUnit || (cat.preferredUnit || cat.unitPiece || "قطعة") === cat.sideUnit)
              ? "a"
              : undefined,
          priceHints: {
            defaultSale: cat.defaultSalePrice || undefined,
            wholesale: cat.priceWholesale || undefined,
            halfWholesale: cat.priceHalfWholesale || undefined,
            retail: cat.priceRetail || undefined,
          },
        },
      };
      selectDraftSuggestion(fake);
      return;
    }
    patchDraft({ sku: code, note: draft?.name ? `إذن استلام: ${draft.name}` : "" });
  };

  const changeDraftUnit = (unit: string) => {
    if (!draft) {
      patchDraft({ unit });
      return;
    }
    const cat = draft.productId ? loadCatalog(DEFAULT_CATALOG).find((x) => x.id === draft.productId) : undefined;
    const saleUnits = cat ? resolveSaleUnits(cat) : undefined;
    const converted = convertPriceBetweenUnits(draft.price, draft.unit, unit, saleUnits);
    const tierPerPiece = Number(draft.tierPricePerPiece) || 0;
    const tierMin =
      tierPerPiece > 0
        ? priceForUnit(tierPerPiece, unit, saleUnits)
        : convertPriceBetweenUnits(Number(draft.tierMinPrice) || 0, draft.unit, unit, saleUnits);
    const sideOn = !!draft.sideKind && (!draft.sideUnit || unit === draft.sideUnit);
    setDraft({
      ...draft,
      unit,
      price: converted,
      tierMinPrice: tierMin > 0 ? tierMin : draft.tierMinPrice,
      side: sideOn ? draft.side || "a" : undefined,
    });
  };

  const applySalePrice = (sale: { price: number; unit?: string } | null | undefined, label: string) => {
    if (!draft || !sale) return;
    const cat = draft.productId ? loadCatalog(DEFAULT_CATALOG).find((x) => x.id === draft.productId) : undefined;
    const saleUnits = cat ? resolveSaleUnits(cat) : undefined;
    const next =
      sale.unit && sale.unit !== draft.unit
        ? convertPriceBetweenUnits(sale.price, sale.unit, draft.unit, saleUnits)
        : sale.price;
    setDraft({ ...draft, price: next });
    toast.success(`تم استخدام ${label} (${next.toLocaleString("ar-EG")} ج.م)`);
  };

  const useLastSalePrice = () => applySalePrice(draftLastSale, "آخر سعر للعميل");
  const useLastProductSalePrice = () => applySalePrice(draftLastProductSale, "آخر سعر للمنتج");

  const quickPickProduct = (s: InvoiceSuggestion) => {
    if (s.line.serial && lines.some((l) => l.serial === s.line.serial)) {
      toast.error("هذا الرقم التسلسلي مضاف بالفعل في الفاتورة");
      return;
    }
    const line = enrichLineMeta({
      ...s.line,
      id: lineId(),
      note: s.line.note || "",
      discount: s.line.discount || 0,
      category: s.line.category || draftCategoryPath || "",
      branch: form.branch,
    });
    const minP = minAllowedPrice(line);
    if (minP > 0 && line.price < minP - 0.001) {
      setDraft(line);
      toast.error(
        `السعر أقل من سعر الشراء اللي هو ${minP.toLocaleString("ar-EG")} ج.م — عدّل السعر قبل الإضافة`
      );
      return;
    }
    try {
      reserveLineStock(line);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    setLines((prev) => [...prev, line]);
    setDraft(line);
    setDraftPicker("");
    toast.success(`تمت إضافة «${line.name}» وحجز الكمية`);
  };

  const addDraftLine = () => {
    if (!draft || !draft.name?.trim()) {
      toast.error("اكتب أو اختر المنتج من خانة «اسم المنتج»");
      return;
    }
    const minP = minAllowedPrice(draft);
    if (minP > 0 && draft.price < minP - 0.001) {
      toast.error(
        `السعر أقل من سعر الشراء اللي هو ${minP.toLocaleString("ar-EG")} ج.م — لا يمكن إضافة هذا الصنف`
      );
      return;
    }
    if (draft.serial && lines.some((l) => l.serial === draft.serial && l.id !== draft.id)) {
      toast.error("هذا الرقم التسلسلي مضاف بالفعل في الفاتورة");
      return;
    }
    const sideOn = !!draft.sideKind && (!draft.sideUnit || draft.unit === draft.sideUnit);
    const line = enrichLineMeta({
      ...draft,
      id: draft.id || lineId(),
      branch: draft.branch || form.branch,
      side: sideOn ? draft.side || "a" : undefined,
    });
    try {
      reserveLineStock(line);
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    setLines((prev) => {
      const without = prev.filter((l) => l.id !== line.id);
      return [...without, line];
    });
    setDraft(null);
    setDraftPicker("");
    toast.success("تمت إضافة الصنف وحجز الكمية من المخزن");
  };

  const removeDraftedLine = (id: string) => {
    releaseLineHold(holdSessionId, id);
    setLines(lines.filter((l) => l.id !== id));
  };

  const editDraftedLine = (id: string) => {
    const hit = lines.find((l) => l.id === id);
    if (!hit) return;
    releaseLineHold(holdSessionId, id);
    setLines(lines.filter((l) => l.id !== id));
    setDraft({ ...hit });
    toast.info("عدّل الصنف ثم اضغط إضافة");
  };

  const patchLineWithHold = (id: string, patch: Partial<InvoiceLine>) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        const next = { ...l, ...patch };
        try {
          if (next.sku && (patch.qty != null || patch.side != null)) {
            reserveLineStock(next);
          }
        } catch (err) {
          toast.error((err as Error).message);
          return l;
        }
        return next;
      })
    );
  };

  if (open && isFormRoute) {
    return (
      <div className="space-y-4 pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={closeForm}>
              <ArrowRight className="h-4 w-4" />
              رجوع للقائمة
            </Button>
            <div>
              <h1 className="text-xl font-bold">
                {editItem ? (isPos ? "تعديل فاتورة نقطة البيع" : "تعديل فاتورة البيع") : isPos ? "فاتورة نقطة بيع جديدة" : "فاتورة بيع جديدة"}
              </h1>
              <p className="text-xs text-muted-foreground">صفحة كاملة لإدخال فاتورة البيع</p>
            </div>
          </div>
          <Button onClick={() => handleSave()} loading={saving} disabled={saving}>{editItem ? "حفظ التعديلات" : "إضافة الفاتورة"}</Button>
        </div>
        <InvoiceFormOverview
          invoiceId={editItem?.id || "يُنشأ عند الحفظ"}
          date={form.date}
          onDateChange={(v) => setForm({ ...form, date: v })}
          customerId={form.customerId}
          onCustomerChange={changeCustomer}
          customerOptions={customers.map((c) => ({
            value: c.id,
            label: c.name,
            hint: `${c.phone || ""}${c.category ? ` · ${c.category}` : ""}`,
          }))}
          onQuickAddCustomer={() => {
            setQuickCustomer({ name: "", phone: "", facebook: "", category: saleTypes[0] || "جملة" });
            setQuickCustomerOpen(true);
          }}
          customerAccount={customerAccount}
          branch={form.branch}
          onBranchChange={(v) => setForm({ ...form, branch: v })}
          branchOptions={branchOptions}
          warehouse={form.warehouse}
          onWarehouseChange={(v) => setForm({ ...form, warehouse: v })}
          warehouseOptions={warehouseOptions}
          salesperson={form.salesperson}
          onSalespersonChange={(v) => setForm({ ...form, salesperson: v })}
          saleType={form.type}
          saleTypeOptions={saleTypes}
          onSaleTypeChange={changeSaleType}
          categoryId={draftCategoryId}
          categoryPath={draftCategoryPath}
          onCategoryChange={({ categoryId, categoryPath }) => {
            setDraftCategoryId(categoryId);
            setDraftCategoryPath(categoryPath);
            setDraftPicker("");
          }}
          filterBrand={filterBrand}
          onFilterBrandChange={setFilterBrand}
          filterOrigin={filterOrigin}
          onFilterOriginChange={setFilterOrigin}
          picker={draftPicker}
          onPickerChange={setDraftPicker}
          suggestions={draftSuggestions}
          onSelectSuggestion={selectDraftSuggestion}
          onQuickPickProduct={quickPickProduct}
          draft={draft}
          onDraftNameChange={(v) => patchDraft({ name: v })}
          onDraftSkuChange={resolveDraftByCode}
          onQtyChange={(v) => patchDraft({ qty: v })}
          onPriceChange={(v) => patchDraft({ price: v })}
          onUnitChange={changeDraftUnit}
          onNoteChange={(v) => patchDraft({ note: v })}
          onLineDiscountChange={(v) => patchDraft({ discount: v })}
          onLineDiscountPctChange={(v) => patchDraft({ discountPct: v })}
          onSupplierCodeChange={(v) => patchDraft({ supplierCode: v })}
          onDraftWarehouseChange={(v) => patchDraft({ warehouse: v })}
          onDraftSideChange={(side) => patchDraft({ side })}
          onDraftColorChange={(colorId) => {
            if (!draft) return;
            const cat = draft.productId
              ? loadCatalog(DEFAULT_CATALOG).find((x) => x.id === draft.productId)
              : undefined;
            const color = cat?.colorVariants?.find((row) => row.id === colorId);
            if (!color) {
              patchDraft({ colorId });
              return;
            }
            const group = salesGroupByName(form.type);
            const perPiece = colorSaleAmount(color, form.type, group?.id);
            const cost = colorPurchaseAmount(color, group?.id);
            const saleUnits = cat ? resolveSaleUnits(cat) : undefined;
            const price = perPiece > 0 ? priceForUnit(perPiece, draft.unit, saleUnits) : draft.price;
            const saleOptions =
              color.multiSalePrices && color.salePrices?.length
                ? normalizeNamedPrices(color.salePrices)
                : undefined;
            setDraft({
              ...draft,
              colorId,
              colorName: color.name,
              imageUrl: color.imageUrl || cat?.imageUrl || draft.imageUrl,
              price,
              costPerPiece: cost || draft.costPerPiece,
              tierPricePerPiece: perPiece || draft.tierPricePerPiece,
              tierMinPrice: price > 0 ? price : draft.tierMinPrice,
              salePriceOptions: saleOptions ?? draft.salePriceOptions,
              selectedSalePriceId: saleOptions?.find((r) => r.isDefault)?.id || saleOptions?.[0]?.id || draft.selectedSalePriceId,
            });
          }}
          onSelectSalePrice={(priceId) => {
            if (!draft?.salePriceOptions?.length) return;
            const hit = draft.salePriceOptions.find((x) => x.id === priceId);
            if (!hit) return;
            const cat = draft.productId
              ? loadCatalog(DEFAULT_CATALOG).find((x) => x.id === draft.productId)
              : undefined;
            const saleUnits = cat ? resolveSaleUnits(cat) : undefined;
            const perPiece = hit.amount;
            const price = priceForUnit(perPiece, draft.unit, saleUnits);
            setDraft({
              ...draft,
              selectedSalePriceId: hit.id,
              salePriceLabel: hit.label,
              price,
              tierPricePerPiece: perPiece,
              tierMinPrice: price > 0 ? price : draft.tierMinPrice,
            });
          }}
          unitChoices={unitChoicesFor(draft)}
          lastCustomerSale={draftLastSale}
          lastProductSale={draftLastProductSale}
          onUseLastCustomerSalePrice={useLastSalePrice}
          onUseLastProductSalePrice={useLastProductSalePrice}
          belowCost={draftBelowCost}
          belowCostPurchase={draftMinPrice > 0 ? draftMinPrice : undefined}
          belowTier={draftBelowTier}
          onAddLine={addDraftLine}
          invoiceDiscount={discountAmount}
          onInvoiceDiscountChange={setDiscountAmount}
          linesGross={liveTotals.subtotal}
          linesDiscountTotal={liveTotals.lineDiscounts || 0}
          grandTotal={liveTotals.total}
          lines={lines}
          onRemoveLine={removeDraftedLine}
          onEditLine={editDraftedLine}
          statement={form.statement}
          onStatementChange={(v) => setForm({ ...form, statement: v })}
          hideWarehouse
          onPatchLine={patchLineWithHold}
          paidAmount={paidAmount}
          onPaidAmountChange={setPaidAmount}
          onFinish={() => handleSave()}
          finishBusy={saving}
          finishLabel={editItem ? "إنهاء وحفظ التعديل" : "إنهاء الفاتورة وتسجيلها"}
          paymentMethod={paymentMethod}
          paymentMethodOptions={[
            { value: "cash", label: "نقدي" },
            { value: "card", label: "بطاقة" },
            { value: "bank", label: "تحويل بنكي" },
          ]}
          onPaymentMethodChange={(v) => setPaymentMethod(v as PosPaymentMethod)}
        />
        <OverpaymentDialog
          open={Boolean(overpayAsk)}
          onOpenChange={(v) => { if (!v) setOverpayAsk(null); }}
          paid={overpayAsk?.paid ?? 0}
          due={overpayAsk?.due ?? 0}
          partyName={customers.find((c) => c.id === form.customerId)?.name}
          partyKind="customer"
          onChoose={(choice) => { setOverpayAsk(null); handleSave(choice); }}
        />
        <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>إضافة عميل سريع</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div>
                <Label>اسم العميل</Label>
                <Input
                  value={quickCustomer.name}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })}
                  placeholder="اسم العميل"
                />
              </div>
              <div>
                <Label>الهاتف</Label>
                <Input
                  value={quickCustomer.phone}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })}
                  placeholder="01xxxxxxxxx"
                />
              </div>
              <div>
                <Label>فيسبوك (اختياري)</Label>
                <Input
                  dir="ltr"
                  value={quickCustomer.facebook}
                  onChange={(e) => setQuickCustomer({ ...quickCustomer, facebook: e.target.value })}
                  placeholder="رابط أو اسم الصفحة"
                />
              </div>
              <div>
                <Label>المجموعة البيعية</Label>
                <Select
                  value={quickCustomer.category}
                  onValueChange={(v) => setQuickCustomer({ ...quickCustomer, category: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {saleTypes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={saveQuickCustomer}>حفظ واختيار العميل</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isPos ? "فواتير نقطة البيع" : "فواتير البيع"}
        subtitle={
          isPos
            ? "سجل فواتير الكاشير — التحصيل يُسمّع في الحسابات والكميات تُصرف من المخزون"
            : "كل فاتورة بيع تُسمّع فوراً في حساب العميل، وعند الاعتماد تُصرف الكميات من المخزون"
        }
        actionLabel={isPos ? "فتح نقطة البيع" : "فاتورة جديدة"}
        onAction={isPos ? () => navigate("/sales/pos") : openAdd}
        onPrint={() =>
          printTable({
            title: isPos ? "فواتير نقطة البيع" : "فواتير البيع",
            columns,
            data: isPos ? visibleInvoices : invoices,
          })
        }
      />
      {isPos && (
        <div className="-mt-2">
          <Button variant="outline" size="sm" onClick={openAdd}>
            نموذج فاتورة POS كامل
          </Button>
        </div>
      )}
      <DataTable
        columns={columns}
        data={invoices}
        exportTitle={isPos ? "فواتير نقطة البيع" : "فواتير البيع"}
        enableColumnFilters={isPos}
        defaultSortKey={isPos ? "date" : undefined}
        defaultSortDir="desc"
        onVisibleDataChange={isPos ? setVisibleInvoices : undefined}
        onRowClick={(row) => setReviewInvoice(row)}
      />
      <Dialog open={quickCustomerOpen} onOpenChange={setQuickCustomerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>إضافة عميل سريع</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>اسم العميل</Label>
              <Input
                value={quickCustomer.name}
                onChange={(e) => setQuickCustomer({ ...quickCustomer, name: e.target.value })}
                placeholder="اسم العميل"
              />
            </div>
            <div>
              <Label>الهاتف</Label>
              <Input
                value={quickCustomer.phone}
                onChange={(e) => setQuickCustomer({ ...quickCustomer, phone: e.target.value })}
                placeholder="01xxxxxxxxx"
              />
            </div>
            <div>
              <Label>فيسبوك (اختياري)</Label>
              <Input
                dir="ltr"
                value={quickCustomer.facebook}
                onChange={(e) => setQuickCustomer({ ...quickCustomer, facebook: e.target.value })}
                placeholder="رابط أو اسم الصفحة"
              />
            </div>
            <div>
              <Label>المجموعة البيعية</Label>
              <Select
                value={quickCustomer.category}
                onValueChange={(v) => setQuickCustomer({ ...quickCustomer, category: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {saleTypes.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={saveQuickCustomer}>حفظ واختيار العميل</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <InvoiceReviewDialog
        invoice={
          reviewInvoice
            ? {
                id: reviewInvoice.id,
                customer: reviewInvoice.customer,
                customerId: reviewInvoice.customerId,
                phone: reviewCustomer?.phone,
                address:
                  reviewCustomer?.addressLine ||
                  reviewCustomer?.address1 ||
                  [reviewCustomer?.city, reviewCustomer?.country].filter(Boolean).join(" - ") ||
                  undefined,
                paymentMethod: isPos
                  ? POS_PAYMENT_LABELS[reviewInvoice.paymentMethod || "cash"]
                  : reviewCustomer?.dealMethod,
                type: reviewInvoice.type,
                date: reviewInvoice.date,
                status: reviewInvoice.status,
                salesperson: reviewInvoice.salesperson,
                amount: reviewInvoice.amount,
                subtotal: reviewInvoice.subtotal,
                discount: reviewInvoice.discount,
                discountPct:
                  reviewInvoice.subtotal > 0
                    ? Math.round((reviewInvoice.discount / reviewInvoice.subtotal) * 1000) / 10
                    : undefined,
                tax: 0,
                paidAmount: reviewInvoice.paidAmount,
                creditAmount: reviewInvoice.creditAmount,
                categoryMain: reviewInvoice.categoryMain,
                category1: reviewInvoice.category1,
                category2: reviewInvoice.category2,
                brand: reviewInvoice.brand,
                originCountry: reviewInvoice.originCountry,
                statement: reviewInvoice.statement,
                invoiceItems: reviewInvoice.invoiceItems,
              }
            : null
        }
        open={!!reviewInvoice}
        onClose={() => setReviewInvoice(null)}
      />

      <DeleteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="تأكيد الحذف"
        description="هل أنت متأكد من حذف هذا العنصر؟"
        onConfirm={() => {
          if (deleteItem) {
            try {
              voidInvoiceWithRelatedPayments(deleteItem.id, "sales");
              if (deleteItem.confirmed) {
                reverseStockByRef(deleteItem.id, "sales_invoice");
              }
              const prevOverpay = Number(deleteItem.overpayAmount) || 0;
              if (prevOverpay > 0 && deleteItem.customerId) {
                // قيد الدفعة المقدمة مستقل عن قيد الفاتورة فمحتاج تسوية صريحة
                createCustomerAdvanceJournal({
                  customer: { id: deleteItem.customerId, name: deleteItem.customer },
                  amount: prevOverpay,
                  reverse: true,
                  statement: `تسوية فائض فاتورة ${deleteItem.id} بعد حذفها`,
                });
                adjustCustomerWallet(deleteItem.customerId, -prevOverpay);
                setCustomers(listSalesParties());
              }
            } catch (err) {
              toast.error((err as Error).message);
              return;
            }
            void deleteInvoice.mutateAsync(deleteItem.id).catch((err) => {
              toast.error(err instanceof Error ? err.message : String(err));
            });
            setInvoices(invoices.filter((item) => item.id !== deleteItem.id));
            toast.success("تم حذف الفاتورة وإلغاء تسميعها (بما فيه التحصيل)");
            setDeleteItem(null);
          }
        }}
      />
    </div>
  );
}
