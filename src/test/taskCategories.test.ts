import { describe, expect, it } from "vitest";
import {
  flattenTaskCategoriesForSelect,
  normalizeTaskCategories,
  type TaskCategoryRow,
} from "@/lib/taskCategoriesStorage";

describe("task categories", () => {
  it("keeps a single توصيل row and marks it as delivery", () => {
    const rows: TaskCategoryRow[] = [
      { id: "TC-001", name: "عام", behavior: "general", active: true },
      { id: "TC-OLD", name: "توصيل", behavior: "general", active: true },
      { id: "TC-004", name: "توصيل", behavior: "delivery", active: true },
    ];
    const next = normalizeTaskCategories(rows);
    expect(next.filter((r) => r.name === "توصيل")).toHaveLength(1);
    expect(next.find((r) => r.name === "توصيل")?.behavior).toBe("delivery");
    expect(next.find((r) => r.name === "توصيل")?.id).toBe("TC-OLD");
  });

  it("allows the same name under different parents and flattens like a tree", () => {
    const rows: TaskCategoryRow[] = [
      { id: "TC-001", name: "عام", behavior: "general", active: true, parentId: null },
      { id: "TC-002", name: "نقل مخازن", behavior: "warehouse_transfer", active: true, parentId: null },
      { id: "TC-010", name: "بين الفروع", behavior: "warehouse_transfer", active: true, parentId: "TC-002" },
      { id: "TC-011", name: "جرد", behavior: "general", active: true, parentId: "TC-001" },
    ];
    const next = normalizeTaskCategories(rows);
    expect(next.filter((r) => r.parentId === "TC-002")).toHaveLength(1);
    const labels = flattenTaskCategoriesForSelect(next).map((o) => o.label);
    expect(labels.some((l) => l.includes("نقل مخازن"))).toBe(true);
    expect(labels.some((l) => l.includes("›") && l.includes("بين الفروع"))).toBe(true);
  });
});
