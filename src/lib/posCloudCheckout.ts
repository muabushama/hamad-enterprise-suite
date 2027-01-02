import { getErpAccessToken, supabase } from "@/integrations/supabase/client";
import {
  adoptAuthoritativeCloudRows,
  getCloudWorkspaceId,
  hasCloudSync,
  type CloudSyncKvRow,
} from "@/lib/cloudSync";
import { hydrateErpAccessToken } from "@/lib/erpAccessClient";
import {
  aggregateCheckoutNeeds,
  piecesPerUnitOf,
  type CheckoutStockLine,
} from "@/lib/posCheckoutEngine";
import {
  buildPosSaleAccounting,
  commitPosSale,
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
  const hasToken = Boolean(getErpAccessToken());
  const cloud = hasCloudSync();
  const path = !cloud ? "local-no-cloud" : !hasToken ? "local-no-token" : "rpc";
  if (path !== "rpc") {
    return commitPosSale(params);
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
  if (!getErpAccessToken()) {
    return commitPosSale(params);
  }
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

  const { data, error } = await supabase.rpc("erp_pos_checkout", {
    p_workspace_id: getCloudWorkspaceId(),
    p_idempotency_key: params.idempotencyKey,
    p_payload: payload,
  });

  if (error) {
    const message = String(error.message || "");
    if (/Could not find the function|PGRST202|404/i.test(message)) {
      console.warn("[posCheckout] erp_pos_checkout RPC missing; local commit until migration is applied");
      return commitPosSale(params);
    }
    if (/INSUFFICIENT_STOCK/i.test(message) || /P0001/.test(error.code || "")) {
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
    kv_rows?: CloudSyncKvRow[];
  } | null;

  if (!body?.ok) {
    throw new Error("فشل إتمام البيع على السحابة");
  }

  if (Array.isArray(body.kv_rows) && body.kv_rows.length) {
    adoptAuthoritativeCloudRows(body.kv_rows);
  }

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
