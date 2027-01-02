import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_departments_v1";

export type DepartmentNode = {
  id: string;
  name: string;
  parentId: string | null;
  /** مسؤوليات الإدارة/القسم */
  responsibilities?: string;
};

export const DEFAULT_DEPARTMENTS: DepartmentNode[] = [
  { id: "d-sales", name: "المبيعات", parentId: null },
  { id: "d-purch", name: "المشتريات", parentId: null },
  { id: "d-wh", name: "المخازن", parentId: null },
  { id: "d-acc", name: "المحاسبة", parentId: null },
  { id: "d-mgmt", name: "الإدارة", parentId: null },
  { id: "d-hr", name: "الموارد البشرية", parentId: null },
];

export function loadDepartments(fallback: DepartmentNode[]): DepartmentNode[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as DepartmentNode[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : fallback;
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveDepartments(data: DepartmentNode[]) {
  if (data.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(data));
}

export function getDepartmentPath(nodes: DepartmentNode[], id: string): string {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  let cur: string | null = id;
  const guard = new Set<string>();
  while (cur && !guard.has(cur)) {
    guard.add(cur);
    const n = map.get(cur);
    if (!n) break;
    parts.unshift(n.name);
    cur = n.parentId;
  }
  return parts.join(" ← ");
}

/** ترتيب العرض: جذر ثم أبناء كل عقدة بشكل متعمق */
export function sortDepartmentTree(nodes: DepartmentNode[]): DepartmentNode[] {
  const byParent = new Map<string | null, DepartmentNode[]>();
  for (const n of nodes) {
    const k = n.parentId;
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k)!.push(n);
  }
  for (const arr of byParent.values()) {
    arr.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  }
  const out: DepartmentNode[] = [];
  const walk = (pid: string | null) => {
    const ch = byParent.get(pid) ?? [];
    for (const n of ch) {
      out.push(n);
      walk(n.id);
    }
  };
  walk(null);
  return out;
}

export function flattenForSelect(nodes: DepartmentNode[]): { id: string; label: string }[] {
  const sorted = sortDepartmentTree(nodes);
  const depth = new Map<string, number>();
  for (const n of sorted) {
    depth.set(n.id, n.parentId ? (depth.get(n.parentId) ?? 0) + 1 : 0);
  }
  return sorted.map((n) => ({
    id: n.id,
    label: `${"›".repeat(depth.get(n.id) ?? 0)} ${n.name}`.trim(),
  }));
}

export function departmentAndDescendantIds(nodes: DepartmentNode[], rootId: string): Set<string> {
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

export function resolveDepartmentIdForLegacyName(nodes: DepartmentNode[], deptName: string): string {
  const root = nodes.find((n) => n.parentId === null && n.name === deptName);
  return root?.id ?? "";
}
