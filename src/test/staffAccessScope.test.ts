import { describe, expect, it } from "vitest";
import { filterWarehousesByScope, warehouseAllowed } from "@/lib/accessScope";
import {
  allPermissionsGranted,
  emptyPermissions,
  filterMenuByPermissions,
  firstAllowedStaffPath,
  normalizeAccessScope,
  staffCanAccessPath,
} from "@/lib/permissions";
import type { Warehouse } from "@/lib/warehouses";

const warehouses = [
  { id: "WH-001", code: "MK1", name: "مخزن القاهرة" },
  { id: "WH-002", code: "MK2", name: "مخزن الإسكندرية" },
] as Warehouse[];

describe("staff access scope", () => {
  it("keeps all warehouses when no list is stored (legacy accounts)", () => {
    expect(filterWarehousesByScope(warehouses, {}, false)).toHaveLength(2);
    expect(warehouseAllowed(warehouses[0], {}, false)).toBe(true);
  });

  it("limits warehouses to selected ids", () => {
    const scoped = filterWarehousesByScope(warehouses, { warehouseIds: ["WH-002"] }, false);
    expect(scoped.map((w) => w.id)).toEqual(["WH-002"]);
    expect(warehouseAllowed(warehouses[0], { warehouseIds: ["WH-002"] }, false)).toBe(false);
  });

  it("does not restrict the owner admin", () => {
    const scoped = filterWarehousesByScope(warehouses, { warehouseIds: ["WH-002"] }, true);
    expect(scoped).toHaveLength(2);
  });

  it("allows only selected screens inside a granted module", () => {
    const perms = emptyPermissions(false);
    perms.manageWarehouses = true;
    const scope = { pages: ["/warehouse/receipts", "/warehouse/goods-receipts"] };
    expect(staffCanAccessPath("/warehouse/receipts", perms, scope)).toBe(true);
    expect(staffCanAccessPath("/warehouse/inventory", perms, scope)).toBe(false);
    expect(staffCanAccessPath("/home", perms, scope)).toBe(true);
  });

  it("hides unselected warehouse screens from the menu", () => {
    const perms = emptyPermissions(false);
    perms.manageWarehouses = true;
    const groups = filterMenuByPermissions(
      [
        {
          items: [
            { url: "/warehouse/inventory" },
            { url: "/warehouse/receipts" },
            { url: "/home" },
          ],
        },
      ],
      perms,
      { pages: ["/warehouse/receipts"] },
    );
    expect(groups[0].items.map((i) => i.url)).toEqual(["/warehouse/receipts", "/home"]);
  });

  it("picks the first allowed path after a page restriction", () => {
    const perms = emptyPermissions(false);
    perms.manageWarehouses = true;
    expect(firstAllowedStaffPath(perms, { pages: ["/warehouse/receipts"] })).toBe("/warehouse/receipts");
  });

  it("treats missing accessScope as all entities", () => {
    expect(normalizeAccessScope(undefined)).toEqual({});
    expect(normalizeAccessScope({ warehouseIds: ["WH-001"] }).warehouseIds).toEqual(["WH-001"]);
  });

  it("still grants every page when the module is on and pages are empty", () => {
    const perms = allPermissionsGranted();
    expect(staffCanAccessPath("/sales/invoices", perms)).toBe(true);
    expect(staffCanAccessPath("/warehouse/placement", perms, {})).toBe(true);
  });
});
