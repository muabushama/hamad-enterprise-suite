import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { findBelowCostLines, getInvoiceTotalsFromLines, minAllowedPrice } from "@/components/InvoiceLinesSection";
import { useInvoiceSuggestions, type InvoiceLine, type InvoiceSuggestion } from "@/hooks/useInvoiceSuggestions";
import { lineId } from "@/lib/invoiceFormUtils";
import { resolveProductWarehouseName } from "@/lib/productWarehouse";
import {
  coalesceCallback,
  hydratePosLiveQty,
  patchPosLiveQty,
  posStockKey,
  readPosLiveQty,
  refreshPosLiveQtyFromStorage,
} from "@/lib/posLiveStock";
import type { PosPaymentMethod } from "@/lib/posInvoicesStorage";
import { STOCK_UPDATED_EVENT } from "@/lib/stockMovementsStorage";
import {
  newHoldSessionId,
  upsertLineHold,
  releaseLineHold,
  releaseSessionHolds,
} from "@/lib/salesHoldStorage";

export type UsePosSaleWorkspaceOptions = {
  saleType: string;
  branch: string;
  warehouse: string;
  enforceStock?: boolean;
  holdStock?: boolean;
  /** When set, reseeds cart each time the key changes (dialog open/edit). Omit on the live POS page. */
  resetKey?: string;
  seedLines?: InvoiceLine[];
  seedDiscount?: number;
  seedPayment?: PosPaymentMethod;
  seedTendered?: string;
  seedNote?: string;
};

