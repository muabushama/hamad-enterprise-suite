import { describe, expect, it } from "vitest";
import { nestTree, rowToKvDocument, stripCredentialFields, KV_TABLE, PERIOD_BAG_KEYS, SINGLETON_KEYS } from "@/lib/db/mappers";
import { domainKeys } from "@/lib/db/repositories";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

describe("relational data layer", () => {
  it("maps live domains and singletons", () => {
    expect(KV_TABLE.erp_product_catalog_v1).toBe("erp_products");
    expect(KV_TABLE.erp_google_payroll_v1).toBe("erp_google_payroll_runs");
    expect(SINGLETON_KEYS.erp_hr_policy_v1.table).toBe("erp_hr_policy");
    expect(PERIOD_BAG_KEYS.has("erp_payroll_runs_v1")).toBe(true);
    expect(domainKeys().length).toBeGreaterThan(40);
  });

  it("rebuilds brand/category trees from parentId", () => {
    const nested = nestTree([
      { id: "root", name: "R" },
      { id: "child", name: "C", parentId: "root" },
    ]);
    expect(nested).toHaveLength(1);
    expect((nested[0].children as Array<{ id: string }>)[0].id).toBe("child");
  });

  it("strips credential columns from employee extras", () => {
    const clean = stripCredentialFields({
      id: "E1",
      name: "عامل",
      loginPassword: "x",
      loginPasswordHash: "abc",
    });
    expect(clean.loginPassword).toBeUndefined();
    expect(clean.loginPasswordHash).toBeUndefined();
    expect(clean.name).toBe("عامل");
  });

  it("reads workspace and permission scope from JWT payload", () => {
    const payload = btoa(JSON.stringify({
      workspace_id: "ws-a",
      app_role: "hr",
      staff_id: "S1",
    })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const token = `hdr.${payload}.sig`;
    expect(workspaceFromJwt(token)).toBe("ws-a");
    expect(permissionScopeFromJwt(token)).toBe("hr:S1");
  });

  it("merges extra jsonb into the KV-shaped document", () => {
    const doc = rowToKvDocument({
      id: "P-1",
      workspace_id: "ws",
      name_ar: "صنف",
      extra: { sku: "SKU-1", nameAr: "من الإكسترا" },
    });
    expect(doc.id).toBe("P-1");
    expect(doc.sku).toBe("SKU-1");
    expect(doc.nameAr).toBe("من الإكسترا");
  });
});
