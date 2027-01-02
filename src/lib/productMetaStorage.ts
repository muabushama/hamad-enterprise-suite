import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const UNITS_KEY = "erp_product_units_v1";
const BRANDS_KEY = "erp_product_brands_v2";
const BRANDS_KEY_LEGACY = "erp_product_brands_v1";

export type UnitInnerLink = {
  /** معرّف الوحدة الداخلية */
  unitId?: string;
  /** اسم الوحدة الداخلية (للتوافق والعرض) */
  unitName: string;
  /** الكمية من الوحدة الداخلية داخل الوحدة الأب */
  qty: number;
};

export type ProductUnit = {
  id: string;
  name: string;
  shortName: string;
  /**
   * عدد القطع الأساسية داخل هذه الوحدة (محسوب من الوحدات الداخلية إن وُجدت).
   * مثال: دستة = 12، كرتونة = 144، قطعة = 1
   */
  piecesPerUnit: number;
  /** سماح بكسور: نعم / لا */
  allowFractions?: boolean;
  /**
   * وحدات داخلية مربوطة: مثال كرتونة ← 12 دستة، دستة ← 12 قطعة
   * تُحسب منها القطع الكلية تلقائياً.
   */
  innerUnits?: UnitInnerLink[];
  /**
   * للجوز فقط: matched = يمين+يمين أو شمال+شمال، mixed = يمين+شمال
   */
  pairKind?: "matched" | "mixed";
};

/** مستوى التفريعة داخل العلامة */
export type BrandNodeLevel = "type" | "model" | "series" | "variant" | "custom";

export const BRAND_LEVEL_LABELS: Record<BrandNodeLevel, string> = {
  type: "نوع",
  model: "موديل",
  series: "سلسلة",
  variant: "متغير",
  custom: "تفريعة",
};

/** عقدة في شجرة العلامة: نوع ← موديل ← سلسلة ← … */
export type BrandTreeNode = {
  id: string;
  name: string;
  level: BrandNodeLevel;
  children: BrandTreeNode[];
};

export type ProductBrand = {
  id: string;
  name: string;
  description?: string;
  /** الأنواع ثم الموديلات ثم أي تفريعات أعمق */
  children: BrandTreeNode[];
};

export const DEFAULT_UNITS: ProductUnit[] = [
  { id: "U-1", name: "قطعة", shortName: "ق", piecesPerUnit: 1, allowFractions: false },
  { id: "U-2", name: "دستة", shortName: "دستة", piecesPerUnit: 12, allowFractions: false },
  { id: "U-half", name: "نص دستة", shortName: "نص دستة", piecesPerUnit: 6, allowFractions: false },
  { id: "U-3", name: "جوز", shortName: "جوز", piecesPerUnit: 2, allowFractions: false, pairKind: "mixed" },
  { id: "U-5", name: "أروسة", shortName: "أروسة", piecesPerUnit: 6, allowFractions: false },
  { id: "U-6", name: "كرتونة", shortName: "كرت", piecesPerUnit: 144, allowFractions: false },
  { id: "U-7", name: "كيلوجرام", shortName: "كجم", piecesPerUnit: 1, allowFractions: true },
];

export const DEFAULT_BRANDS: ProductBrand[] = [
  {
    id: "B-1",
    name: "TechMotor",
    description: "محركات ومعدات",
    children: [
      {
        id: "BT-1",
        name: "محركات كهربائية",
        level: "type",
        children: [
          {
            id: "BM-1",
            name: "HP-5",
            level: "model",
            children: [
              { id: "BS-1", name: "سلسلة A", level: "series", children: [] },
            ],
          },
        ],
      },
      {
        id: "BT-2",
        name: "قطع غيار",
        level: "type",
        children: [{ id: "BM-2", name: "فلاتر", level: "model", children: [] }],
      },
    ],
  },
];

function normalizeUnit(u: Partial<ProductUnit> & { name?: string }): ProductUnit {
  const pieces = Number(u.piecesPerUnit);
  const innerUnits = Array.isArray(u.innerUnits)
    ? u.innerUnits
        .map((x) => ({
          unitId: x.unitId,
          unitName: (x.unitName || "").trim(),
          qty: Math.max(1, Number(x.qty) || 1),
        }))
        .filter((x) => x.unitName)
    : undefined;
  return {
    id: u.id || metaId("U"),
    name: (u.name || "").trim() || "وحدة",
    shortName: (u.shortName || "").trim(),
    piecesPerUnit: Number.isFinite(pieces) && pieces > 0 ? pieces : 1,
    allowFractions: u.allowFractions === true,
    innerUnits: innerUnits?.length ? innerUnits : undefined,
    pairKind: u.pairKind === "matched" || u.pairKind === "mixed" ? u.pairKind : undefined,
  };
}

/**
 * يحسب عدد القطع الأساسية لوحدة من شجرة الوحدات الداخلية.
 * كرتونة فيها 12 دستة، والدستة فيها 12 قطعة → 144.
 */
