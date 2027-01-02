import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import {
  loadWarehouses,
  saveWarehouses,
  notifyWarehousesUpdated,
  type Warehouse,
} from "@/lib/warehouses";

const KEY = "erp_activity_branches_v1";

/** فرع مخزن — يتبعه أكثر من مخزن (نفس بيانات فروع النشاط سابقاً) */
export type ActivityBranch = {
  id: string;
  /** كود الفرع (يدوي أو تلقائي) */
  code: string;
  name: string;
  location?: string;
  notes?: string;
  isActive: boolean;
  /** معرفات المخازن التابعة لهذا الفرع (واحد أو أكثر) */
  warehouseIds: string[];
};

const SEED: ActivityBranch[] = [
  {
    id: "BR-001",
    code: "BR01",
    name: "الفرع الرئيسي - القاهرة",
    location: "القاهرة",
    isActive: true,
    warehouseIds: ["WH-001", "WH-002"],
  },
  {
    id: "BR-002",
    code: "BR02",
    name: "فرع الإسكندرية",
    location: "الإسكندرية",
    isActive: true,
    warehouseIds: ["WH-003"],
  },
];

function normalizeBranch(b: Partial<ActivityBranch> & { id?: string }): ActivityBranch {
  return {
    id: b.id || `BR-${Date.now()}`,
    code: (b.code || "").trim() || "BR00",
    name: (b.name || "").trim() || "فرع",
    location: b.location?.trim() || undefined,
    notes: b.notes?.trim() || undefined,
    isActive: b.isActive !== false,
    warehouseIds: Array.isArray(b.warehouseIds) ? [...new Set(b.warehouseIds.filter(Boolean))] : [],
  };
}

export function loadActivityBranches(): ActivityBranch[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : SEED.map(normalizeBranch);
    const p = JSON.parse(raw) as Partial<ActivityBranch>[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : SEED.map(normalizeBranch);
    return p.map((row) => normalizeBranch(row));
  } catch {
    return isSeedDataDisabled() ? [] : SEED.map(normalizeBranch);
  }
}

export function saveActivityBranches(rows: ActivityBranch[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows.map(normalizeBranch)));
  try {
    window.dispatchEvent(new Event("erp-activity-branches-updated"));
  } catch {
    /* ignore */
  }
}

