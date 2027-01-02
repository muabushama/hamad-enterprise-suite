import { describe, expect, it } from "vitest";
import { unitChoicesForProduct } from "@/lib/invoiceFormUtils";

describe("purchase invoice unit choices", () => {
  it("shows only the product units", () => {
    expect(
      unitChoicesForProduct({
        unit: "قطعة",
        availableUnits: ["قطعة"],
        saleUnits: [{ unitName: "قطعة" }],
      })
    ).toEqual(["قطعة"]);
  });

  it("does not add the global dozen/carton list", () => {
    const choices = unitChoicesForProduct({
      unit: "قطعة",
      saleUnits: [{ unitName: "قطعة" }, { unitName: "دستة" }],
    });
    expect(choices).toEqual(["قطعة", "دستة"]);
    expect(choices).not.toContain("كرتونة");
    expect(choices).not.toContain("جوز");
    expect(choices).not.toContain("أروسة");
  });

  it("keeps a historical unit even if it left the product list", () => {
    expect(
      unitChoicesForProduct({
        unit: "كرتونة",
        saleUnits: [{ unitName: "قطعة" }],
      })
    ).toEqual(["قطعة", "كرتونة"]);
  });

  it("falls back to piece when the product has no units", () => {
    expect(unitChoicesForProduct({})).toEqual(["قطعة"]);
  });
});
