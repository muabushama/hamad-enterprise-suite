import { describe, expect, it } from "vitest";
import { resolveStockEntryMode } from "@/lib/productCatalogStorage";

describe("resolveStockEntryMode", () => {
  it("uses the stored mode when set", () => {
    expect(resolveStockEntryMode({ stockEntryMode: "on_hand" })).toBe("on_hand");
    expect(resolveStockEntryMode({ stockEntryMode: "via_purchase", openingQty: 9 })).toBe("via_purchase");
  });

  it("infers on_hand from existing qty when the field is missing", () => {
    expect(resolveStockEntryMode({ openingQty: 4 })).toBe("on_hand");
    expect(resolveStockEntryMode({ branchStocks: [{ branchId: "b1", qty: 2 }] })).toBe("on_hand");
  });

  it("defaults new products without qty to via_purchase", () => {
    expect(resolveStockEntryMode({})).toBe("via_purchase");
    expect(resolveStockEntryMode({ openingQty: 0, branchStocks: [{ branchId: "b1", qty: 0 }] })).toBe(
      "via_purchase",
    );
  });
});