export function nextBranchId(rows: ActivityBranch[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^BR-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `BR-${String(max + 1).padStart(3, "0")}`;
}

export function nextBranchCode(rows: ActivityBranch[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^BR(\d+)$/i.exec(r.code);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `BR${String(max + 1).padStart(2, "0")}`;
}

export function getBranchById(id: string): ActivityBranch | undefined {
  return loadActivityBranches().find((b) => b.id === id);
}

export function warehousesForBranch(branchId: string): string[] {
  return getBranchById(branchId)?.warehouseIds || [];
}

/**
 * مزامنة ثنائية الاتجاه:
 * - كل مخزن له branchId واحد على الأكثر
 * - كل فرع يحمل قائمة warehouseIds لكل مخازنه
 */
export function reconcileBranchWarehouseLinks(
  branches: ActivityBranch[],
  warehouses: Warehouse[]
): { branches: ActivityBranch[]; warehouses: Warehouse[] } {
  const branchIds = new Set(branches.map((b) => b.id));
  const whMap = new Map(warehouses.map((w) => [w.id, { ...w }]));

  // 1) قوائم الفروع → ضبط branchId على المخازن (المخزن لا يكون في فرعين)
  const claimed = new Map<string, string>(); // warehouseId → branchId
  for (const b of branches) {
    for (const wid of b.warehouseIds || []) {
      if (!whMap.has(wid)) continue;
      if (!claimed.has(wid)) claimed.set(wid, b.id);
    }
  }

  for (const [wid, w] of whMap) {
    if (claimed.has(wid)) {
      w.branchId = claimed.get(wid);
    } else if (w.branchId && branchIds.has(w.branchId)) {
      // يبقى كما هو من حقل المخزن
    } else {
      w.branchId = undefined;
    }
  }

  // 2) أعِد بناء قوائم الفروع من branchId الفعلي للمخازن
  const nextBranches = branches.map((b) => ({
    ...normalizeBranch(b),
    warehouseIds: [...whMap.values()].filter((w) => w.branchId === b.id).map((w) => w.id),
  }));

  return {
    branches: nextBranches,
    warehouses: [...whMap.values()],
  };
}

/** حفظ الفرع مع مخازنه المتعددة ومزامنة حقل branchId على كل مخزن */
export function saveBranchWithWarehouses(
  branch: ActivityBranch,
  warehouseIds: string[],
  allBranches: ActivityBranch[] = loadActivityBranches(),
  allWarehouses: Warehouse[] = loadWarehouses()
): { branches: ActivityBranch[]; warehouses: Warehouse[] } {
  const idSet = new Set(warehouseIds);
  const nextBranches = allBranches.map((b) => {
    if (b.id === branch.id) {
      return normalizeBranch({ ...branch, warehouseIds });
    }
    // انزع المخازن المختارة من أي فرع آخر
    return normalizeBranch({
      ...b,
      warehouseIds: (b.warehouseIds || []).filter((id) => !idSet.has(id)),
    });
  });
  if (!nextBranches.some((b) => b.id === branch.id)) {
    nextBranches.unshift(normalizeBranch({ ...branch, warehouseIds }));
  }

  const nextWh = allWarehouses.map((w) => {
    if (idSet.has(w.id)) return { ...w, branchId: branch.id };
    if (w.branchId === branch.id && !idSet.has(w.id)) return { ...w, branchId: undefined };
    return w;
  });

  const synced = reconcileBranchWarehouseLinks(nextBranches, nextWh);
  saveWarehouses(synced.warehouses);
  notifyWarehousesUpdated();
  saveActivityBranches(synced.branches);
  return synced;
}

/** عند تعيين/تغيير فرع المخزن من شاشة إدارة المخازن */
export function assignWarehouseBranch(
  warehouseId: string,
  branchId: string | undefined,
  allBranches: ActivityBranch[] = loadActivityBranches(),
  allWarehouses: Warehouse[] = loadWarehouses()
): { branches: ActivityBranch[]; warehouses: Warehouse[] } {
  const nextWh = allWarehouses.map((w) =>
    w.id === warehouseId ? { ...w, branchId: branchId || undefined } : w
  );
  const nextBr = allBranches.map((b) => {
    let ids = (b.warehouseIds || []).filter((id) => id !== warehouseId);
    if (branchId && b.id === branchId) ids = [...ids, warehouseId];
    return normalizeBranch({ ...b, warehouseIds: ids });
  });
  const synced = reconcileBranchWarehouseLinks(nextBr, nextWh);
  saveWarehouses(synced.warehouses);
  notifyWarehousesUpdated();
  saveActivityBranches(synced.branches);
  return synced;
}

/** حذف فرع مع فك ارتباط المخازن */
export function deleteBranchAndUnlink(
  branchId: string,
  allBranches: ActivityBranch[] = loadActivityBranches(),
  allWarehouses: Warehouse[] = loadWarehouses()
): { branches: ActivityBranch[]; warehouses: Warehouse[] } {
  const nextBr = allBranches.filter((b) => b.id !== branchId);
  const nextWh = allWarehouses.map((w) =>
    w.branchId === branchId ? { ...w, branchId: undefined } : w
  );
  saveWarehouses(nextWh);
  notifyWarehousesUpdated();
  saveActivityBranches(nextBr);
  return { branches: nextBr, warehouses: nextWh };
}

/** مزامنة كاملة من البيانات المحفوظة (يُستدعى عند فتح الصفحات) */
export function ensureBranchWarehouseSync(): {
  branches: ActivityBranch[];
  warehouses: Warehouse[];
} {
  const synced = reconcileBranchWarehouseLinks(loadActivityBranches(), loadWarehouses());
  const prevB = JSON.stringify(loadActivityBranches());
  const prevW = JSON.stringify(loadWarehouses().map((w) => ({ id: w.id, branchId: w.branchId })));
  const nextB = JSON.stringify(synced.branches);
  const nextW = JSON.stringify(synced.warehouses.map((w) => ({ id: w.id, branchId: w.branchId })));
  if (prevB !== nextB) saveActivityBranches(synced.branches);
  if (prevW !== nextW) {
    saveWarehouses(synced.warehouses);
    notifyWarehousesUpdated();
  }
  return synced;
}

export function branchLabel(branchId?: string): string {
  if (!branchId) return "—";
  const b = getBranchById(branchId);
  return b ? `${b.code} — ${b.name}` : "—";
}

export function activeActivityBranches(rows: ActivityBranch[] = loadActivityBranches()): ActivityBranch[] {
  return rows.filter((b) => b.isActive !== false);
}

export function activityBranchSelectOptions(rows: ActivityBranch[] = loadActivityBranches()) {
  return activeActivityBranches(rows).map((b) => ({
    id: b.id,
    label: `${b.code} — ${b.name}`,
  }));
}

/** توليد باركود رقمي فقط (Code 128) */
export function generateNumericBarcode(seed?: string): string {
  const base = String(Date.now()).slice(-10);
  const extra = String(Math.floor(Math.random() * 90) + 10);
  const digits = `${base}${extra}`.replace(/\D/g, "").slice(0, 12);
  if (seed) {
    const fromSeed = seed.replace(/\D/g, "");
    if (fromSeed.length >= 8) return fromSeed.slice(0, 12);
  }
  return digits.padStart(8, "0");
}
