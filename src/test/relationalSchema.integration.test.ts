import { describe, expect, it } from "vitest";
import {
  asAuthenticatedAdmin,
  asAuthenticatedEmployee,
  asAuthenticatedHr,
  asPostgres,
  startIsolatedErpPostgres,
} from "./isolatedErpPostgres";

const describeDocker = process.env.SKIP_DOCKER ? describe.skip : describe;

describeDocker("relational schema on isolated postgres", () => {
  it("applies helpers, tables, rls, and financial RPCs without gated CAS", async () => {
    const db = await startIsolatedErpPostgres("relational");
    const client = await db.connect();
    try {
      const cas = await client.query(
        `SELECT proname FROM pg_proc WHERE proname IN ('erp_kv_cas', 'erp_canonical_stock_id', 'erp_pos_checkout')`,
      );
      const names = cas.rows.map((r) => r.proname).sort();
      expect(names).toContain("erp_canonical_stock_id");
      expect(names).toContain("erp_pos_checkout");
      expect(names).not.toContain("erp_kv_cas");

      const wsFn = await client.query(`SELECT public.erp_current_workspace() AS ws`);
      expect(wsFn.rows[0].ws).toBeNull();

      await client.query(`
        INSERT INTO public.chart_of_accounts (workspace_id, code, name, main_section, account_type, nature)
        VALUES
          ('ws-a', '142', 'عملاء', 'assets', 'asset', 'debit'),
          ('ws-a', '41', 'مبيعات', 'revenue', 'revenue', 'credit'),
          ('ws-a', '1411', 'مخزون', 'assets', 'asset', 'debit'),
          ('ws-a', '51', 'تكلفة', 'expenses', 'cogs', 'debit'),
          ('ws-a', '1461', 'صندوق', 'assets', 'asset', 'debit'),
          ('ws-a', '1462', 'بنك', 'assets', 'asset', 'debit'),
          ('ws-a', '422', 'خصم', 'expenses', 'admin_expense', 'debit'),
          ('ws-a', '321', 'موردون', 'liabilities', 'liability', 'credit'),
          ('ws-a', '511', 'مشتريات', 'expenses', 'cogs', 'debit')
        ON CONFLICT DO NOTHING
      `);
      await client.query(`
        INSERT INTO public.erp_products (workspace_id, id, sku, warehouse_sku, name_ar, pieces_per_unit, pack_kind)
        VALUES ('ws-a', 'P-1', 'SKU-1', 'SKU-1', 'صنف', 1, 'piece')
      `);
      await client.query(`
        INSERT INTO public.erp_stock_balances (workspace_id, sku, qty, side_a, side_b)
        VALUES ('ws-a', 'SKU-1', 5, 0, 0)
      `);

      await asAuthenticatedAdmin(client, "ws-a");
      const checkout = await client.query(
        `SELECT public.erp_pos_checkout($1, $2, $3::jsonb) AS r`,
        [
          "ws-a",
          "idem-1",
          JSON.stringify({
            invoice: {
              id: "POS-1",
              customerId: null,
              customer: "نقدي",
              subtotal: 10,
              discount: 0,
              paidAmount: 10,
              paymentMethod: "cash",
              date: "2027-01-02",
            },
            items: [{ sku: "SKU-1", productId: "P-1", name: "صنف", qty: 1, price: 10, costPrice: 4 }],
          }),
        ],
      );
      expect(checkout.rows[0].r.ok).toBe(true);
      expect(checkout.rows[0].r.kv_rows).toEqual([]);

      const replay = await client.query(
        `SELECT public.erp_pos_checkout($1, $2, $3::jsonb) AS r`,
        ["ws-a", "idem-1", JSON.stringify({ invoice: { id: "POS-1" }, items: [] })],
      );
      expect(replay.rows[0].r.ok).toBe(true);

      await asPostgres(client);
      const bal = await client.query(
        `SELECT qty FROM public.erp_stock_balances WHERE workspace_id='ws-a' AND sku='SKU-1'`,
      );
      expect(Number(bal.rows[0].qty)).toBe(4);

      const journals = await client.query(
        `SELECT COUNT(*)::int AS n FROM public.erp_journal_entries WHERE workspace_id='ws-a'`,
      );
      expect(journals.rows[0].n).toBeGreaterThanOrEqual(2);

      await asAuthenticatedHr(client, "ws-a", { manageSales: false, manageProducts: true });
      await expect(
        client.query(`SELECT public.erp_pos_checkout($1,$2,$3::jsonb)`, [
          "ws-a",
          "idem-denied",
          JSON.stringify({ invoice: { id: "POS-X" }, items: [{ sku: "SKU-1", qty: 1, name: "x" }] }),
        ]),
      ).rejects.toThrow();

      await asPostgres(client);
      await client.query(
        `INSERT INTO public.erp_employees (workspace_id, id, name) VALUES ('ws-a', 'EMP-9', 'عامل')`,
      );
      await asAuthenticatedEmployee(client, "ws-a", "EMP-9");
      const punch = await client.query(`SELECT public.erp_punch_attendance($1,$2::jsonb) AS r`, [
        "ws-a",
        JSON.stringify({ id: "ATT-HACK", employeeId: "EMP-OTHER", status: "present" }),
      ]);
      expect(punch.rows[0].r.employee_id).toBe("EMP-9");
      await expect(
        client.query(`SELECT public.erp_punch_attendance($1,$2::jsonb)`, [
          "ws-b",
          JSON.stringify({ status: "present" }),
        ]),
      ).rejects.toThrow();
    } finally {
      await client.end();
      await db.stop();
    }
  }, 180_000);
});