export function usePosSaleWorkspace({
  saleType,
  branch,
  warehouse,
  enforceStock = true,
  holdStock,
  resetKey,
  seedLines,
  seedDiscount = 0,
  seedPayment = "cash",
  seedTendered = "",
  seedNote = "",
}: UsePosSaleWorkspaceOptions) {
  const useHolds = holdStock ?? enforceStock;
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<InvoiceLine[]>(() => seedLines || []);
  const [discountAmount, setDiscountAmount] = useState(seedDiscount);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>(seedPayment);
  const [tendered, setTendered] = useState(seedTendered);
  const [note, setNote] = useState(seedNote);
  const [holdSessionId, setHoldSessionId] = useState(() => newHoldSessionId());
  const [stockTick, setStockTick] = useState(0);
  const [liveQtyBySku, setLiveQtyBySku] = useState<Record<string, number>>({});
  const visibleStockKeys = useRef<Array<{ sku?: string; productId?: string }>>([]);
  const remainingCeilings = useRef<Record<string, { cap: number; at: number }>>({});
  const affectedSkusRef = useRef<string[] | null>(null);

  const suggestions = useInvoiceSuggestions(search, saleType, undefined, {
    browseAll: true,
    limit: 72,
  });

  const totals = useMemo(
    () => getInvoiceTotalsFromLines(lines, "", undefined, discountAmount),
    [lines, discountAmount],
  );

  const stockKey = (sku?: string, productId?: string) => posStockKey(sku, productId);

  const liveSellable = (sku?: string, productId?: string) =>
    readPosLiveQty(liveQtyBySku, sku, productId, useHolds ? holdSessionId : undefined);

  const cartQtyBySku = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      const key = stockKey(l.sku, l.productId);
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + (l.side === "pair" ? l.qty * 2 : l.qty));
    }
    return map;
  }, [lines]);

  const sellableFor = (sku?: string, productId?: string) => liveSellable(sku, productId);
  const remainingFor = (sku?: string, productId?: string) => {
    const key = stockKey(sku, productId);
    return key ? Math.max(0, sellableFor(sku, productId) - (cartQtyBySku.get(key) || 0)) : 0;
  };

  const confirmBlocked = useMemo(() => {
    if (!lines.length) return true;
    if (!enforceStock) return false;
    const needByKey = new Map<string, { need: number; sku?: string; productId?: string }>();
    for (const l of lines) {
      const key = stockKey(l.sku, l.productId);
      if (!key) return true;
      const prev = needByKey.get(key);
      needByKey.set(key, {
        need: (prev?.need || 0) + (l.side === "pair" ? l.qty * 2 : l.qty),
        sku: l.sku,
        productId: l.productId,
      });
    }
    for (const row of needByKey.values()) {
      if (row.need > liveSellable(row.sku, row.productId) + 0.001) return true;
    }
    return false;
  }, [lines, liveQtyBySku, holdSessionId, enforceStock]);

  const paidDefault = totals.total;
  const tenderedNum = tendered === "" ? paidDefault : Math.max(0, Number(tendered) || 0);
  const changeAmount = Math.max(0, Math.round(tenderedNum - totals.total));
  const paidTowardInvoice = Math.min(tenderedNum, totals.total);
  const creditAmount = Math.max(0, totals.total - paidTowardInvoice);

  useEffect(() => {
    const run = coalesceCallback(() => setStockTick((t) => t + 1), 200);
    const bumpStock = (ev: Event) => {
      const detail = (ev as CustomEvent<{ skus?: string[]; remaining?: { sku?: string; productId?: string; remaining: number }[] }>).detail;
      const remainingHint = detail?.remaining;
      if (Array.isArray(remainingHint) && remainingHint.length) {
        setLiveQtyBySku((prev) => {
          const next = patchPosLiveQty(prev, remainingHint);
          const caps = { ...remainingCeilings.current };
          for (const row of remainingHint) {
            const key = posStockKey(row.sku, row.productId);
            if (!key) continue;
            const incoming = Math.max(0, Number(row.remaining) || 0);
            const prevCap = caps[key];
            caps[key] = {
              cap: prevCap ? Math.min(prevCap.cap, incoming) : incoming,
              at: Date.now(),
            };
          }
          remainingCeilings.current = caps;
          return next;
        });
        return;
      }
      const skus = detail?.skus;
      if (Array.isArray(skus) && skus.length) {
        affectedSkusRef.current = [...new Set([...(affectedSkusRef.current || []), ...skus.map(String)])];
      } else {
        affectedSkusRef.current = null;
      }
      run();
    };
    window.addEventListener(STOCK_UPDATED_EVENT, bumpStock);
    return () => window.removeEventListener(STOCK_UPDATED_EVENT, bumpStock);
  }, []);

  useEffect(() => {
    const keys = [
      ...suggestions.map((s) => ({ sku: s.line.sku, productId: s.line.productId })),
      ...lines.map((l) => ({ sku: l.sku, productId: l.productId })),
    ];
    visibleStockKeys.current = keys;
    setLiveQtyBySku((prev) => hydratePosLiveQty(prev, keys, useHolds ? holdSessionId : undefined));
  }, [suggestions, lines, holdSessionId, useHolds]);

  useEffect(() => {
    if (!stockTick) return;
    setLiveQtyBySku((prev) => {
      const visible = visibleStockKeys.current;
      affectedSkusRef.current = null;
      let next = refreshPosLiveQtyFromStorage(prev, visible, useHolds ? holdSessionId : undefined);
      const now = Date.now();
      const caps = { ...remainingCeilings.current };
      for (const [key, hit] of Object.entries(caps)) {
        if (!hit || now - hit.at > 20_000) {
          delete caps[key];
          continue;
        }
        if (!Object.prototype.hasOwnProperty.call(next, key)) continue;
        if (next[key] <= hit.cap + 0.001) {
          delete caps[key];
          continue;
        }
        if (next === prev) next = { ...next };
        next[key] = hit.cap;
      }
      remainingCeilings.current = caps;
      return next;
    });
  }, [stockTick, holdSessionId, useHolds]);

  useEffect(() => {
    return () => {
      if (useHolds) releaseSessionHolds(holdSessionId);
    };
  }, [holdSessionId, useHolds]);

  useEffect(() => {
    if (resetKey === undefined) return;
    if (useHolds) releaseSessionHolds(holdSessionId);
    const nextSession = newHoldSessionId();
    setHoldSessionId(nextSession);
    const nextLines = resetKey ? seedLines || [] : [];
    setLines(nextLines);
    setDiscountAmount(resetKey ? seedDiscount : 0);
    setPaymentMethod(resetKey ? seedPayment : "cash");
    setTendered(resetKey ? seedTendered : "");
    setNote(resetKey ? seedNote : "");
    setSearch("");
    if (useHolds && resetKey) {
      for (const line of nextLines) {
        if (!line.sku) continue;
        try {
          upsertLineHold({
            sessionId: nextSession,
            lineId: line.id,
            sku: line.sku,
            productName: line.name,
            qty: line.side === "pair" ? line.qty * 2 : line.qty,
          });
        } catch {
          /* seed hold is best-effort */
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const reserve = (line: InvoiceLine, sessionId = holdSessionId) => {
    if (!useHolds || !line.sku) return;
    upsertLineHold({
      sessionId,
      lineId: line.id,
      sku: line.sku,
      productName: line.name,
      qty: line.side === "pair" ? line.qty * 2 : line.qty,
    });
  };

  const addSuggestion = (s: InvoiceSuggestion) => {
    if (!s.line.sku) {
      toast.error(`«${s.line.name}» غير مربوط بصنف في المخزون`);
      return;
    }
    const key = stockKey(s.line.sku, s.line.productId);
    const remaining = Math.max(0, liveSellable(s.line.sku, s.line.productId) - (key ? cartQtyBySku.get(key) || 0 : 0));
    const need = s.line.side === "pair" ? 2 : 1;
    if (enforceStock && remaining < need) {
      toast.error(`لا يوجد مخزون متاح لـ «${s.line.name}»`);
      return;
    }
    const incoming = {
      ...s.line,
      id: lineId(),
      qty: 1,
      branch,
      warehouse:
        s.line.warehouse ||
        resolveProductWarehouseName({ sku: s.line.sku, productId: s.line.productId }) ||
        warehouse,
    };
    const minP = minAllowedPrice(incoming);
    if (minP > 0 && incoming.price < minP - 0.001) {
      toast.error(`السعر أقل من سعر الشراء (${minP.toLocaleString("ar-EG")} ج.م)`);
      return;
    }
    setLines((prev) => {
      const existing = prev.find(
        (l) => l.sku && incoming.sku && l.sku === incoming.sku && l.unit === incoming.unit && !l.serial,
      );
      if (existing) {
        const next = { ...existing, qty: existing.qty + 1 };
        try {
          reserve(next);
        } catch (err) {
          toast.error((err as Error).message);
          return prev;
        }
        return prev.map((l) => (l.id === existing.id ? next : l));
      }
      try {
        reserve(incoming);
      } catch (err) {
        toast.error((err as Error).message);
        return prev;
      }
      return [...prev, incoming];
    });
    setSearch("");
    searchRef.current?.focus();
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = suggestions.find(
      (s) =>
        s.line.sku?.toLowerCase() === q ||
        s.line.productId?.toLowerCase() === q ||
        s.line.supplierCode?.toLowerCase() === q,
    );
    const pick = exact || suggestions[0];
    if (!pick) {
      toast.error("لا يوجد منتج مطابق");
      return;
    }
    addSuggestion(pick);
  };

  const patchQty = (id: string, qty: number) => {
    const nextQty = Math.max(1, qty);
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        if (enforceStock && l.sku) {
          const lineKey = stockKey(l.sku, l.productId);
          const others = prev.reduce((sum, row) => {
            if (stockKey(row.sku, row.productId) !== lineKey || row.id === l.id) return sum;
            return sum + (row.side === "pair" ? row.qty * 2 : row.qty);
          }, 0);
          const perUnit = l.side === "pair" ? 2 : 1;
          const limit = Math.max(0, Math.floor((liveSellable(l.sku, l.productId) - others) / perUnit));
          if (nextQty > limit) {
            toast.error(`الكمية المتاحة من «${l.name}» ${limit.toLocaleString("ar-EG")} فقط`);
            return l;
          }
        }
        const next = { ...l, qty: nextQty };
        try {
          reserve(next);
        } catch (err) {
          toast.error((err as Error).message);
          return l;
        }
        return next;
      }),
    );
  };

  const removeLine = (id: string) => {
    if (useHolds) releaseLineHold(holdSessionId, id);
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const resetCart = () => {
    if (useHolds) releaseSessionHolds(holdSessionId);
    setHoldSessionId(newHoldSessionId());
    setLines([]);
    setDiscountAmount(0);
    setTendered("");
    setNote("");
    setPaymentMethod("cash");
  };

  const belowCost = () => findBelowCostLines(lines);

  const applyRemaining = (remaining: { sku: string; productId?: string; remaining: number }[]) => {
    setLiveQtyBySku((prev) => patchPosLiveQty(prev, remaining));
  };

  return {
    search,
    setSearch,
    searchRef,
    onSearchKey,
    suggestions,
    addSuggestion,
    lines,
    setLines,
    patchQty,
    removeLine,
    resetCart,
    discountAmount,
    setDiscountAmount,
    paymentMethod,
    setPaymentMethod,
    tendered,
    setTendered,
    note,
    setNote,
    totals,
    tenderedNum,
    changeAmount,
    paidTowardInvoice,
    creditAmount,
    paidDefault,
    sellableFor,
    remainingFor,
    confirmBlocked,
    holdSessionId,
    setHoldSessionId,
    liveSellable,
    belowCost,
    bumpStock: () => setStockTick((t) => t + 1),
    applyRemaining,
    enforceStock,
  };
}

export type PosSaleWorkspaceState = ReturnType<typeof usePosSaleWorkspace>;
