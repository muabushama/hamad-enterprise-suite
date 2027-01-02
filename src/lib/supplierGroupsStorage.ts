import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_supplier_groups_v1";

export type SupplierGroup = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  notes?: string;
};

const DEFAULT_GROUPS: SupplierGroup[] = [
  { id: "sug-local", name: "توريد محلي", active: true, sortOrder: 1 },
  { id: "sug-import", name: "استيراد", active: true, sortOrder: 2 },
  { id: "sug-cash", name: "كاش عند الاستلام", active: true, sortOrder: 3 },
  { id: "sug-credit", name: "آجل شهري", active: true, sortOrder: 4 },
];

function normalize(g: Partial<SupplierGroup>, index = 0): SupplierGroup {
  return {
    id: g.id || nextSupplierGroupId([]),
    name: (g.name || "").trim() || `طريقة توريد ${index + 1}`,
    active: g.active !== false,
    sortOrder: typeof g.sortOrder === "number" ? g.sortOrder : index + 1,
    notes: g.notes,
  };
}

export function loadSupplierGroups(): SupplierGroup[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalize);
    const p = JSON.parse(raw) as Partial<SupplierGroup>[];
    if (!Array.isArray(p) || !p.length) {
      return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalize);
    }
    return p.map((g, i) => normalize(g, i)).sort((a, b) => a.sortOrder - b.sortOrder);
  } catch {
    return isSeedDataDisabled() ? [] : DEFAULT_GROUPS.map(normalize);
  }
}

export function saveSupplierGroups(rows: SupplierGroup[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows.map((g, i) => normalize(g, i))));
}

export function nextSupplierGroupId(rows: SupplierGroup[]): string {
  return `sug-${Date.now().toString(36)}-${rows.length + 1}`;
}

export function activeSupplierGroupNames(): string[] {
  return loadSupplierGroups()
    .filter((g) => g.active)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((g) => g.name);
}
