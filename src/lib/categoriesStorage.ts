import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const TREE_KEY = "erp_categories_tree_v2";
const LEGACY_KEY = "erp_categories_tree_v1";

/** عقدة في شجرة الأصناف — غير محدودة العمق */
export type CategoryNode = {
  id: string;
  name: string;
  /** كود الصنف */
  code?: string;
  /** رمز الصنف */
  symbol?: string;
  /** الوصف */
  description?: string;
  /** إضافة كتصنيف فرعي: نعم يسمح بفروع تحته */
  allowSubcategory?: boolean;
  color?: string;
  notes?: string;
  children: CategoryNode[];
};

export type CategoryNodeInput = {
  name: string;
  code?: string;
  symbol?: string;
  description?: string;
  allowSubcategory?: boolean;
  color?: string;
  notes?: string;
};

/** @deprecated — للتوافق مع البيانات القديمة */
export type CategoryLeaf = {
  id: string;
  primary: string;
  sub1: string;
  sub2: string;
  color: string;
  notes: string;
  itemCount: number;
};

const seedTree: CategoryNode[] = [
  {
    id: "cat-bike",
    name: "دراجه",
    code: "10",
    symbol: "10",
    description: "دراجات",
    allowSubcategory: true,
    children: [
      {
        id: "cat-bike-12",
        name: "دراجه 12",
        code: "1001",
        symbol: "1001",
        allowSubcategory: true,
        children: [
          {
            id: "cat-bike-12-core",
            name: "دراجه 12 كور",
            code: "100101",
            symbol: "100101",
            allowSubcategory: false,
            children: [],
          },
        ],
      },
    ],
  },
  {
    id: "cat-spare",
    name: "قطع غيار",
    code: "12",
    symbol: "12",
    allowSubcategory: true,
    children: [],
  },
  {
    id: "cat-acc",
    name: "اكسسوار",
    code: "15",
    symbol: "15",
    allowSubcategory: true,
    children: [],
  },
];

const legacySeed: CategoryLeaf[] = [
  { id: "c1", primary: "محركات كهربائية", sub1: "محركات 1 فاز", sub2: "سلسلة A", color: "رمادي", notes: "", itemCount: 8 },
];

