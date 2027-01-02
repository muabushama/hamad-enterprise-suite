import { ERP_SYNC_TOMBSTONE_KEY, parseTombstoneMap } from "@/lib/cloudSyncMerge";
import { markSystemDataActive } from "@/lib/systemDataBackup";
import type { TaskBehavior } from "@/lib/hrTasksStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_hr_task_categories_v1";
export const TASK_CATEGORIES_CHANGED_EVENT = "erp-hr-task-categories-updated";

export type TaskCategoryRow = {
  id: string;
  name: string;
  behavior: TaskBehavior;
  active: boolean;
  parentId?: string | null;
};

export const TASK_BEHAVIOR_LABELS: Record<TaskBehavior, string> = {
  general: "عام",
  warehouse_transfer: "نقل مخازن (يحرّك المخزون من إذن النقل)",
  invoice_prep: "تجهيز فاتورة بيع",
  delivery: "توصيل (تسجيل وصول بالموقع)",
};

export const DEFAULT_TASK_CATEGORIES: TaskCategoryRow[] = [
  { id: "TC-001", name: "عام", behavior: "general", active: true, parentId: null },
  { id: "TC-002", name: "نقل مخازن", behavior: "warehouse_transfer", active: true, parentId: null },
  { id: "TC-003", name: "تجهيز فاتورة", behavior: "invoice_prep", active: true, parentId: null },
  { id: "TC-004", name: "توصيل", behavior: "delivery", active: true, parentId: null },
];

function categoryNameKey(name: string) {
  return String(name || "").trim().replace(/\s+/g, " ");
}

function parentKey(parentId?: string | null) {
  return parentId || "";
}

/** يشيل التصنيفات المكررة داخل نفس الأب، ويحوّل «توصيل» الموجود لسلوك التوصيل بدل إضافة صف تاني */
export function normalizeTaskCategories(rows: TaskCategoryRow[]): TaskCategoryRow[] {
  const out: TaskCategoryRow[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const name = categoryNameKey(row.name);
    if (!name) continue;
    const knownIds = new Set(rows.map((r) => r.id));
    const parentId = row.parentId && knownIds.has(row.parentId) ? row.parentId : null;
    const key = `${parentKey(parentId)}::${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      ...row,
      name,
      parentId,
      behavior: name === "توصيل" ? "delivery" : row.behavior,
      active: row.active !== false,
    });
  }
  if (!out.some((r) => r.behavior === "delivery")) {
    out.push({ id: nextTaskCategoryId(out), name: "توصيل", behavior: "delivery", active: true, parentId: null });
  }
  if (!out.some((r) => r.behavior === "warehouse_transfer")) {
    out.push({
      id: nextTaskCategoryId(out),
      name: "نقل مخازن",
      behavior: "warehouse_transfer",
      active: true,
      parentId: null,
    });
  }
  return out;
}

export function loadTaskCategories(): TaskCategoryRow[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      void writeBusinessRaw(KEY, JSON.stringify(DEFAULT_TASK_CATEGORIES));
      return DEFAULT_TASK_CATEGORIES;
    }
    const parsed = JSON.parse(raw) as TaskCategoryRow[];
    if (!Array.isArray(parsed)) return DEFAULT_TASK_CATEGORIES;
    const next = normalizeTaskCategories(parsed);
    if (JSON.stringify(next) !== JSON.stringify(parsed)) {
      void writeBusinessRaw(KEY, JSON.stringify(next));
    }
    return next;
  } catch {
    return DEFAULT_TASK_CATEGORIES;
  }
}

export function saveTaskCategories(rows: TaskCategoryRow[]) {
  const next = normalizeTaskCategories(rows);
  if (next.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(next));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TASK_CATEGORIES_CHANGED_EVENT));
}

export function activeTaskCategories(rows: TaskCategoryRow[] = loadTaskCategories()): TaskCategoryRow[] {
  return rows.filter((r) => r.active !== false);
}

export function nextTaskCategoryId(rows: TaskCategoryRow[]): string {
  const dead = Object.keys(parseTombstoneMap(localStorage.getItem(ERP_SYNC_TOMBSTONE_KEY))[KEY] || {});
  let max = 0;
  for (const id of [...rows.map((r) => r.id), ...dead]) {
    const m = /^TC-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `TC-${String(max + 1).padStart(3, "0")}`;
}

export function childrenOfTaskCategory(nodes: TaskCategoryRow[], parentId: string | null) {
  return nodes
    .filter((n) => (n.parentId || null) === parentId)
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export function sortTaskCategoryTree(nodes: TaskCategoryRow[]): TaskCategoryRow[] {
  const out: TaskCategoryRow[] = [];
  const walk = (pid: string | null) => {
    for (const n of childrenOfTaskCategory(nodes, pid)) {
      out.push(n);
      walk(n.id);
    }
  };
  walk(null);
  const seen = new Set(out.map((n) => n.id));
  for (const n of nodes) if (!seen.has(n.id)) out.push(n);
  return out;
}

export function flattenTaskCategoriesForSelect(nodes: TaskCategoryRow[]): { id: string; label: string }[] {
  const sorted = sortTaskCategoryTree(nodes);
  const depth = new Map<string, number>();
  for (const n of sorted) {
    depth.set(n.id, n.parentId ? (depth.get(n.parentId) ?? 0) + 1 : 0);
  }
  return sorted.map((n) => ({
    id: n.id,
    label: `${"›".repeat(depth.get(n.id) ?? 0)} ${n.name}`.trim(),
  }));
}

export function taskCategoryPath(nodes: TaskCategoryRow[], id: string): string {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  let cur: string | null = id;
  const guard = new Set<string>();
  while (cur && !guard.has(cur)) {
    guard.add(cur);
    const n = map.get(cur);
    if (!n) break;
    parts.unshift(n.name);
    cur = n.parentId || null;
  }
  return parts.join(" ← ");
}

export function descendantTaskCategoryIds(nodes: TaskCategoryRow[], rootId: string): Set<string> {
  const out = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const n of nodes.filter((x) => x.parentId === cur)) {
      if (out.has(n.id)) continue;
      out.add(n.id);
      stack.push(n.id);
    }
  }
  return out;
}

export function dropTaskCategoryBranch(nodes: TaskCategoryRow[], id: string): TaskCategoryRow[] {
  const drop = descendantTaskCategoryIds(nodes, id);
  return nodes.filter((n) => !drop.has(n.id));
}
