import { getErpAccessToken } from "@/integrations/supabase/client";
import { hydrateErpAccessToken } from "@/lib/erpAccessClient";
import {
  aggregateCheckoutNeeds,
  piecesPerUnitOf,
  type CheckoutStockLine,
} from "@/lib/posCheckoutEngine";
import {
  buildPosSaleAccounting,
  type PosSaleCommitResult,
} from "@/lib/posSaleCommit";
import type { InvoiceStockLine } from "@/lib/invoiceStockOps";
import type { SalesInvoiceRow } from "@/lib/salesInvoicesStorage";

export const POS_CHECKOUT_IDEMPOTENCY_PREFIX = "erp_pos_idempotency_v1:";

export function posIdempotencyStorageKey(invoiceId: string) {
  return `${POS_CHECKOUT_IDEMPOTENCY_PREFIX}${invoiceId}`;
}

export function getOrCreatePosIdempotencyKey(invoiceId: string): string {
  if (typeof sessionStorage === "undefined") return invoiceId;
  const storageKey = posIdempotencyStorageKey(invoiceId);
  const existing = sessionStorage.getItem(storageKey);
  if (existing) return existing;
  const created =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${invoiceId}-${Date.now()}`;
  sessionStorage.setItem(storageKey, created);
  return created;
}

export function clearPosIdempotencyKey(invoiceId: string) {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(posIdempotencyStorageKey(invoiceId));
}

function checkoutLines(items: InvoiceStockLine[]): CheckoutStockLine[] {
  return items.map((item) => ({
    sku: item.sku,
    productId: item.productId,
    name: item.name,
    qty: item.qty,
    unit: item.unit,
    piecesPerUnit: piecesPerUnitOf({
      qty: item.qty,
      name: item.name,
      unit: item.unit,
      saleUnits: item.saleUnits,
    }),
    saleUnits: item.saleUnits,
    side: item.side,
    sideKind: item.sideKind,
  }));
}

function parseInsufficient(message: string): string {
  if (message.startsWith("INSUFFICIENT_STOCK:")) {
    const parts = message.split(":");
    const sku = parts[1] || "";
    const available = parts[2] || "0";
    const need = parts[3] || "";
    const name = parts[4] || sku;
    return `الصنف «${name}» غير متاح إلا ${Number(available).toLocaleString("ar-EG")} — المطلوب ${need}`;
  }
  return message;
}

function isAmbiguousNetworkError(error: unknown): boolean {
  const message = String((error as Error)?.message || error || "");
  return /fetch|network|Failed to fetch|timeout|abort|503|502|504|PGRST301/i.test(message);
}

export async function commitPosSaleAuthoritative(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
  idempotencyKey: string;
}): Promise<PosSaleCommitResult & { duplicate?: boolean; fromServer?: boolean }> {
  assertCloudOrLocal(params.items);
  hydrateErpAccessToken({ resumeCloud: false });
  if (!getErpAccessToken()) {
    if (import.meta.env.MODE === "test") {
      const { commitPosSale } = await import("@/lib/posSaleCommit");
      return commitPosSale(params);
    }
    throw new Error("يلزم تسجيل الدخول لإتمام البيع على الخادم.");
  }
  return commitPosSaleViaRpc(params);
}

function assertCloudOrLocal(items: InvoiceStockLine[]) {
  if (!items.length) throw new Error("أضف أصنافاً إلى السلة");
}

async function commitPosSaleViaRpc(params: {
  invoice: SalesInvoiceRow;
  items: InvoiceStockLine[];
  customer: { id: string; name: string };
  idempotencyKey: string;
}): Promise<PosSaleCommitResult & { duplicate?: boolean; fromServer?: boolean }> {
  const lines = checkoutLines(params.items);
  if (!aggregateCheckoutNeeds(lines).length) {
    throw new Error("أضف أصنافاً إلى السلة");
  }
  const accounting = buildPosSaleAccounting(params);
  const payload = {
    invoice: { ...params.invoice, channel: "pos" as const },
    items: lines,
    customer: params.customer,
    journals: accounting.journals,
    treasury: accounting.treasury,
  };

  const { posCheckout } = await import("@/lib/db/write");
  const { hydrateDomain } = await import("@/lib/db/hydrate");
  let data: unknown;
  try {
    data = await posCheckout(params.idempotencyKey, payload);
  } catch (error) {
    const message = String((error as Error)?.message || error || "");
    if (/INSUFFICIENT_STOCK/i.test(message)) {
      throw new Error(parseInsufficient(message));
    }
    if (/42501|not authorized/i.test(message)) {
      throw new Error("لا صلاحية لإتمام البيع على السحابة.");
    }
    if (isAmbiguousNetworkError(error)) {
      throw new Error(`NETWORK_AMBIGUOUS:${message}`);
    }
    throw new Error(message || "فشل إتمام البيع على السحابة");
  }

  const body = data as {
    ok?: boolean;
    duplicate?: boolean;
    invoice?: SalesInvoiceRow;
    remaining?: PosSaleCommitResult["remaining"];
    deducted?: number;
  } | null;

  if (!body?.ok) {
    throw new Error("فشل إتمام البيع على السحابة");
  }

  await Promise.all([
    hydrateDomain("erp_pos_invoice_rows_v1"),
    hydrateDomain("erp_sales_invoice_rows_v1"),
    hydrateDomain("erp_stock_movements_v1"),
    hydrateDomain("erp_inventory_v1"),
    hydrateDomain("erp_journal_entries_v3"),
    hydrateDomain("erp_treasury_transactions_v1"),
  ]).catch(() => undefined);

  return {
    remaining: body.remaining || [],
    deducted: Number(body.deducted) || 0,
    journalPosted: true,
    receiptPosted: Boolean(accounting.treasury),
    errors: [],
    duplicate: Boolean(body.duplicate),
    fromServer: true,
  };
}

export function isRetryableCheckoutError(message: string): boolean {
  return message.startsWith("NETWORK_AMBIGUOUS:");
}
