import { describe, expect, it } from "vitest";
import { documentToSqlRow, flattenWarehouseNodes, nestTree, nestWarehouseNodes, rowToKvDocument, stripCredentialFields, CHILD_OWNED_KV_KEYS, KV_TABLE, PERIOD_BAG_KEYS, SINGLETON_KEYS } from "@/lib/db/mappers";
import { listSelect, moneyValue } from "@/lib/db/columns";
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
    expect(CHILD_OWNED_KV_KEYS.has("erp_payroll_v1")).toBe(true);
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

  it("maps branch and warehouse code columns instead of inserting null", () => {
    const branch = documentToSqlRow(
      "erp_activity_branches",
      { id: "BR-003", code: "BR03", name: "فرع التجمع", isActive: true, warehouseIds: ["WH-1"] },
      "eltemna-group",
    );
    expect(branch.id).toBe("BR-003");
    expect(branch.code).toBe("BR03");
    expect(branch.name).toBe("فرع التجمع");
    expect(branch.is_active).toBe(true);

    const missingCode = documentToSqlRow(
      "erp_activity_branches",
      { id: "BR-009", name: "فرع بدون كود" },
      "eltemna-group",
    );
    expect(missingCode.code).toBe("BR-009");

    const warehouse = documentToSqlRow(
      "erp_warehouses",
      { id: "WH-001", code: "WH01", name: "المخزن الرئيسي" },
      "eltemna-group",
    );
    expect(warehouse.code).toBe("WH01");
  });

  it("defaults payroll line cells instead of inserting null", () => {
    const missing = documentToSqlRow(
      "erp_payroll_lines",
      {
        id: "EMP-025",
        name: "موظف",
        periodKey: "2026-01",
        baseSalary: "5000",
        incentives: "0",
        deductions: "0",
        tax: "0",
        insurance: "0",
        net: "5000",
      },
      "eltemna-group",
    );
    expect(missing.cells).toEqual({});
    expect(missing.run_id).toBe("2026-01");
    expect(missing.net).toBe(5000);

    const explicitNull = documentToSqlRow(
      "erp_payroll_lines",
      { id: "EMP-025", cells: null, runId: "2026-02" },
      "eltemna-group",
    );
    expect(explicitNull.cells).toEqual({});
    expect(explicitNull.run_id).toBe("2026-02");
    expect(missing.employee_id).toBe("EMP-025");
  });

  it("fills live NOT NULL columns from camelCase document fields", () => {
    const product = documentToSqlRow("erp_products", { id: "P-1", name: "فلتر" }, "eltemna-group");
    expect(product.name_ar).toBe("فلتر");

    const journal = documentToSqlRow(
      "erp_journal_entries",
      { id: "J-1", date: "2026-03-15", memo: "قيد" },
      "eltemna-group",
    );
    expect(journal.entry_date).toBe("2026-03-15");

    const line = documentToSqlRow(
      "erp_journal_lines",
      { id: "L-1", account: { code: "142", name: "عملاء" }, debit: 10, credit: 0 },
      "eltemna-group",
    );
    expect(line.account_code).toBe("142");
    expect(line.account_name).toBe("عملاء");

    const item = documentToSqlRow(
      "erp_invoice_lines",
      { id: "IL-1", name: "صنف", qty: "2", price: "15.5" },
      "eltemna-group",
    );
    expect(item.qty).toBe(2);
    expect(item.unit_price).toBe(15.5);

    const grnLine = documentToSqlRow(
      "erp_goods_receipt_lines",
      {
        id: "GL-1",
        sku: "SKU-1",
        name: "صنف",
        invoiceQty: 3,
        allocations: [{ employeeName: "عامل", qty: 3 }],
      },
      "eltemna-group",
    );
    expect(grnLine.qty).toBe(3);
    expect(grnLine.sku).toBe("SKU-1");

    const attendance = documentToSqlRow(
      "erp_attendance",
      { id: "A-1", employeeId: "EMP-061", date: "2026-01-02" },
      "eltemna-group",
    );
    expect(attendance.session_date).toBe("2026-01-02");
    expect(attendance.employee_id).toBe("EMP-061");

    const movement = documentToSqlRow(
      "erp_stock_movements",
      { id: "M-1", sku: "SKU-1", date: "2026-01-02", qtyOut: 1 },
      "eltemna-group",
    );
    expect(movement.moved_on).toBe("2026-01-02");

    const hold = documentToSqlRow(
      "erp_stock_holds",
      { id: "H-1", sku: "SKU-1", qty: 1 },
      "eltemna-group",
    );
    expect(hold.session_id).toBe("H-1");
    expect(hold.sku).toBe("SKU-1");
  });

  it("flattens warehouse rooms into node rows", () => {
    const nodes = flattenWarehouseNodes(
      {
        rooms: [
          {
            id: "R1",
            name: "غرفة",
            bays: [
              {
                id: "B1",
                name: "باكية",
                bayKind: "bay",
                columns: [{ id: "C1", name: "عمود 1", slots: [{ id: "S1", name: "رف 1" }] }],
              },
            ],
          },
        ],
      },
      "WH-T",
      "eltemna-group",
    );
    expect(nodes.map((n) => n.node_type)).toEqual(["room", "bay", "column", "shelf"]);
    const nested = nestWarehouseNodes(nodes);
    expect(nested[0].id).toBe("R1");
    expect((nested[0].bays as Array<{ id: string }>)[0].id).toBe("B1");
  });

  it("parses Arabic decimals in moneyValue", () => {
    expect(moneyValue("١٬٦٦٦٫٥")).toBe(1666.5);
    expect(moneyValue("1,000")).toBe(1000);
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
