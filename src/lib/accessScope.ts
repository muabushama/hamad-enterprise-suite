import { loadActivityBranches, type ActivityBranch } from "@/lib/activityBranchesStorage";
import { loadDepartments, type DepartmentNode } from "@/lib/departmentsStorage";
import type { AccessScope } from "@/lib/permissions";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";
import { loadWorkLocations, type WorkLocation } from "@/lib/workLocationsStorage";

function norm(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function allowedSet(ids: string[] | undefined) {
  return new Set((ids || []).map(norm).filter(Boolean));
}

export function warehouseAllowed(
  warehouse: Pick<Warehouse, "id" | "code" | "name"> | undefined | null,
  scope: AccessScope | undefined,
  isAdmin: boolean,
): boolean {
  if (isAdmin || !scope || !Array.isArray(scope.warehouseIds)) return true;
  if (!warehouse) return false;
  const allowed = allowedSet(scope.warehouseIds);
  if (!allowed.size) return false;
  return [warehouse.id, warehouse.code, warehouse.name].some((v) => allowed.has(norm(v)));
}

export function filterWarehousesByScope(
  warehouses: Warehouse[] = loadWarehouses(),
  scope?: AccessScope,
  isAdmin = false,
): Warehouse[] {
  if (isAdmin || !scope || !Array.isArray(scope.warehouseIds)) return warehouses;
  return warehouses.filter((w) => warehouseAllowed(w, scope, false));
}

export function warehouseNameAllowed(
  name: string | undefined,
  warehouses: Warehouse[],
  scope: AccessScope | undefined,
  isAdmin: boolean,
): boolean {
  if (isAdmin || !scope || !Array.isArray(scope.warehouseIds)) return true;
  const match =
    warehouses.find((w) => w.name === name) ||
    warehouses.find((w) => w.code === name) ||
    warehouses.find((w) => w.id === name);
  return warehouseAllowed(match, scope, false);
}

export function branchAllowed(
  branchId: string | undefined,
  scope: AccessScope | undefined,
  isAdmin: boolean,
): boolean {
  if (isAdmin || !scope || !Array.isArray(scope.branchIds)) return true;
  if (!branchId) return false;
  return allowedSet(scope.branchIds).has(norm(branchId));
}

export function filterBranchesByScope(
  branches: ActivityBranch[] = loadActivityBranches(),
  scope?: AccessScope,
  isAdmin = false,
): ActivityBranch[] {
  if (isAdmin || !scope || !Array.isArray(scope.branchIds)) return branches;
  return branches.filter((b) => branchAllowed(b.id, scope, false));
}

export function locationAllowed(
  locationId: string | undefined,
  scope: AccessScope | undefined,
  isAdmin: boolean,
): boolean {
  if (isAdmin || !scope || !Array.isArray(scope.locationIds)) return true;
  if (!locationId) return false;
  return allowedSet(scope.locationIds).has(norm(locationId));
}

export function filterLocationsByScope(
  locations: WorkLocation[] = loadWorkLocations(),
  scope?: AccessScope,
  isAdmin = false,
): WorkLocation[] {
  if (isAdmin || !scope || !Array.isArray(scope.locationIds)) return locations;
  return locations.filter((l) => locationAllowed(l.id, scope, false));
}

export function departmentAllowed(
  departmentId: string | undefined,
  scope: AccessScope | undefined,
  isAdmin: boolean,
): boolean {
  if (isAdmin || !scope || !Array.isArray(scope.departmentIds)) return true;
  if (!departmentId) return false;
  return allowedSet(scope.departmentIds).has(norm(departmentId));
}

export function filterDepartmentsByScope(
  departments: DepartmentNode[] = loadDepartments([]),
  scope?: AccessScope,
  isAdmin = false,
): DepartmentNode[] {
  if (isAdmin || !scope || !Array.isArray(scope.departmentIds)) return departments;
  return departments.filter((d) => departmentAllowed(d.id, scope, false));
}

export function flattenDepartments(nodes: DepartmentNode[], parentId: string | null = null, depth = 0): { id: string; name: string; depth: number }[] {
  return nodes
    .filter((n) => n.parentId === parentId)
    .flatMap((n) => [{ id: n.id, name: n.name, depth }, ...flattenDepartments(nodes, n.id, depth + 1)]);
}
