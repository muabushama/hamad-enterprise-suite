import { describe, expect, it } from "vitest";
import {
  asAuthenticatedAdmin,
  asPostgres,
  startIsolatedErpPostgres,
} from "./isolatedErpPostgres";

const describeDocker = process.env.SKIP_DOCKER ? describe.skip : describe;

describeDocker("relational cutover integrity", () => {
  it("is idempotent on confirm, denies other workspaces, and last-unit checkout serializes", async () => {
    const db = await startIsolatedErpPostgres("relational");
    const client = await db.connect();
    try {
      await client.query(`
        INSERT INTO public.chart_of_accounts (workspace_id, code, name, main_section, account_type, nature)
        VALUES
          ('ws-a', '142', 'عملاء', 'assets', 'asset', 'debit'),
          ('ws-a', '41', 'مبيعات', 'revenue', 'revenue', 'credit'),
          ('ws-a', '1411', 'مخزون', 'assets', 'asset', 'debit'),
          ('ws-a', '51', 'تكلفة', 'expenses', 'cogs', 'debit'),
          ('ws-a', '1461', 'صندوق', 'assets', 'asset', 'debit'),
          ('ws-a', '1462', 'بنك', 'assets', 'asset', 'debit'),
          ('ws-a', '422', 'خصم', 'expenses', 'admin_expense', 'debit')
        ON CONFLICT DO NOTHING
      `);
      await client.query(`
        INSERT INTO public.erp_products (workspace_id, id, sku, warehouse_sku, name_ar, pieces_per_unit, pack_kind)
        VALUES ('ws-a', 'P-1', 'SKU-1', 'SKU-1', 'صنف', 1, 'piece')
      `);
      await client.query(`
        INSERT INTO public.erp_stock_balances (workspace_id, sku, qty, side_a, side_b)
        VALUES ('ws-a', 'SKU-1', 1, 0, 0)
      `);

      await asAuthenticatedAdmin(client, "ws-a");
      const first = await client.query(`SELECT public.erp_pos_checkout($1,$2,$3::jsonb) AS r`, [
        "ws-a",
        "last-unit-a",
        JSON.stringify({
          invoice: { id: "POS-A", customer: "أ", subtotal: 10, discount: 0, paidAmount: 10, paymentMethod: "cash", date: "2027-01-02" },
          items: [{ sku: "SKU-1", productId: "P-1", name: "صنف", qty: 1, price: 10, costPrice: 4 }],
        }),
      ]);
      expect(first.rows[0].r.ok).toBe(true);
      expect(first.rows[0].r.kv_rows).toEqual([]);

      await expect(
        client.query(`SELECT public.erp_pos_checkout($1,$2,$3::jsonb)`, [
          "ws-a",
          "last-unit-b",
          JSON.stringify({
            invoice: { id: "POS-B", customer: "ب", subtotal: 10, discount: 0, paidAmount: 10, paymentMethod: "cash", date: "2027-01-02" },
            items: [{ sku: "SKU-1", productId: "P-1", name: "صنف", qty: 1, price: 10 }],
          }),
        ]),
      ).rejects.toThrow(/INSUFFICIENT_STOCK/);

      const replay = await client.query(`SELECT public.erp_pos_checkout($1,$2,$3::jsonb) AS r`, [
        "ws-a",
        "last-unit-a",
        JSON.stringify({ invoice: { id: "POS-A" }, items: [{ sku: "SKU-1", qty: 1 }] }),
      ]);
      expect(replay.rows[0].r.ok).toBe(true);

      await expect(
        client.query(`SELECT public.erp_pos_checkout($1,$2,$3::jsonb)`, [
          "ws-b",
          "other-ws",
          JSON.stringify({
            invoice: { id: "POS-X", customer: "x", subtotal: 1, paidAmount: 1, paymentMethod: "cash" },
            items: [{ sku: "SKU-1", qty: 1, name: "x" }],
          }),
        ]),
      ).rejects.toThrow();

      await asPostgres(client);
      await client.query(`
        INSERT INTO public.erp_invoices (workspace_id, id, channel, doc_kind, party_name, confirmed, subtotal, discount, tax, total)
        VALUES ('ws-a', 'INV-S', 'sales', 'invoice', 'عميل', false, 10, 0, 0, 10)
      `);
      await client.query(`
        INSERT INTO public.erp_invoice_lines (workspace_id, id, invoice_id, line_no, sku, name, qty, unit_price, line_total)
        VALUES ('ws-a', 'INV-S-L1', 'INV-S', 1, 'SKU-1', 'صنف', 0, 10, 0)
      `);
      await asAuthenticatedAdmin(client, "ws-a");
      const confirm1 = await client.query(`SELECT public.erp_confirm_sales_invoice($1,$2,$3::jsonb) AS r`, [
        "ws-a",
        "INV-S",
        JSON.stringify({ id: "INV-S", customer: "عميل", subtotal: 10, invoiceItems: [] }),
      ]);
      expect(confirm1.rows[0].r.ok).toBe(true);
      const confirm2 = await client.query(`SELECT public.erp_confirm_sales_invoice($1,$2,$3::jsonb) AS r`, [
        "ws-a",
        "INV-S",
        JSON.stringify({ id: "INV-S" }),
      ]);
      expect(confirm2.rows[0].r.duplicate).toBe(true);

      await asPostgres(client);
      const kv = await client.query(`SELECT count(*)::int AS n FROM public.erp_sync_kv`);
      expect(kv.rows[0].n).toBe(0);

      await asPostgres(client);
      await client.query(`SELECT public.erp_set_kv_write_freeze($1, true, $2)`, ["ws-a", "cutover-test"]);
      await expect(
        client.query(
          `INSERT INTO public.erp_sync_kv (workspace_id, storage_key, value, updated_at_ms) VALUES ('ws-a','erp_employees_v1','[]',1)`,
        ),
      ).rejects.toThrow(/erp_kv_write_frozen/);
    } finally {
      await client.end();
      await db.stop();
    }
  }, 180_000);
});