export function computePiecesPerUnit(
  unit: ProductUnit,
  all: ProductUnit[],
  seen: Set<string> = new Set()
): number {
  if (seen.has(unit.id)) return Math.max(1, unit.piecesPerUnit || 1);
  seen.add(unit.id);
  const inners = unit.innerUnits || [];
  if (!inners.length) return Math.max(1, unit.piecesPerUnit || 1);
  let total = 0;
  for (const inner of inners) {
    const child =
      all.find((u) => (inner.unitId && u.id === inner.unitId) || u.name === inner.unitName) ||
      null;
    const childPieces = child ? computePiecesPerUnit(child, all, new Set(seen)) : 1;
    total += Math.max(1, inner.qty || 1) * childPieces;
  }
  return Math.max(1, total || unit.piecesPerUnit || 1);
}

/** يعيد حساب piecesPerUnit لكل الوحدات من الروابط الداخلية */
export function recomputeAllUnitPieces(units: ProductUnit[]): ProductUnit[] {
  return units.map((u) => ({
    ...u,
    piecesPerUnit: computePiecesPerUnit(u, units),
  }));
}

/** وصف مختصر للوحدات الداخلية للعرض */
export function formatInnerUnitsLabel(unit: ProductUnit): string {
  const inners = unit.innerUnits || [];
  if (!inners.length) return `= ${unit.piecesPerUnit} قطعة`;
  const parts = inners.map((i) => `${i.qty} ${i.unitName}`);
  return `يحتوي: ${parts.join(" + ")} ← ${unit.piecesPerUnit} قطعة`;
}

export function isPieceUnit(unit: Pick<ProductUnit, "name" | "id">): boolean {
  const n = (unit.name || "").trim();
  return n === "قطعة" || n === "قطعه" || unit.id === "U-1";
}

/** يحول عدد القطع إلى وحدات أعلى (12 قطعة = 1 دستة) */
export function describePiecesAsUnits(pieces: number, units?: ProductUnit[]): string {
  const all = units ?? loadUnits();
  const qty = Math.max(0, Number(pieces) || 0);
  if (!qty) return "";
  const ranked = [...all]
    .filter((u) => !isPieceUnit(u) && u.piecesPerUnit > 1)
    .sort((a, b) => b.piecesPerUnit - a.piecesPerUnit);
  const parts: string[] = [];
  let remaining = qty;
  for (const u of ranked) {
    const n = Math.floor(remaining / u.piecesPerUnit);
    if (n <= 0) continue;
    parts.push(`${n} ${u.name}`);
    remaining -= n * u.piecesPerUnit;
  }
  if (remaining > 0) parts.push(`${remaining} قطعة`);
  return parts.join(" + ");
}

function normalizeNode(n: Partial<BrandTreeNode> & { name?: string }): BrandTreeNode {
  const level = (n.level as BrandNodeLevel) || "custom";
  return {
    id: n.id || metaId("BN"),
    name: (n.name || "").trim() || "بدون اسم",
    level: ["type", "model", "series", "variant", "custom"].includes(level) ? level : "custom",
    children: Array.isArray(n.children) ? n.children.map(normalizeNode) : [],
  };
}

function normalizeBrand(b: Partial<ProductBrand> & { name?: string }): ProductBrand {
  return {
    id: b.id || metaId("B"),
    name: (b.name || "").trim() || "علامة",
    description: b.description?.trim() || undefined,
    children: Array.isArray(b.children) ? b.children.map(normalizeNode) : [],
  };
}

