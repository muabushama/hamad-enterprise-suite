import { describe, expect, it } from "vitest";
import { documentToSqlRow, nestTree, rowToKvDocument, stripCredentialFields, KV_TABLE, PERIOD_BAG_KEYS, SINGLETON_KEYS } from "@/lib/db/mappers";
import { listSelect } from "@/lib/db/columns";
import { hydrateAllSql } from "@/lib/db/hydrate";
import { isBusinessDatasetKey } from "@/lib/erpStorage";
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

  it("stores leftover metadata only in extra jsonb", () => {
    const sql = documentToSqlRow(
      "erp_employees",
      {
        id: "EMP-1",
        name: "عامل",
        loginEmail: "a@b.c",
        salary: "1,000",
        nickname: "أبو علي",
        loginPassword: "secret",
      },
      "eltemna-group",
    );
    expect(sql.name).toBe("عامل");
    expect(sql.login_email).toBe("a@b.c");
    expect(sql.salary_display).toBe("1,000");
    expect((sql.extra as Record<string, unknown>).name).toBeUndefined();
    expect((sql.extra as Record<string, unknown>).loginEmail).toBeUndefined();
    expect((sql.extra as Record<string, unknown>).nickname).toBe("أبو علي");
    expect((sql.extra as Record<string, unknown>).loginPassword).toBeUndefined();
  });

  it("uses indexed list columns instead of select * for catalog queries", () => {
    const cols = listSelect("erp_products");
    expect(cols).not.toBe("*");
    expect(cols).toContain("id");
    expect(cols.split(",").length).toBeGreaterThan(3);
  });

  it("does not hydrate every domain at startup", async () => {
    await expect(hydrateAllSql()).resolves.toBeUndefined();
  });

  it("treats business datasets as non-browser keys", () => {
    expect(isBusinessDatasetKey("erp_employees_v1")).toBe(true);
    expect(isBusinessDatasetKey("erp_cloud_sync_outbox_v1")).toBe(false);
  });

  it("does not dump product child collections into extra jsonb", () => {
    const sql = documentToSqlRow(
      "erp_products",
      {
        id: "P-9",
        nameAr: "صنف",
        sku: "SKU-9",
        barcodes: ["123"],
        salePrices: [{ id: "sp1", amount: 10 }],
        comboLines: [{ sku: "x", qty: 1 }],
        branchStocks: [{ branchId: "B1", qty: 4 }],
        nickname: "extra-only",
      },
      "eltemna-group",
    );
    expect(sql.name_ar).toBe("صنف");
    expect(sql.sku).toBe("SKU-9");
    const extra = sql.extra as Record<string, unknown>;
    expect(extra.barcodes).toBeUndefined();
    expect(extra.salePrices).toBeUndefined();
    expect(extra.comboLines).toBeUndefined();
    expect(extra.branchStocks).toBeUndefined();
    expect(extra.nameAr).toBeUndefined();
    expect(extra.nickname).toBe("extra-only");
  });

  it("stores invoice and journal lines in child fields, not extra jsonb", () => {
    const invoice = documentToSqlRow(
      "erp_invoices",
      {
        id: "INV-9",
        customer: "عميل",
        invoiceItems: [{ name: "صنف", qty: 1, price: "10" }],
        warehouseNote: "ملاحظة مخزن",
      },
      "eltemna-group",
      { channel: "sales", docKind: "invoice" },
    );
    expect(invoice.party_name).toBe("عميل");
    expect((invoice.extra as Record<string, unknown>).invoiceItems).toBeUndefined();
    expect((invoice.extra as Record<string, unknown>).warehouseNote).toBe("ملاحظة مخزن");

    const journal = documentToSqlRow(
      "erp_journal_entries",
      {
        id: "J-9",
        status: "draft",
        lines: [{ account: "1", debit: 1, credit: 0 }],
        memo: "داخلي",
      },
      "eltemna-group",
    );
    expect((journal.extra as Record<string, unknown>).lines).toBeUndefined();
    expect((journal.extra as Record<string, unknown>).memo).toBe("داخلي");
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
