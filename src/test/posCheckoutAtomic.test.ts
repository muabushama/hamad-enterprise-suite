import { describe, expect, it } from "vitest";
import {
  IsolatedStockLedger,
  InsufficientStockError,
  aggregateCheckoutNeeds,
} from "@/lib/posCheckoutEngine";
import { mergeStockHoldsPreferLocalCart, isDiscountHoldSession } from "@/lib/salesHoldStorage";

describe("isolated POS checkout engine", () => {
  it("lets only one client take the last unit", async () => {
    const ledger = new IsolatedStockLedger({ "SKU-1": 1 });
    const results = await Promise.allSettled([
      ledger.checkout({
        idempotencyKey: "A",
        invoiceId: "POS-A",
        lines: [{ sku: "SKU-1", name: "صنف", qty: 1 }],
      }),
      ledger.checkout({
        idempotencyKey: "B",
        invoiceId: "POS-B",
        lines: [{ sku: "SKU-1", name: "صنف", qty: 1 }],
      }),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const fail = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(fail).toHaveLength(1);
    expect((fail[0] as PromiseRejectedResult).reason).toBeInstanceOf(InsufficientStockError);
    expect(ledger.qty("SKU-1")).toBe(0);
  });

  it("allows two concurrent sales within available stock", async () => {
    const ledger = new IsolatedStockLedger({ "SKU-1": 5 });
    const [a, b] = await Promise.all([
      ledger.checkout({
        idempotencyKey: "A",
        invoiceId: "POS-A",
        lines: [{ sku: "SKU-1", name: "صنف", qty: 2 }],
      }),
      ledger.checkout({
        idempotencyKey: "B",
        invoiceId: "POS-B",
        lines: [{ sku: "SKU-1", name: "صنف", qty: 2 }],
      }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(ledger.qty("SKU-1")).toBe(1);
  });

  it("retries the same idempotency key without a second deduction", async () => {
    const ledger = new IsolatedStockLedger({ "SKU-1": 3 });
    const first = await ledger.checkout({
      idempotencyKey: "same",
      invoiceId: "POS-1",
      lines: [{ sku: "SKU-1", name: "صنف", qty: 2 }],
    });
    const retry = await ledger.checkout({
      idempotencyKey: "same",
      invoiceId: "POS-1",
      lines: [{ sku: "SKU-1", name: "صنف", qty: 2 }],
    });
    expect(first.duplicate).toBeFalsy();
    expect(retry.duplicate).toBe(true);
    expect(ledger.qty("SKU-1")).toBe(1);
  });

  it("does not keep a partial deduction when stock is insufficient", async () => {
    const ledger = new IsolatedStockLedger({ A: 1, B: 1 });
    await expect(
      ledger.checkout({
        idempotencyKey: "X",
        invoiceId: "POS-X",
        lines: [
          { sku: "A", name: "أ", qty: 1 },
          { sku: "B", name: "ب", qty: 2 },
        ],
      })
    ).rejects.toBeInstanceOf(InsufficientStockError);
    expect(ledger.qty("A")).toBe(1);
    expect(ledger.qty("B")).toBe(1);
  });

  it("aggregates duplicate SKUs, pair stock and unit conversion", () => {
    const needs = aggregateCheckoutNeeds([
      { sku: "WH", productId: "P1", name: "جوارب", qty: 1, side: "pair" },
      { sku: "WH", name: "جوارب", qty: 1, unit: "دستة", piecesPerUnit: 12 },
    ]);
    expect(needs).toHaveLength(1);
    expect(needs[0]?.pieces).toBe(14);
    expect(needs[0]?.sideA).toBe(1);
    expect(needs[0]?.sideB).toBe(1);
  });

  it("keeps local cart holds and only merges discount reservations", () => {
    const local = JSON.stringify([
      { id: "h1", sessionId: "HOLD-local", lineId: "l1", sku: "S", productName: "x", qty: 2, createdAt: "" },
      { id: "d1", sessionId: "POSDISC-1", lineId: "l2", sku: "S", productName: "x", qty: 1, createdAt: "" },
    ]);
    const remote = JSON.stringify([
      { id: "h2", sessionId: "HOLD-other", lineId: "l9", sku: "S", productName: "x", qty: 9, createdAt: "" },
      { id: "d1", sessionId: "POSDISC-1", lineId: "l2", sku: "S", productName: "x", qty: 1, createdAt: "" },
    ]);
    const merged = JSON.parse(mergeStockHoldsPreferLocalCart(local, remote)) as Array<{ sessionId: string; id: string }>;
    expect(merged.some((h) => h.sessionId === "HOLD-local")).toBe(true);
    expect(merged.some((h) => h.sessionId === "HOLD-other")).toBe(false);
    expect(merged.some((h) => h.id === "d1")).toBe(true);
    expect(isDiscountHoldSession("POSDISC-1")).toBe(true);
    expect(isDiscountHoldSession("HOLD-local")).toBe(false);
  });
});
