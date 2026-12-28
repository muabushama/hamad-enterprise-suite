import { loadActivityBranches, type ActivityBranch } from "@/lib/activityBranchesStorage";
import {
  departmentAndDescendantIds,
  loadDepartments,
  type DepartmentNode,
} from "@/lib/departmentsStorage";
import {
  employeeWorkLocationIds,
  loadEmployees,
  type StoredEmployee,
} from "@/lib/employeesStorage";
import { loadInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";
import { loadWorkLocations, type WorkLocation } from "@/lib/workLocationsStorage";

export type OrgScope = {
  departmentId?: string;
  activityBranchId?: string;
  warehouseId?: string;
  workLocationId?: string;
};

export function warehousesForActivityBranch(
  branchId: string | undefined,
  branches: ActivityBranch[] = loadActivityBranches(),
  warehouses: Warehouse[] = loadWarehouses(),
): Warehouse[] {
  if (!branchId) return warehouses;
  const branch = branches.find((b) => b.id === branchId);
  return warehouses.filter(
    (w) => w.branchId === branchId || Boolean(branch?.warehouseIds.includes(w.id)),
  );
}

export function workLocationsForActivityBranch(
  branchId: string | undefined,
  locations: WorkLocation[] = loadWorkLocations(),
): WorkLocation[] {
  if (!branchId) return locations;
  return locations.filter((l) => !l.activityBranchId || l.activityBranchId === branchId);
}

function warehouseMatches(item: InventoryItem, warehouse: Warehouse | undefined, loc: WorkLocation): boolean {
  if (!warehouse && !loc.warehouseRef && !loc.warehouseId) return false;
  const codes = new Set(
    [warehouse?.id, warehouse?.code, loc.warehouseId, loc.warehouseRef]
      .map((v) => String(v || "").trim().toUpperCase())
      .filter(Boolean),
  );
  const names = new Set([warehouse?.name, loc.warehouseRef].map((v) => String(v || "").trim()).filter(Boolean));
  const itemCode = String(item.warehouseCode || "").trim().toUpperCase();
  if (itemCode && codes.has(itemCode)) return true;
  if (item.warehouseName && names.has(item.warehouseName)) return true;
  return false;
}

export function inventoryForWorkLocation(
  loc: WorkLocation,
  inventory: InventoryItem[] = loadInventory(),
  warehouses: Warehouse[] = loadWarehouses(),
): InventoryItem[] {
  const warehouse =
    warehouses.find((w) => w.id === loc.warehouseId) ||
    warehouses.find((w) => w.code === loc.warehouseRef) ||
    warehouses.find((w) => w.id === loc.warehouseRef);
  return inventory.filter((item) => warehouseMatches(item, warehouse, loc));
}

export function employeeMatchesOrgScope(
  emp: StoredEmployee,
  scope: OrgScope,
  opts?: {
    locations?: WorkLocation[];
    departments?: DepartmentNode[];
    branches?: ActivityBranch[];
    warehouses?: Warehouse[];
  },
): boolean {
  const locations = opts?.locations ?? loadWorkLocations();
  const departments = opts?.departments ?? loadDepartments([]);
  const locIds = employeeWorkLocationIds(emp);
  const assignedLocs = locations.filter((l) => locIds.includes(l.id));

  if (scope.workLocationId) {
    if (!locIds.includes(scope.workLocationId)) return false;
  }

  if (scope.activityBranchId) {
    const fromEmp = emp.activityBranchId === scope.activityBranchId;
    const fromLoc = assignedLocs.some((l) => l.activityBranchId === scope.activityBranchId);
    const fromWh =
      emp.assignedWarehouseId &&
      warehousesForActivityBranch(scope.activityBranchId, opts?.branches, opts?.warehouses).some(
        (w) => w.id === emp.assignedWarehouseId,
      );
    if (!fromEmp && !fromLoc && !fromWh) return false;
  }

  if (scope.warehouseId) {
    const fromEmp = emp.assignedWarehouseId === scope.warehouseId;
    const fromLoc = assignedLocs.some(
      (l) => l.warehouseId === scope.warehouseId || l.warehouseRef === scope.warehouseId,
    );
    if (!fromEmp && !fromLoc) return false;
  }

  if (scope.departmentId) {
    const tree = departmentAndDescendantIds(departments, scope.departmentId);
    const fromEmp = Boolean(emp.departmentId && tree.has(emp.departmentId));
    const fromLoc = assignedLocs.some((l) => l.departmentId && tree.has(l.departmentId));
    if (!fromEmp && !fromLoc) return false;
  }

  return true;
}

export function employeesInOrgScope(
  scope: OrgScope,
  employees: StoredEmployee[] = loadEmployees([]),
  extras?: Parameters<typeof employeeMatchesOrgScope>[2],
): StoredEmployee[] {
  if (!scope.departmentId && !scope.activityBranchId && !scope.warehouseId && !scope.workLocationId) {
    return employees;
  }
  return employees.filter((emp) => employeeMatchesOrgScope(emp, scope, extras));
}