export function loadUnits(fallback: ProductUnit[] = DEFAULT_UNITS): ProductUnit[] {
  try {
    const raw = readBusinessRaw(UNITS_KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const p = JSON.parse(raw) as Partial<ProductUnit>[];
    if (!Array.isArray(p)) return isSeedDataDisabled() ? [] : fallback;
    return recomputeAllUnitPieces(p.map((row) => normalizeUnit(row)));
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveUnits(rows: ProductUnit[]) {
  if (rows.length > 0) markSystemDataActive();
  const piece = DEFAULT_UNITS.find((u) => isPieceUnit(u))!;
  const withPiece = rows.some(isPieceUnit) ? rows : [piece, ...rows];
  const normalized = recomputeAllUnitPieces(withPiece.map(normalizeUnit));
  void writeBusinessRaw(UNITS_KEY, JSON.stringify(normalized));
  try {
    window.dispatchEvent(new CustomEvent("erp-units-changed"));
  } catch {
    /* ignore */
  }
}

export function unitLabelsForIds(ids: string[] | undefined, units: ProductUnit[] = loadUnits()): string[] {
  if (!ids?.length) return [];
  const map = new Map(units.map((u) => [u.id, u.name]));
  return [...new Set(ids.map((id) => map.get(id) || "").filter(Boolean))];
}

export function findUnitByName(name: string): ProductUnit | undefined {
  const n = name.trim();
  return loadUnits().find((u) => u.name === n || u.shortName === n);
}

export function piecesForUnitName(name: string): number {
  return findUnitByName(name)?.piecesPerUnit ?? 1;
}

export function loadBrands(fallback: ProductBrand[] = DEFAULT_BRANDS): ProductBrand[] {
  try {
    let raw = readBusinessRaw(BRANDS_KEY);
    if (!raw) {
      // ترحيل من الإصدار القديم بدون شجرة
      const legacy = readBusinessRaw(BRANDS_KEY_LEGACY);
      if (legacy) {
        const old = JSON.parse(legacy) as Partial<ProductBrand>[];
        if (Array.isArray(old) && old.length) {
          const migrated = old.map((b) => normalizeBrand({ ...b, children: b.children || [] }));
          saveBrands(migrated);
          return migrated;
        }
      }
      return isSeedDataDisabled() ? [] : fallback;
    }
    const p = JSON.parse(raw) as Partial<ProductBrand>[];
    return Array.isArray(p) ? p.map(normalizeBrand) : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveBrands(rows: ProductBrand[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(BRANDS_KEY, JSON.stringify(rows.map(normalizeBrand)));
}

export function findBrandById(id: string): ProductBrand | undefined {
  return loadBrands().find((b) => b.id === id);
}

export function findBrandByName(name: string): ProductBrand | undefined {
  const n = name.trim();
  return loadBrands().find((b) => b.name === n);
}

/** ابحث عن عقدة داخل شجرة العلامة */
export function findBrandNode(
  nodes: BrandTreeNode[],
  id: string
): BrandTreeNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findBrandNode(n.children, id);
    if (found) return found;
  }
  return undefined;
}

/** أبناء مباشرة لعقدة (أو جذر العلامة إن لم يُمرَّر parentId) */
export function brandChildrenOf(
  brand: ProductBrand,
  parentId?: string | null
): BrandTreeNode[] {
  if (!parentId) return brand.children;
  const node = findBrandNode(brand.children, parentId);
  return node?.children ?? [];
}

/** أسماء مسار التفريعات من قائمة المعرفات */
export function brandPathNames(brand: ProductBrand, nodeIds: string[]): string[] {
  const names: string[] = [];
  let nodes = brand.children;
  for (const id of nodeIds) {
    const n = nodes.find((x) => x.id === id);
    if (!n) break;
    names.push(n.name);
    nodes = n.children;
  }
  return names;
}

/** نص العرض الكامل: علامة ← نوع ← موديل … */
export function formatBrandPath(
  brandId?: string,
  nodeIds?: string[],
  fallbackName?: string
): string {
  const brand = brandId ? findBrandById(brandId) : fallbackName ? findBrandByName(fallbackName) : undefined;
  if (!brand) return fallbackName || "";
  const parts = [brand.name, ...brandPathNames(brand, nodeIds || [])];
  return parts.filter(Boolean).join(" ← ");
}

/** المستوى المقترح للطفل التالي */
export function nextBrandLevel(parentLevel?: BrandNodeLevel | null): BrandNodeLevel {
  if (!parentLevel) return "type";
  if (parentLevel === "type") return "model";
  if (parentLevel === "model") return "series";
  if (parentLevel === "series") return "variant";
  return "custom";
}

export function metaId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

/** تحديث شجرة العلامة بإضافة/تعديل/حذف عقدة */
export function updateBrandTree(
  brands: ProductBrand[],
  brandId: string,
  updater: (children: BrandTreeNode[]) => BrandTreeNode[]
): ProductBrand[] {
  return brands.map((b) => (b.id === brandId ? { ...b, children: updater(b.children) } : b));
}

export function mapBrandNodes(
  nodes: BrandTreeNode[],
  fn: (n: BrandTreeNode, depth: number) => BrandTreeNode,
  depth = 0
): BrandTreeNode[] {
  return nodes.map((n) => {
    const mapped = fn(n, depth);
    return { ...mapped, children: mapBrandNodes(n.children, fn, depth + 1) };
  });
}

export function addChildToBrandTree(
  nodes: BrandTreeNode[],
  parentId: string | null,
  child: BrandTreeNode
): BrandTreeNode[] {
  if (!parentId) return [...nodes, child];
  return nodes.map((n) => {
    if (n.id === parentId) return { ...n, children: [...n.children, child] };
    return { ...n, children: addChildToBrandTree(n.children, parentId, child) };
  });
}

export function removeFromBrandTree(nodes: BrandTreeNode[], nodeId: string): BrandTreeNode[] {
  return nodes
    .filter((n) => n.id !== nodeId)
    .map((n) => ({ ...n, children: removeFromBrandTree(n.children, nodeId) }));
}

export function renameInBrandTree(
  nodes: BrandTreeNode[],
  nodeId: string,
  name: string
): BrandTreeNode[] {
  return nodes.map((n) =>
    n.id === nodeId
      ? { ...n, name }
      : { ...n, children: renameInBrandTree(n.children, nodeId, name) }
  );
}
