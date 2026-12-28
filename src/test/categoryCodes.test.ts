import { describe, expect, it } from "vitest";
import {
  addCategoryChild,
  categoryCodeSegment,
  composeCategoryCode,
  updateCategoryNode,
  type CategoryNode,
} from "@/lib/categoriesStorage";

describe("category codes", () => {
  it("appends the branch segment to the fixed parent code", () => {
    expect(composeCategoryCode("01", "02")).toBe("0102");
    expect(composeCategoryCode("0102", "03")).toBe("010203");
    expect(composeCategoryCode("01", "0102")).toBe("0102");
    expect(categoryCodeSegment("0102", "010203")).toBe("03");
  });

  it("keeps descendant codes under the new parent prefix", () => {
    const tree: CategoryNode[] = [
      {
        id: "root",
        name: "أساسي",
        code: "01",
        allowSubcategory: true,
        children: [],
      },
    ];
    const withChild = addCategoryChild(tree, "root", { name: "فرع", code: "0102", allowSubcategory: true });
    const child = withChild[0].children[0];
    const withGrand = addCategoryChild(withChild, child.id, {
      name: "فرع داخلي",
      code: "010203",
      allowSubcategory: true,
    });
    const updated = updateCategoryNode(withGrand, child.id, { code: "0105" });
    expect(updated[0].children[0].code).toBe("0105");
    expect(updated[0].children[0].children[0].code).toBe("010503");
  });
});
