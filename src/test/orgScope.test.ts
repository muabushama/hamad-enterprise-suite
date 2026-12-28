import { describe, expect, it } from "vitest";
import { employeeMatchesOrgScope, employeesInOrgScope, inventoryForWorkLocation } from "@/lib/orgScope";
import type { StoredEmployee } from "@/lib/employeesStorage";
import type { WorkLocation } from "@/lib/workLocationsStorage";
import type { DepartmentNode } from "@/lib/departmentsStorage";
import type { InventoryItem } from "@/lib/inventoryStorage";
import type { Warehouse } from "@/lib/warehouses";

const depts: DepartmentNode[] = [
  { id: "d-wh", name: "المخازن", parentId: null },
  { id: "d-wh-rec", name: "الاستلام", parentId: "d-wh" },
  { id: "d-office", name: "المكاتب", parentId: null },
];

const locations: WorkLocation[] = [
  { id: "LOC-WH", name: "مخزن الفرع", kind: "warehouse", activityBranchId: "BR-001", warehouseId: "WH-001", departmentId: "d-wh" },
  { id: "LOC-OFF", name: "مكتب الفرع", kind: "office", activityBranchId: "BR-001", departmentId: "d-office" },
  { id: "LOC-B2", name: "مكتب فرع تاني", kind: "office", activityBranchId: "BR-002" },
];

const warehouses: Warehouse[] = [
  { id: "WH-001", code: "MK126", name: "مخزن رئيسي", rooms: [], branchId: "BR-001" } as Warehouse,
];

function emp(partial: Partial<StoredEmployee> & Pick<StoredEmployee, "id" | "name">): StoredEmployee {
  return {
    department: "",
    position: "",
    phone: "",
    salary: "0",
    joinDate: "2026-01-01",
    status: "active",
    ...partial,
  };
}

describe("orgScope", () => {
  it("keeps warehouse labor out of another branch office", () => {
    const worker = emp({
      id: "E1",
      name: "عامل مخزن",
      activityBranchId: "BR-001",
      assignedWarehouseId: "WH-001",
      workLocationIds: ["LOC-WH"],
      departmentId: "d-wh-rec",
    });
    expect(
      employeeMatchesOrgScope(worker, { workLocationId: "LOC-OFF" }, { locations, departments: depts, warehouses }),
    ).toBe(false);
    expect(
      employeeMatchesOrgScope(worker, { activityBranchId: "BR-002" }, { locations, departments: depts, warehouses }),
    ).toBe(false);
    expect(
      employeeMatchesOrgScope(worker, { activityBranchId: "BR-001", warehouseId: "WH-001" }, { locations, departments: depts, warehouses }),
    ).toBe(true);
  });

  it("includes child department staff when filtering a parent department", () => {
    const worker = emp({
      id: "E2",
      name: "استلام",
      departmentId: "d-wh-rec",
      workLocationIds: ["LOC-WH"],
    });
    const list = employeesInOrgScope({ departmentId: "d-wh" }, [worker], { locations, departments: depts, warehouses });
    expect(list.map((e) => e.id)).toEqual(["E2"]);
  });

  it("lists only inventory of the workplace warehouse", () => {
    const items: InventoryItem[] = [
      { id: "A", name: "صنف أ", category: "", origin: "", warehouseName: "مخزن رئيسي", warehouseCode: "MK126", roomName: "", bayName: "", shelfName: "", qty: 3, unit: "قطعة", minQty: 0, status: "in_stock" },
      { id: "B", name: "صنف ب", category: "", origin: "", warehouseName: "مخزن آخر", warehouseCode: "MK999", roomName: "", bayName: "", shelfName: "", qty: 1, unit: "قطعة", minQty: 0, status: "in_stock" },
    ];
    const scoped = inventoryForWorkLocation(locations[0], items, warehouses);
    expect(scoped.map((i) => i.id)).toEqual(["A"]);
  });

  it("does not treat warehouse.location text as a branch identity", () => {
    const worker = emp({
      id: "E3",
      name: "سائق",
      activityBranchId: "BR-001",
      workLocationIds: ["LOC-WH"],
    });
    expect(
      employeeMatchesOrgScope(worker, { activityBranchId: "القاهرة" }, { locations, departments: depts, warehouses }),
    ).toBe(false);
  });
});
