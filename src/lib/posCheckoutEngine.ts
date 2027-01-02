/** تجميع حاجة المخزون لفاتورة نقطة البيع — نفس قواعد السيرفر. */

export type CheckoutSide = "a" | "b" | "pair";

export type CheckoutStockLine = {
  sku?: string;
  productId?: string;
  name: string;
  qty: number;
  unit?: string;
  piecesPerUnit?: number;
  saleUnits?: Array<{ unitName?: string; piecesPerUnit?: number }>;
  side?: CheckoutSide;
  sideKind?: string;
};

export type AggregatedStockNeed = {
  sku: string;
  productId?: string;
  name: string;
  pieces: number;
  sideA: number;
  sideB: number;
};

export type StockBalance = {
  qty: number;
  sideA: number;
  sideB: number;
};

export type CheckoutCommitResult = {
  ok: true;
  duplicate?: boolean;
  remaining: Array<{ sku: string; productId?: string; remaining: number }>;
  deducted: number;
};

export class InsufficientStockError extends Error {
  sku: string;
  available: number;
  need: number;
  constructor(sku: string, available: number, need: number, name?: string) {
    super(
      `INSUFFICIENT_STOCK:${sku}:${available}:${need}:${name || sku}`
    );
    this.name = "InsufficientStockError";
    this.sku = sku;
    this.available = available;
    this.need = need;
  }
}

export function piecesPerUnitOf(line: CheckoutStockLine): number {
  const unit = String(line.unit || "قطعة").trim();
  const listed = Number(line.piecesPerUnit);
  if (Number.isFinite(listed) && listed > 0) return listed;
  const hit = (line.saleUnits || []).find((u) => String(u.unitName || "").trim() === unit);
  const fromUnits = Number(hit?.piecesPerUnit);
  if (Number.isFinite(fromUnits) && fromUnits > 0) return fromUnits;
  return 1;
}

export function canonicalSkuOf(
  line: Pick<CheckoutStockLine, "sku" | "productId">,
  aliases?: Record<string, string>
): string {
  const raw = String(line.sku || line.productId || "").trim();
  if (!raw) return "";
  const mapped = aliases?.[raw] || aliases?.[raw.toLowerCase()];
  return String(mapped || raw).trim();
}

export function stockNeedForLine(
  line: CheckoutStockLine,
  aliases?: Record<string, string>
): AggregatedStockNeed | null {
  const sku = canonicalSkuOf(line, aliases);
  if (!sku || line.qty <= 0) return null;
  const base = Math.round(line.qty * piecesPerUnitOf(line) * 1000) / 1000;
  const pair = line.side === "pair";
  return {
    sku,
    productId: line.productId,
    name: line.name,
    pieces: pair ? base * 2 : base,
    sideA: line.side === "a" || pair ? line.qty : 0,
    sideB: line.side === "b" || pair ? line.qty : 0,
  };
}

export function aggregateCheckoutNeeds(
  lines: CheckoutStockLine[],
  aliases?: Record<string, string>
): AggregatedStockNeed[] {
  const map = new Map<string, AggregatedStockNeed>();
  for (const line of lines) {
    const need = stockNeedForLine(line, aliases);
    if (!need) continue;
    const prev = map.get(need.sku);
    if (!prev) {
      map.set(need.sku, { ...need });
      continue;
    }
    prev.pieces += need.pieces;
    prev.sideA += need.sideA;
    prev.sideB += need.sideB;
    if (!prev.productId && need.productId) prev.productId = need.productId;
  }
  return [...map.values()].sort((a, b) => a.sku.localeCompare(b.sku));
}

function cloneBalances(src: Map<string, StockBalance>): Map<string, StockBalance> {
  const next = new Map<string, StockBalance>();
  for (const [sku, row] of src) next.set(sku, { ...row });
  return next;
}

/**
 * مخزن ذري معزول للاختبارات — يحاكي قفل الصف: عملية واحدة في اللحظة.
 * لا يكتب على قاعدة الإنتاج.
 */
export class IsolatedStockLedger {
  private balances: Map<string, StockBalance>;
  private commits = new Map<string, CheckoutCommitResult>();
  private invoices = new Set<string>();
  private tail: Promise<void> = Promise.resolve();

  constructor(opening: Record<string, Partial<StockBalance> | number> = {}) {
    this.balances = new Map();
    for (const [sku, value] of Object.entries(opening)) {
      if (typeof value === "number") {
        this.balances.set(sku, { qty: value, sideA: 0, sideB: 0 });
      } else {
        this.balances.set(sku, {
          qty: Number(value.qty) || 0,
          sideA: Number(value.sideA) || 0,
          sideB: Number(value.sideB) || 0,
        });
      }
    }
  }

  qty(sku: string): number {
    return this.balances.get(sku)?.qty ?? 0;
  }

  private exclusive<T>(fn: () => T): Promise<T> {
    const run = this.tail.then(fn);
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  checkout(params: {
    idempotencyKey: string;
    invoiceId: string;
    lines: CheckoutStockLine[];
    aliases?: Record<string, string>;
  }): Promise<CheckoutCommitResult> {
    return this.exclusive(() => {
      const existing = this.commits.get(params.idempotencyKey);
      if (existing) return { ...existing, duplicate: true };
      if (this.invoices.has(params.invoiceId)) {
        const hit = [...this.commits.values()].find((row) =>
          row.remaining.some((r) => r.sku)
        );
        if (hit) return { ...hit, duplicate: true };
      }

      const needs = aggregateCheckoutNeeds(params.lines, params.aliases);
      if (!needs.length) throw new Error("أضف أصنافاً إلى السلة");

      const next = cloneBalances(this.balances);
      for (const need of needs) {
        const cur = next.get(need.sku) || { qty: 0, sideA: 0, sideB: 0 };
        if (cur.qty + 0.001 < need.pieces) {
          throw new InsufficientStockError(need.sku, cur.qty, need.pieces, need.name);
        }
        if (need.sideA && cur.sideA + 0.001 < need.sideA) {
          throw new InsufficientStockError(need.sku, cur.sideA, need.sideA, need.name);
        }
        if (need.sideB && cur.sideB + 0.001 < need.sideB) {
          throw new InsufficientStockError(need.sku, cur.sideB, need.sideB, need.name);
        }
        next.set(need.sku, {
          qty: Math.round((cur.qty - need.pieces) * 1000) / 1000,
          sideA: Math.max(0, cur.sideA - need.sideA),
          sideB: Math.max(0, cur.sideB - need.sideB),
        });
      }

      this.balances = next;
      this.invoices.add(params.invoiceId);
      const remaining = needs.map((need) => ({
        sku: need.sku,
        productId: need.productId,
        remaining: this.qty(need.sku),
      }));
      const result: CheckoutCommitResult = {
        ok: true,
        remaining,
        deducted: needs.length,
      };
      this.commits.set(params.idempotencyKey, result);
      return result;
    });
  }
}