function normalizeNode(n: Partial<CategoryNode>): CategoryNode {
  return {
    id: n.id || `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: (n.name || "").trim() || "صنف",
    code: (n.code || "").trim() || undefined,
    symbol: (n.symbol || "").trim() || undefined,
    description: (n.description || n.notes || "").trim() || undefined,
    allowSubcategory: n.allowSubcategory !== false,
    color: n.color,
    notes: n.notes,
    children: Array.isArray(n.children) ? n.children.map(normalizeNode) : [],
  };
}

function migrateLegacyLeaves(leaves: CategoryLeaf[]): CategoryNode[] {
  const roots = new Map<string, CategoryNode>();
  for (const leaf of leaves) {
    if (!leaf.primary?.trim()) continue;
    let root = roots.get(leaf.primary);
    if (!root) {
      root = {
        id: `m-${leaf.primary}`,
        name: leaf.primary,
        color: leaf.color,
        notes: leaf.notes,
        description: leaf.notes,
        allowSubcategory: true,
        children: [],
      };
      roots.set(leaf.primary, root);
    }
    let parent: CategoryNode = root;
    if (leaf.sub1?.trim()) {
      let sub = parent.children.find((c) => c.name === leaf.sub1);
      if (!sub) {
        sub = {
          id: `m-${leaf.primary}-${leaf.sub1}`,
          name: leaf.sub1,
          allowSubcategory: true,
          children: [],
        };
        parent.children.push(sub);
      }
      parent = sub;
    }
    if (leaf.sub2?.trim()) {
      if (!parent.children.some((c) => c.name === leaf.sub2)) {
        parent.children.push({
          id: leaf.id,
          name: leaf.sub2,
          color: leaf.color,
          notes: leaf.notes,
          description: leaf.notes,
          allowSubcategory: true,
          children: [],
        });
      }
    }
  }
  return [...roots.values()].map(normalizeNode);
}

export function loadCategoryTree(): CategoryNode[] {
  try {
    const raw = readBusinessRaw(TREE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as CategoryNode[];
      if (Array.isArray(p)) return p.map(normalizeNode);
    }
    const legacyRaw = readBusinessRaw(LEGACY_KEY);
    if (legacyRaw) {
      const leaves = JSON.parse(legacyRaw) as CategoryLeaf[];
      if (Array.isArray(leaves) && leaves.length) {
        const tree = migrateLegacyLeaves(leaves);
        saveCategoryTree(tree);
        return tree;
      }
    }
    return isSeedDataDisabled() ? [] : seedTree.map(normalizeNode);
  } catch {
    return isSeedDataDisabled() ? [] : seedTree.map(normalizeNode);
  }
}

export function saveCategoryTree(tree: CategoryNode[]) {
  if (tree.length > 0) markSystemDataActive();
  void writeBusinessRaw(TREE_KEY, JSON.stringify(tree.map(normalizeNode)));
}

/** @deprecated استخدم loadCategoryTree */
export function loadCategories(): CategoryLeaf[] {
  return flattenTreeToLeaves(loadCategoryTree());
}

/** @deprecated */
export function saveCategories(rows: CategoryLeaf[]) {
  void writeBusinessRaw(LEGACY_KEY, JSON.stringify(rows));
}

export function categoryPathFromId(tree: CategoryNode[], id: string): string {
  const walk = (nodes: CategoryNode[], trail: string[]): string | null => {
    for (const n of nodes) {
      const next = [...trail, n.name];
      if (n.id === id) return next.join(" ← ");
      const found = walk(n.children, next);
      if (found) return found;
    }
    return null;
  };
  return walk(tree, []) ?? "";
}

/** يحلّ categoryId من المسار النصي إن كان المعرّف مفقود/قديم */
export function resolveCategoryIdFromPath(tree: CategoryNode[], path?: string): string | undefined {
  const normalized = String(path || "")
    .trim()
    .replace(/\s*<-\s*/g, " ← ")
    .replace(/\s*←\s*/g, " ← ");
  if (!normalized) return undefined;
  const hit = flattenCategoryPaths(tree).find(
    (x) => x.path === normalized || x.path.replace(/\s+/g, " ") === normalized.replace(/\s+/g, " ")
  );
  return hit?.id;
}

export function flattenCategoryPaths(tree: CategoryNode[] = loadCategoryTree()): { id: string; path: string }[] {
  const out: { id: string; path: string }[] = [];
  const walk = (nodes: CategoryNode[], trail: string[]) => {
    for (const n of nodes) {
      const next = [...trail, n.name];
      out.push({ id: n.id, path: next.join(" ← ") });
      walk(n.children, next);
    }
  };
  walk(tree, []);
  return out;
}

function flattenTreeToLeaves(tree: CategoryNode[]): CategoryLeaf[] {
  const out: CategoryLeaf[] = [];
  const walk = (nodes: CategoryNode[], primary: string, sub1: string) => {
    for (const n of nodes) {
      if (!primary) walk(n.children, n.name, "");
      else if (!sub1) walk(n.children, primary, n.name);
      else {
        out.push({
          id: n.id,
          primary,
          sub1,
          sub2: n.name,
          color: n.color ?? "",
          notes: n.description ?? n.notes ?? "",
          itemCount: 0,
        });
        walk(n.children, primary, sub1);
      }
    }
  };
  walk(tree, "", "");
  return out;
}

export function findCategoryNode(tree: CategoryNode[], id: string): CategoryNode | null {
  for (const n of tree) {
    if (n.id === id) return n;
    const found = findCategoryNode(n.children, id);
    if (found) return found;
  }
  return null;
}

export function findParentCategory(tree: CategoryNode[], id: string): CategoryNode | null {
  const walk = (nodes: CategoryNode[], parent: CategoryNode | null): CategoryNode | null => {
    for (const n of nodes) {
      if (n.id === id) return parent;
      const found = walk(n.children, n);
      if (found) return found;
    }
    return null;
  };
  return walk(tree, null);
}

/** كود الفرع = كود الأب الثابت + الجزء اللي يكتبه المستخدم */
export function composeCategoryCode(parentCode: string | undefined, segment: string): string {
  const prefix = (parentCode || "").trim();
  let part = segment.trim();
  if (prefix && part.startsWith(prefix) && part.length > prefix.length) part = part.slice(prefix.length);
  return `${prefix}${part}`.trim();
}

export function categoryCodeSegment(parentCode: string | undefined, fullCode: string | undefined): string {
  const prefix = (parentCode || "").trim();
  const full = (fullCode || "").trim();
  if (prefix && full.startsWith(prefix)) return full.slice(prefix.length);
  return full;
}

function retargetChildCodes(children: CategoryNode[], oldPrefix: string, newPrefix: string): CategoryNode[] {
  if (!oldPrefix || oldPrefix === newPrefix) return children;
  return children.map((child) => {
    const code =
      child.code && child.code.startsWith(oldPrefix)
        ? `${newPrefix}${child.code.slice(oldPrefix.length)}`
        : child.code;
    return {
      ...child,
      code,
      children: retargetChildCodes(child.children, oldPrefix, newPrefix),
    };
  });
}

export function categoryCodeTaken(tree: CategoryNode[], code: string, exceptId?: string): boolean {
  const needle = code.trim();
  if (!needle) return false;
  const walk = (nodes: CategoryNode[], skipping: boolean): boolean => {
    for (const n of nodes) {
      const skip = skipping || n.id === exceptId;
      if (!skip && (n.code || "").trim() === needle) return true;
      if (walk(n.children, skip)) return true;
    }
    return false;
  };
  return walk(tree, false);
}

/** سلسلة معرّفات من الجذر حتى العقدة (شامل) */
export function getCategoryIdChain(tree: CategoryNode[], id: string): string[] {
  const walk = (nodes: CategoryNode[], trail: string[]): string[] | null => {
    for (const n of nodes) {
      const next = [...trail, n.id];
      if (n.id === id) return next;
      const found = walk(n.children, next);
      if (found) return found;
    }
    return null;
  };
  return walk(tree, []) ?? [];
}

/** أبناء عقدة — أو الجذور لو parentId null */
export function getCategoryChildren(tree: CategoryNode[], parentId: string | null): CategoryNode[] {
  if (!parentId) return tree;
  return findCategoryNode(tree, parentId)?.children ?? [];
}

/** تسميات المستويات في الواجهة */
export function categoryLevelLabel(levelIndex: number): string {
  if (levelIndex === 0) return "التصنيف الرئيسي";
  if (levelIndex === 1) return "التصنيف الفرعي";
  return `التصنيف الفرعي ${levelIndex}`;
}

/**
 * هل المنتج يقع تحت الصنف المختار (نفس العقدة أو فرع منها)؟
 * يعتمد على categoryId أو مسار التصنيف النصي.
 */
export function productMatchesCategory(
  product: { categoryId?: string; categoryPath?: string },
  categoryId: string | undefined,
  tree: CategoryNode[] = loadCategoryTree()
): boolean {
  if (!categoryId) return true;
  if (product.categoryId) {
    if (product.categoryId === categoryId) return true;
    const chain = getCategoryIdChain(tree, product.categoryId);
    if (chain.includes(categoryId)) return true;
  }
  const selectedPath = categoryPathFromId(tree, categoryId);
  if (!selectedPath || !product.categoryPath) return false;
  const path = product.categoryPath.trim();
  const sel = selectedPath.trim();
  return (
    path === sel ||
    path.startsWith(`${sel} ←`) ||
    path.startsWith(`${sel}←`) ||
    path.includes(sel)
  );
}

export function addCategoryChild(
  tree: CategoryNode[],
  parentId: string | null,
  input: string | CategoryNodeInput
): CategoryNode[] {
  const data: CategoryNodeInput =
    typeof input === "string" ? { name: input, allowSubcategory: true } : input;
  const node = normalizeNode({
    id: `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    ...data,
    children: [],
  });
  if (!parentId) return [...tree, node];
  const clone = structuredClone(tree).map(normalizeNode);
  const parent = findCategoryNode(clone, parentId);
  if (parent) {
    if (parent.allowSubcategory === false) return tree;
    parent.children.push(node);
  }
  return clone;
}

export function updateCategoryNode(
  tree: CategoryNode[],
  id: string,
  patch: Partial<CategoryNodeInput>
): CategoryNode[] {
  const walk = (nodes: CategoryNode[]): CategoryNode[] =>
    nodes.map((n) => {
      if (n.id === id) {
        const nextCode = patch.code !== undefined ? (patch.code || "").trim() || undefined : n.code;
        const oldCode = (n.code || "").trim();
        const children =
          nextCode && oldCode && nextCode !== oldCode
            ? retargetChildCodes(n.children, oldCode, nextCode)
            : n.children;
        return normalizeNode({
          ...n,
          ...patch,
          code: nextCode,
          children,
        });
      }
      return { ...n, children: walk(n.children) };
    });
  return walk(tree);
}

export function removeCategoryNode(tree: CategoryNode[], id: string): CategoryNode[] {
  const filter = (nodes: CategoryNode[]): CategoryNode[] =>
    nodes
      .filter((n) => n.id !== id)
      .map((n) => ({ ...n, children: filter(n.children) }));
  return filter(tree);
}
