/**
 * Isolated ETL: erp_sync_kv snapshot → relational tables.
 * Refuses non-localhost database URLs. Idempotent. Never clamps negatives.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 ? String(process.argv[i + 1] || "") : fallback;
}

function assertDatabaseUrl(url, allowLive = false) {
  const u = new URL(url);
  const host = u.hostname;
  if (["127.0.0.1", "localhost", "::1"].includes(host)) return;
  if (
    allowLive &&
    (host.includes("zqaujjvipypanhushgjw") ||
      host.endsWith(".supabase.com") ||
      host.endsWith(".pooler.supabase.com"))
  ) {
    return;
  }
  throw new Error(`ETL refuses host: ${host}`);
}

function parseJson(value) {
  if (value == null) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return String(value);
  }
}

function asArray(value) {
  const v = parseJson(value);
  return Array.isArray(v) ? v : [];
}

function asObject(value) {
  const v = parseJson(value);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

function money(raw) {
  if (raw == null || raw === "") return 0;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const n = Number(
    String(raw)
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[٬,]/g, "")
      .replace(/[^\d.-]/g, ""),
  );
  return Number.isFinite(n) ? n : 0;
}

function text(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  return s || null;
}

function dateish(raw) {
  const s = text(raw);
  if (!s) return null;
  const d = s.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

const ARCHIVE_KEYS = new Set([
  "erp_sales_invoices_v1",
  "erp_sales_returns_v1",
  "erp_purchase_invoices_v1",
  "erp_payroll_live_employees_v1",
  "erp_employee_chat_v1",
  "erp_product_brands_v1",
  "erp_categories_tree_v1",
  "erp_origin_countries_v1",
  "erp_sales_groups_v1",
  "erp_payroll_commission_v1",
  "erp_payroll_annual_incentives_v1",
]);

const TABLE_COLUMNS = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "src", "lib", "db", "table-columns.json"), "utf8"),
);
const CHILD_SKIP = new Set([
  "id",
  "code",
  "children",
  "invoiceItems",
  "items",
  "lines",
  "rows",
  "barcodes",
  "saleUnits",
  "supplierLinks",
  "brandLinks",
  "prices",
  "comboLines",
  "assemblyLines",
  "salePrices",
  "purchasePrices",
  "tierPrices",
  "tierPurchasePrices",
  "colorVariants",
  "branchStocks",
  "loginPassword",
  "loginPasswordHash",
  "password",
  "passwordHash",
]);

function camelToSnake(key) {
  return String(key).replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`);
}

function leftoverExtra(table, rec, mapped = {}) {
  const cols = new Set(TABLE_COLUMNS[table]?.columns || []);
  const extra = {};
  for (const [key, value] of Object.entries(rec || {})) {
    if (value == null || CHILD_SKIP.has(key)) continue;
    const snake = camelToSnake(key);
    if (["workspace_id", "created_at", "updated_at", "deleted_at"].includes(snake)) continue;
    if (cols.has(snake) || Object.prototype.hasOwnProperty.call(mapped, snake)) continue;
    extra[key] = value;
  }
  return extra;
}

const SKIP_KEYS = new Set([
  "erp_products_all_view_v1",
  "erp_kpi_board_view_v1",
  "erp_mindmap_layout_v1",
  "erp_login_remember_v1",
  "erp_accounts_schema",
  "erp_accounting_schema_version",
  "erp_serials_seed_purged_v1",
  "erp_origin_countries_v1_migrated",
  "erp_hr_reset_v20261001",
]);

export async function runEtl({ connectionString, client: existingClient, snapshot, workspace, allowLive = false }) {
  if (connectionString) assertDatabaseUrl(connectionString, allowLive);
  const owned = !existingClient;
  const client =
    existingClient ||
    new Client({
      connectionString: connectionString.replace(/[?&]sslmode=[^&]*/g, ""),
      ssl: { rejectUnauthorized: false },
    });
  if (owned) {
    await client.connect();
    try {
      await client.query("SET ROLE postgres");
    } catch {
      /* CLI login role may already be postgres */
    }
  }
  await client.query("SET statement_timeout = 0");
  await client.query("SELECT set_config('erp.rpc_write', 'on', false)");
  const stats = { keys: 0, rows: 0, archived: 0, exceptions: 0, secrets: 0 };
  try {
    const kv = snapshot.rows || snapshot;
    const byKey = new Map();
    for (const row of kv) {
      byKey.set(row.storage_key || row.key, row.value);
    }

    async function except(sourceKey, recordId, reason, payload) {
      stats.exceptions += 1;
      await client.query(
        `INSERT INTO public.erp_migration_exceptions (workspace_id, source_key, record_id, reason, payload)
         VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [workspace, sourceKey, recordId || null, reason, JSON.stringify(payload ?? {})],
      );
    }

    async function archive(key) {
      if (!byKey.has(key)) return;
      stats.archived += 1;
      await client.query(
        `INSERT INTO public.erp_legacy_archive (workspace_id, storage_key, payload)
         VALUES ($1,$2,$3::jsonb)
         ON CONFLICT (workspace_id, storage_key) DO UPDATE SET payload = EXCLUDED.payload, archived_at = now()`,
        [workspace, key, JSON.stringify(parseJson(byKey.get(key)))],
      );
    }

    async function upsert(table, id, cols) {
      const allowed = new Set(TABLE_COLUMNS[table]?.columns || []);
      const filtered = {};
      for (const [key, value] of Object.entries(cols)) {
        if (!allowed.size || allowed.has(key)) filtered[key] = value;
      }
      const keys = Object.keys(filtered);
      if (!keys.length) {
        await client.query(
          `INSERT INTO public.${table} (workspace_id, id)
           VALUES ($1,$2)
           ON CONFLICT (workspace_id, id) DO NOTHING`,
          [workspace, id],
        );
        stats.rows += 1;
        return;
      }
      const values = keys.map((k) => filtered[k]);
      const placeholders = keys.map((_, i) => `$${i + 3}`);
      const updates = keys.map((k) => `${k} = EXCLUDED.${k}`).join(", ");
      await client.query(
        `INSERT INTO public.${table} (workspace_id, id, ${keys.join(", ")})
         VALUES ($1,$2,${placeholders.join(", ")})
         ON CONFLICT (workspace_id, id) DO UPDATE SET ${updates}`,
        [workspace, id, ...values],
      );
      stats.rows += 1;
    }

    const tombstones = asObject(byKey.get("erp_sync_tombstones_v1"));
    const deletedIds = new Set();
    for (const [id] of Object.entries(tombstones)) {
      if (id) deletedIds.add(String(id));
    }

    for (const key of ARCHIVE_KEYS) await archive(key);

    const countries = asArray(byKey.get("erp_origin_countries_v2"));
    for (const row of countries) {
      if (!row?.id) continue;
      await upsert("erp_origin_countries", String(row.id), {
        code: text(row.code),
        name: text(row.name) || String(row.id),
        deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
      });
    }

    const units = asArray(byKey.get("erp_product_units_v1"));
    for (const row of units) {
      if (!row?.id) continue;
      await upsert("erp_units", String(row.id), {
        name: text(row.name) || String(row.id),
        extra: leftoverExtra("erp_units", row, { name: true }),
        deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
      });
    }

    const brands = asArray(byKey.get("erp_product_brands_v2"));
    async function walkBrands(nodes, parent = null) {
      for (const node of nodes) {
        if (!node?.id) continue;
        await upsert("erp_brands", String(node.id), {
          parent_id: parent,
          name: text(node.name) || String(node.id),
          deleted_at: deletedIds.has(String(node.id)) ? new Date().toISOString() : null,
        });
        if (Array.isArray(node.children)) await walkBrands(node.children, String(node.id));
      }
    }
    await walkBrands(brands);

    const cats = asArray(byKey.get("erp_categories_tree_v2"));
    async function walkCats(nodes, parent = null) {
      for (const node of nodes) {
        if (!node?.id) continue;
        await upsert("erp_categories", String(node.id), {
          parent_id: parent,
          code: text(node.code),
          name: text(node.name) || String(node.id),
          extra: leftoverExtra("erp_categories", node, { parent_id: true, code: true, name: true }),
          deleted_at: deletedIds.has(String(node.id)) ? new Date().toISOString() : null,
        });
        if (Array.isArray(node.children)) await walkCats(node.children, String(node.id));
      }
    }
    await walkCats(cats);

    const groups = asArray(byKey.get("erp_sales_groups_v2"));
    for (const row of groups) {
      if (!row?.id) continue;
      await upsert("erp_sales_groups", String(row.id), {
        name: text(row.name) || String(row.id),
        active: row.active !== false,
      });
    }

    function uniqueCode(seen, raw, id) {
      const base = text(raw) || String(id);
      if (!seen.has(base)) {
        seen.add(base);
        return base;
      }
      const next = `${base}-${id}`;
      seen.add(next);
      return next;
    }

    const branchCodes = new Set();
    const branches = asArray(byKey.get("erp_activity_branches_v1"));
    for (const row of branches) {
      if (!row?.id) continue;
      const code = uniqueCode(branchCodes, row.code, row.id);
      if (code !== (text(row.code) || String(row.id))) {
        await except("erp_activity_branches_v1", String(row.id), "duplicate_code_preserved", { code, original: row.code });
      }
      await upsert("erp_activity_branches", String(row.id), {
        code,
        name: text(row.name) || String(row.id),
        location: text(row.location),
        metadata: leftoverExtra("erp_activity_branches", row, { code: true, name: true, location: true }),
      });
    }

    const warehouseCodes = new Set();
    const warehouses = asArray(byKey.get("erp_warehouses_structure_v1"));
    for (const row of warehouses) {
      if (!row?.id) continue;
      const code = uniqueCode(warehouseCodes, row.code, row.id);
      if (code !== (text(row.code) || String(row.id))) {
        await except("erp_warehouses_structure_v1", String(row.id), "duplicate_code_preserved", { code, original: row.code });
      }
      await upsert("erp_warehouses", String(row.id), {
        code,
        name: text(row.name) || String(row.id),
        branch_id: text(row.branchId),
        notes: text(row.notes),
      });
    }

    for (const [kind, key] of [
      ["customer", "erp_customers_v1"],
      ["supplier", "erp_suppliers_v1"],
      ["hybrid", "erp_customer_suppliers_v1"],
    ]) {
      for (const row of asArray(byKey.get(key))) {
        if (!row?.id) continue;
        await upsert("erp_parties", String(row.id), {
          kind,
          name: text(row.name) || String(row.id),
          phone: text(row.phone),
          email: text(row.email),
          opening_balance: money(row.openingBalance ?? row.opening_balance),
          extra: leftoverExtra("erp_parties", row, {
            kind: true,
            name: true,
            phone: true,
            email: true,
            opening_balance: true,
          }),
          deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
        });
      }
    }

    const catalog = asArray(byKey.get("erp_product_catalog_v1"));
    const catalogIds = new Set();
    for (const row of catalog) {
      if (!row?.id) continue;
      catalogIds.add(String(row.id));
      const image = text(row.imageUrl || row.image_url);
      let imageUrl = image;
      if (image && image.startsWith("data:")) {
        imageUrl = null;
        await except("erp_product_catalog_v1", row.id, "data_url_image", { skipped: true });
      }
      const productCols = {
        sku: text(row.sku),
        warehouse_sku: text(row.warehouseSku || row.warehouse_sku),
        name_ar: text(row.nameAr || row.name_ar || row.name) || String(row.id),
        name_en: text(row.nameEn || row.name_en),
        opening_qty: money(row.openingQty ?? row.opening_qty),
        image_url: imageUrl,
        extra: leftoverExtra("erp_products", row, {
          sku: true,
          warehouse_sku: true,
          name_ar: true,
          name_en: true,
          opening_qty: true,
          image_url: true,
        }),
        deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
      };
      await upsert("erp_products", String(row.id), productCols);
      const pid = String(row.id);
      for (const code of row.barcodes || []) {
        const barcode = text(code);
        if (!barcode) continue;
        await client.query(
          `INSERT INTO public.erp_product_barcodes (workspace_id, product_id, barcode)
           VALUES ($1,$2,$3)
           ON CONFLICT DO NOTHING`,
          [workspace, pid, barcode],
        );
      }
      let su = 0;
      for (const unit of row.saleUnits || []) {
        su += 1;
        await client.query(
          `INSERT INTO public.erp_product_sale_units (workspace_id, id, product_id, unit_name, pieces_per_unit)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (workspace_id, id) DO UPDATE SET unit_name = EXCLUDED.unit_name, pieces_per_unit = EXCLUDED.pieces_per_unit`,
          [workspace, String(unit.id || `${pid}-SU${su}`), pid, text(unit.name || unit.unitName) || "قطعة", money(unit.piecesPerUnit ?? unit.pieces_per_unit ?? 1)],
        );
      }
    }

    const invoiceBag = new Map();
    for (const row of asArray(byKey.get("erp_sales_invoice_rows_v1"))) {
      if (row?.id) invoiceBag.set(String(row.id), { ...row, channel: "sales" });
    }
    for (const row of asArray(byKey.get("erp_pos_invoice_rows_v1"))) {
      if (!row?.id) continue;
      const id = String(row.id);
      const prev = invoiceBag.get(id);
      if (prev) {
        invoiceBag.set(id, { ...prev, ...row, channel: "pos" });
      } else {
        invoiceBag.set(id, { ...row, channel: "pos" });
      }
    }
    for (const row of asArray(byKey.get("erp_quotes_v1"))) {
      if (row?.id) invoiceBag.set(String(row.id), { ...row, channel: "sales", docKind: "quote" });
    }
    for (const row of asArray(byKey.get("erp_pending_sales_v1"))) {
      if (row?.id) invoiceBag.set(String(row.id), { ...row, channel: "sales", docKind: "pending" });
    }
    for (const row of invoiceBag.values()) {
      const id = String(row.id);
      await upsert("erp_invoices", id, {
        channel: row.channel === "pos" ? "pos" : "sales",
        doc_kind: row.docKind || "invoice",
        party_id: null,
        party_name: text(row.customer || row.partyName),
        type: text(row.type),
        doc_date: dateish(row.date),
        status: text(row.status),
        confirmed: !!row.confirmed,
        subtotal: money(row.subtotal),
        discount: money(row.discount),
        tax: 0,
        total: money(row.total ?? row.subtotal) - money(row.discount),
        amount_display: text(row.amount),
        paid_amount: money(row.paidAmount),
        extra: leftoverExtra("erp_invoices", row, {
          channel: true,
          doc_kind: true,
          party_name: true,
          type: true,
          doc_date: true,
          status: true,
          confirmed: true,
          subtotal: true,
          discount: true,
          total: true,
          amount_display: true,
          paid_amount: true,
        }),
        deleted_at: deletedIds.has(id) ? new Date().toISOString() : null,
      });
      const items = Array.isArray(row.invoiceItems) ? row.invoiceItems : [];
      let n = 0;
      for (const item of items) {
        n += 1;
        const lid = `${id}-L${n}`;
        const pid = text(item.productId);
        await upsert("erp_invoice_lines", lid, {
          invoice_id: id,
          line_no: n,
          product_id: pid && catalogIds.has(pid) ? pid : null,
          sku: text(item.sku || item.productId),
          name: text(item.name),
          qty: money(item.qty),
          unit: text(item.unit),
          unit_price: money(item.price || item.unitPrice),
          line_total: money(item.total || item.lineTotal),
          extra: leftoverExtra("erp_invoice_lines", item, {
            invoice_id: true,
            line_no: true,
            product_id: true,
            sku: true,
            name: true,
            qty: true,
            unit: true,
            unit_price: true,
            line_total: true,
          }),
        });
      }
    }

    const movements = asArray(byKey.get("erp_stock_movements_v1"));
    for (const row of movements) {
      if (!row?.id) continue;
      await client.query(
        `INSERT INTO public.erp_stock_applied_movements (workspace_id, movement_id, sku, qty_in, qty_out, ref_type, ref_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT DO NOTHING`,
        [
          workspace,
          String(row.id),
          text(row.sku || row.productCode) || String(row.id),
          money(row.qtyIn ?? row.qty_in),
          money(row.qtyOut ?? row.qty_out),
          text(row.refType || row.ref_type),
          text(row.refId || row.ref_id),
        ],
      );
      const qin = money(row.qtyIn ?? row.qty_in);
      const qout = money(row.qtyOut ?? row.qty_out);
      if (qin === 0 && qout === 0) {
        await except("erp_stock_movements_v1", row.id, "zero_qty_movement", row);
        continue;
      }
      await upsert("erp_stock_movements", String(row.id), {
        sku: text(row.sku || row.productCode) || String(row.id),
        product_name: text(row.productName || row.name),
        moved_on: dateish(row.date || row.movedOn) || "2026-01-01",
        ref_type: text(row.refType || row.ref_type),
        ref_id: text(row.refId || row.ref_id),
        qty_in: qin,
        qty_out: qout,
        note: text(row.note),
      });
    }

    const lots = asArray(byKey.get("erp_inventory_v1"));
    for (const row of lots) {
      if (!row?.id) continue;
      await upsert("erp_stock_lots", String(row.id), {
        sku: text(row.productCode || row.sku) || String(row.id),
        qty: money(row.qty),
        extra: leftoverExtra("erp_stock_lots", row, { sku: true, qty: true }),
      });
    }

    const employees = asArray(byKey.get("erp_employees_v1"));
    for (const row of employees) {
      if (!row?.id) continue;
      await upsert("erp_employees", String(row.id), {
        name: text(row.name) || String(row.id),
        position: text(row.position),
        status: text(row.status),
        login_email: text(row.loginEmail),
        extra: leftoverExtra("erp_employees", { ...row, loginPassword: undefined, loginPasswordHash: undefined }, {
          name: true,
          position: true,
          status: true,
          login_email: true,
        }),
        deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
      });
      if (row.loginPasswordHash || row.loginPassword) {
        stats.secrets += 1;
        await client.query(
          `INSERT INTO private.erp_auth_secrets (workspace_id, subject_type, subject_id, login_email, password_hash, extra)
           VALUES ($1,'employee',$2,$3,$4,$5::jsonb)
           ON CONFLICT (workspace_id, subject_type, subject_id) DO UPDATE
             SET login_email = EXCLUDED.login_email, password_hash = COALESCE(EXCLUDED.password_hash, private.erp_auth_secrets.password_hash)`,
          [
            workspace,
            String(row.id),
            text(row.loginEmail),
            text(row.loginPasswordHash),
            JSON.stringify({ hadPlain: Boolean(row.loginPassword) }),
          ],
        );
      }
    }

    const staff = asArray(byKey.get("erp_hr_staff_accounts_v1"));
    for (const row of staff) {
      if (!row?.id) continue;
      await upsert("erp_hr_staff_accounts", String(row.id), {
        name: text(row.name) || String(row.id),
        login_email: text(row.loginEmail),
        permissions: row.permissions || {},
        access_scope: row.accessScope || {},
        extra: leftoverExtra("erp_hr_staff_accounts", { ...row, loginPassword: undefined, loginPasswordHash: undefined }, {
          name: true,
          login_email: true,
          permissions: true,
          access_scope: true,
        }),
      });
      if (row.loginPasswordHash || row.loginPassword) {
        stats.secrets += 1;
        await client.query(
          `INSERT INTO private.erp_auth_secrets (workspace_id, subject_type, subject_id, login_email, password_hash, extra)
           VALUES ($1,'staff',$2,$3,$4,'{}'::jsonb)
           ON CONFLICT (workspace_id, subject_type, subject_id) DO UPDATE SET password_hash = COALESCE(EXCLUDED.password_hash, private.erp_auth_secrets.password_hash)`,
          [workspace, String(row.id), text(row.loginEmail), text(row.loginPasswordHash)],
        );
      }
    }

    for (const row of asArray(byKey.get("erp_attendance_v2"))) {
      if (!row?.id) continue;
      const empId = text(row.employeeId);
      if (!empId) {
        await except("erp_attendance_v2", row.id, "missing_employee", row);
        continue;
      }
      const exists = await client.query(
        `SELECT 1 FROM public.erp_employees WHERE workspace_id=$1 AND id=$2`,
        [workspace, empId],
      );
      if (!exists.rowCount) {
        await upsert("erp_employees", empId, { name: empId, extra: {} });
      }
      await upsert("erp_attendance", String(row.id), {
        employee_id: empId,
        session_date: dateish(row.date || row.sessionDate) || "2026-01-01",
        status: text(row.status),
        check_in: text(row.checkIn),
        extra: leftoverExtra("erp_attendance", row, {
          employee_id: true,
          session_date: true,
          status: true,
          check_in: true,
        }),
      });
    }

    const accounts = asArray(byKey.get("erp_accounts_v3"));
    if (accounts.length === 0) {
      const seedPath = path.join(process.cwd(), "scripts", "etl", "chart-v7.json");
      if (fs.existsSync(seedPath)) {
        const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
        for (const acc of seed) {
          await client.query(
            `INSERT INTO public.chart_of_accounts (
               workspace_id, code, name, name_en, main_section, parent_code, account_type, nature,
               schema_version, system_role, is_hidden, opening_balance, is_locked
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'numeric-v7',$9,$10,$11,true)
             ON CONFLICT (workspace_id, code) DO UPDATE SET name = EXCLUDED.name`,
            [
              workspace,
              acc.code,
              acc.name,
              acc.nameEn || acc.name,
              acc.mainSection,
              acc.parentCode,
              acc.type || "asset",
              acc.nature || "debit",
              acc.systemRole || null,
              !!acc.isHidden,
              money(acc.openingBalance),
            ],
          );
        }
      }
    } else {
      for (const acc of accounts) {
        await client.query(
          `INSERT INTO public.chart_of_accounts (workspace_id, code, name, main_section, account_type, nature, schema_version)
           VALUES ($1,$2,$3,$4,$5,$6,'imported')
           ON CONFLICT (workspace_id, code) DO NOTHING`,
          [workspace, acc.code, acc.name, acc.mainSection || "assets", acc.type || "asset", acc.nature || "debit"],
        );
      }
    }

    const journals = asArray(byKey.get("erp_journal_entries_v3"));
    for (const row of journals) {
      if (!row?.id) continue;
      await upsert("erp_journal_entries", String(row.id), {
        entry_date: dateish(row.date) || "2026-01-01",
        description: text(row.description),
        reference: text(row.reference),
        reference_type: text(row.referenceType),
        status: text(row.status) || "posted",
        party_name: text(row.partyName),
        extra: leftoverExtra("erp_journal_entries", row, {
          entry_date: true,
          description: true,
          reference: true,
          reference_type: true,
          status: true,
          party_name: true,
        }),
      });
      let n = 0;
      for (const line of row.lines || []) {
        n += 1;
        const code = text(line.accountCode);
        if (!code) {
          await except("erp_journal_entries_v3", row.id, "missing_account", line);
          continue;
        }
        const acc = await client.query(
          `SELECT 1 FROM public.chart_of_accounts WHERE workspace_id=$1 AND code=$2`,
          [workspace, code],
        );
        if (!acc.rowCount) {
          await except("erp_journal_entries_v3", row.id, "unknown_account_code", line);
          continue;
        }
        await upsert("erp_journal_lines", `${row.id}-L${n}`, {
          entry_id: String(row.id),
          line_no: n,
          account_code: code,
          account_name: text(line.accountName),
          debit: money(line.debit),
          credit: money(line.credit),
        });
      }
    }

    const log = asArray(byKey.get("erp_payroll_sync_log_v1"));
    const payrollEvents = [];
    let li = 0;
    for (const row of log) {
      li += 1;
      payrollEvents.push({
        id: String(row.id || `PSL-${li}`),
        extra: row,
        at: dateish(row.at) ? new Date(row.at).toISOString() : null,
        period_key: text(row.periodKey),
        action: text(row.action),
        source: text(row.source),
        detail: text(row.detail),
      });
    }
    let gi = 0;
    for (const row of asArray(byKey.get("erp_google_payroll_audit_v1"))) {
      gi += 1;
      payrollEvents.push({
        id: String(row.id || `GPA-${gi}`),
        extra: row,
        at: dateish(row.at) ? new Date(row.at).toISOString() : null,
        period_key: text(row.periodKey),
        action: text(row.action),
        source: text(row.source),
        detail: text(row.detail),
      });
    }
    const eventChunk = 200;
    for (let i = 0; i < payrollEvents.length; i += eventChunk) {
      const part = payrollEvents.slice(i, i + eventChunk);
      const params = [];
      const values = [];
      let p = 1;
      for (const row of part) {
        values.push(`($${p++},$${p++},$${p++}::timestamptz,$${p++},$${p++},$${p++},$${p++},$${p++}::jsonb)`);
        params.push(
          workspace,
          row.id,
          row.at,
          row.period_key,
          row.action,
          row.source,
          row.detail,
          JSON.stringify(row.extra ?? {}),
        );
      }
      await client.query(
        `INSERT INTO public.erp_payroll_sync_events
           (workspace_id, id, at, period_key, action, source, detail, extra)
         VALUES ${values.join(",")}
         ON CONFLICT (workspace_id, id) DO UPDATE SET
           extra = EXCLUDED.extra,
           at = COALESCE(EXCLUDED.at, public.erp_payroll_sync_events.at),
           period_key = COALESCE(EXCLUDED.period_key, public.erp_payroll_sync_events.period_key),
           action = COALESCE(EXCLUDED.action, public.erp_payroll_sync_events.action),
           source = COALESCE(EXCLUDED.source, public.erp_payroll_sync_events.source),
           detail = COALESCE(EXCLUDED.detail, public.erp_payroll_sync_events.detail)`,
        params,
      );
      stats.rows += part.length;
      if (i === 0 || (i + eventChunk) % 2000 === 0 || i + eventChunk >= payrollEvents.length) {
        process.stdout.write(`payroll_sync_events ${Math.min(i + eventChunk, payrollEvents.length)}/${payrollEvents.length}\n`);
      }
    }

    async function upsertSafe(table, id, cols, sourceKey) {
      try {
        await upsert(table, id, cols);
      } catch (error) {
        await except(sourceKey, id, String(error.message || error), cols);
      }
    }

    function rowToCols(table, row) {
      const allowed = new Set(TABLE_COLUMNS[table]?.columns || []);
      const cols = {};
      for (const [key, value] of Object.entries(row || {})) {
        if (value == null || CHILD_SKIP.has(key)) continue;
        const snake = camelToSnake(key);
        if (!allowed.has(snake) || ["id", "workspace_id", "created_at", "updated_at"].includes(snake)) continue;
        cols[snake] = value;
      }
      return cols;
    }

    async function ensureParty(id, kind, name) {
      if (!id) return null;
      await upsert("erp_parties", String(id), {
        kind,
        name: name || String(id),
        extra: {},
      });
      return String(id);
    }

    async function importDocs(key, table, mapRow) {
      for (const row of asArray(byKey.get(key))) {
        if (!row?.id) continue;
        const mapped = mapRow ? await mapRow(row) : {};
        const { extra: _ignore, ...rest } = mapped;
        const fromRow = rowToCols(table, row);
        await upsertSafe(
          table,
          String(row.id),
          {
            ...fromRow,
            ...rest,
            extra: leftoverExtra(table, row, { ...fromRow, ...rest }),
            deleted_at: deletedIds.has(String(row.id)) ? new Date().toISOString() : null,
          },
          key,
        );
      }
    }

    async function upsertWorkspace(table, cols) {
      const keys = Object.keys(cols);
      const values = keys.map((k) => cols[k]);
      const placeholders = keys.map((_, i) => `$${i + 2}`);
      const updates = keys.map((k) => `${k} = EXCLUDED.${k}`).join(", ");
      await client.query(
        `INSERT INTO public.${table} (workspace_id, ${keys.join(", ")})
         VALUES ($1,${placeholders.join(", ")})
         ON CONFLICT (workspace_id) DO UPDATE SET ${updates}`,
        [workspace, ...values],
      );
      stats.rows += 1;
    }

    const named = (row) => ({ name: text(row.name) || String(row.id) });
    await importDocs("erp_side_kinds_v1", "erp_side_kinds", named);
    await importDocs("erp_supplier_groups_v1", "erp_supplier_groups", named);
    await importDocs("erp_warehouse_layouts_v1", "erp_warehouse_layouts", named);
    await importDocs("erp_product_locations_v1", "erp_product_locations", (row) => ({ extra: row, sku: text(row.sku || row.productCode) }));
    await importDocs("erp_location_history_v1", "erp_location_history");
    await importDocs("erp_slotting_plans_v1", "erp_slotting_plans");
    await importDocs("erp_receipts_v1", "erp_receipts", named);
    await importDocs("erp_dispatch_v1", "erp_dispatch");
    await importDocs("erp_transfers_v1", "erp_transfers");
    await importDocs("erp_stocktake_v1", "erp_stocktake_sessions");
    await importDocs("erp_serials_v1", "erp_serials");
    await importDocs("erp_sales_returns_rows_v1", "erp_sales_returns", (row) => ({
      extra: row,
      sku: text(row.sku),
      qty: money(row.qty),
      amount: money(row.amount || row.total),
      party_id: text(row.customerId),
      doc_date: dateish(row.date),
      status: text(row.status),
    }));
    await importDocs("erp_purchase_invoice_rows_v1", "erp_purchase_invoices", async (row) => {
      const supplierId = text(row.supplierId);
      if (supplierId) await ensureParty(supplierId, "supplier", text(row.supplier));
      return {
        extra: row,
        supplier_id: supplierId,
        supplier_name: text(row.supplier),
        doc_date: dateish(row.date),
        status: row.confirmed ? "posted" : text(row.status),
        confirmed: !!row.confirmed,
        subtotal_egp: money(row.subtotalEGP),
        discount: money(row.discountEGP || row.discount),
        amount_egp: money(row.amountEGP || row.subtotalEGP),
      };
    });
    await importDocs("erp_purchase_returns_rows_v1", "erp_purchase_returns", (row) => ({
      extra: row,
      sku: text(row.sku),
      qty: money(row.qty),
      amount: money(row.amount),
      supplier_id: text(row.supplierId),
    }));
    await importDocs("erp_installments_v1", "erp_installments");
    await importDocs("erp_checks_v1", "erp_checks");
    await importDocs("erp_promissory_notes_v1", "erp_promissory_notes", named);
    await importDocs("erp_payment_plans_v1", "erp_payment_plans");
    await importDocs("erp_shipments_v1", "erp_shipments");
    await importDocs("erp_customs_v1", "erp_customs");
    await importDocs("erp_lcs_v1", "erp_lcs");
    await importDocs("erp_landed_cost_calcs_v1", "erp_landed_costs");
    await importDocs("erp_pos_discount_requests_v1", "erp_pos_discount_requests");
    await importDocs("erp_treasury_transactions_v1", "erp_treasury_transactions", (row) => ({
      extra: row,
      tx_type: text(row.type),
      description: text(row.description),
      amount: money(row.amount),
      tx_date: dateish(row.date),
      pay_via: text(row.payVia),
      created_by: text(row.by),
      status: text(row.status) || "posted",
      finalized: true,
    }));
    await importDocs("erp_accounting_audit_v1", "erp_accounting_audit");
    await importDocs("erp_ops_audit_v1", "erp_ops_audit");
    await importDocs("erp_expenses_v1", "erp_expenses");
    await importDocs("erp_leaves_v1", "erp_leaves", (row) => ({ extra: row, employee_id: text(row.employeeId) }));
    await importDocs("erp_hr_leave_types_v1", "erp_leave_types", named);
    await importDocs("erp_hr_shifts_v1", "erp_shifts", named);
    await importDocs("erp_departments_v1", "erp_departments", named);
    await importDocs("erp_hr_work_locations_v1", "erp_work_locations", named);
    await importDocs("erp_hr_tasks_v1", "erp_hr_tasks", named);
    await importDocs("erp_hr_task_categories_v1", "erp_hr_task_categories", named);
    await importDocs("erp_hr_task_notifications_v1", "erp_hr_task_notifications");
    await importDocs("erp_hr_kpi_reviews_v1", "erp_hr_kpi_reviews");
    await importDocs("erp_hr_time_allowance_v1", "erp_hr_time_allowances");
    await importDocs("erp_performance_adjustments_v1", "erp_performance_adjustments");
    const payrollRuns = asObject(byKey.get("erp_payroll_runs_v1"));
    for (const [period, run] of Object.entries(payrollRuns)) {
      if (!run || typeof run !== "object") continue;
      await upsertSafe("erp_payroll_runs", period, {
        period_key: period,
        extra: JSON.parse(JSON.stringify(run ?? {})),
        status: text(run.status),
        settings_snapshot: JSON.parse(JSON.stringify(run.settingsSnapshot || {})),
        audit: JSON.parse(JSON.stringify(run.audit || [])),
        journal_ref: text(run.journalRef),
      }, "erp_payroll_runs_v1");
      for (const row of run.rows || []) {
        if (!row?.id) continue;
        await upsertSafe("erp_payroll_lines", String(row.id), {
          run_id: period,
          extra: row,
          employee_name: text(row.name),
          job_title: text(row.jobTitle),
          base_salary: money(row.baseSalary),
          net: money(row.net),
        }, "erp_payroll_runs_v1");
      }
    }
    for (const row of asArray(byKey.get("erp_payroll_v1"))) {
      if (!row?.id) continue;
      const period = text(row.periodKey) || Object.keys(payrollRuns)[0] || "current";
      await upsertSafe("erp_payroll_runs", period, {
        period_key: period,
        extra: { periodKey: period },
      }, "erp_payroll_v1");
      await upsertSafe("erp_payroll_lines", String(row.id), {
        run_id: period,
        extra: row,
        employee_name: text(row.name),
        job_title: text(row.jobTitle),
        base_salary: money(row.baseSalary),
        net: money(row.net),
      }, "erp_payroll_v1");
    }
    const googleRuns = asObject(byKey.get("erp_google_payroll_v1"));
    for (const [period, run] of Object.entries(googleRuns)) {
      if (!run || typeof run !== "object") continue;
      await upsertSafe("erp_google_payroll_runs", period, {
        period_key: period,
        extra: run,
        status: text(run.status),
      }, "erp_google_payroll_v1");
    }
    if (byKey.has("erp_payroll_sheet_layout_v1")) {
      await client.query(
        `INSERT INTO public.erp_payroll_sheet_layout (workspace_id, id, layout)
         VALUES ($1,'default',$2::jsonb)
         ON CONFLICT (workspace_id, id) DO UPDATE SET layout = EXCLUDED.layout`,
        [workspace, JSON.stringify(parseJson(byKey.get("erp_payroll_sheet_layout_v1")) || [])],
      );
      stats.rows += 1;
    }
    if (byKey.has("erp_payroll_column_labels_v1")) {
      await client.query(
        `INSERT INTO public.erp_payroll_column_labels (workspace_id, id, labels)
         VALUES ($1,'default',$2::jsonb)
         ON CONFLICT (workspace_id, id) DO UPDATE SET labels = EXCLUDED.labels`,
        [workspace, JSON.stringify(parseJson(byKey.get("erp_payroll_column_labels_v1")) || {})],
      );
      stats.rows += 1;
    }
    await importDocs("erp_payroll_commission_v2", "erp_payroll_commissions");
    await importDocs("erp_payroll_annual_incentives_v2", "erp_payroll_annual_incentives");
    await importDocs("erp_payroll_annual_pool_v1", "erp_payroll_annual_pools");
    await importDocs("erp_payroll_custom_items_v1", "erp_payroll_custom_items");
    await importDocs("erp_payroll_debts_v1", "erp_payroll_debts");
    await importDocs("erp_payroll_advance_requests_v1", "erp_payroll_advances");
    await importDocs("erp_google_payroll_snapshots_v1", "erp_google_payroll_snapshots");
    await importDocs("erp_notifications_v1", "erp_notifications");
    await importDocs("erp_legal_cases_v2", "erp_legal_cases");
    await importDocs("erp_contracts_v1", "erp_contracts");
    await importDocs("erp_contract_renewal_alerts_sent", "erp_contract_alert_log");
    await importDocs("erp_complaints_v1", "erp_complaints");
    await importDocs("erp_suggestions_v1", "erp_suggestions");
    await importDocs("erp_maintenance_jobs_v2", "erp_maintenance_jobs");
    await importDocs("erp_maintenance_v1", "erp_maintenance_jobs");
    await importDocs("erp_assets_v1", "erp_assets");
    await importDocs("erp_real_estate_v1", "erp_real_estate");
    await importDocs("erp_container_types_v1", "erp_container_types", named);
    await importDocs("erp_container_shipments_v1", "erp_container_shipments");
    await importDocs("erp_container_plans_v1", "erp_container_plans");
    await importDocs("erp_attendance_presence_v1", "erp_attendance_presence", (row) => ({
      extra: row,
      employee_id: text(row.employeeId),
    }));
    await importDocs("erp_accounting_closings_v1", "erp_period_closings");
    await importDocs("erp_sales_stock_holds_v1", "erp_stock_holds");

    for (const row of asArray(byKey.get("erp_goods_receipts_v1"))) {
      if (!row?.id) continue;
      await upsertSafe("erp_goods_receipts", String(row.id), {
        extra: row,
        status: text(row.status),
        doc_date: dateish(row.date),
      }, "erp_goods_receipts_v1");
      let n = 0;
      for (const item of row.items || row.lines || []) {
        n += 1;
        await upsertSafe("erp_goods_receipt_lines", `${row.id}-L${n}`, {
          receipt_id: String(row.id),
          line_no: n,
          sku: text(item.sku || item.productId),
          name: text(item.name),
          qty: money(item.qty),
          extra: item,
        }, "erp_goods_receipts_v1");
      }
    }

    for (const row of asArray(byKey.get("erp_currency_rates_v1"))) {
      const code = text(row.code || row.id);
      if (!code) continue;
      try {
        await client.query(
          `INSERT INTO public.erp_currency_rates (workspace_id, code, name, buy, sell, central, extra)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
           ON CONFLICT (workspace_id, code) DO UPDATE SET extra = EXCLUDED.extra`,
          [workspace, code, text(row.name), money(row.buy), money(row.sell), money(row.central), JSON.stringify(row)],
        );
        stats.rows += 1;
      } catch (error) {
        await except("erp_currency_rates_v1", code, String(error.message || error), row);
      }
    }

    if (byKey.has("erp_hr_policy_v1")) {
      await upsertWorkspace("erp_hr_policy", { settings: parseJson(byKey.get("erp_hr_policy_v1")) || {} });
    }
    if (byKey.has("erp_accounting_governance_v2")) {
      await upsertWorkspace("erp_accounting_governance", { settings: parseJson(byKey.get("erp_accounting_governance_v2")) || {} });
    }
    if (byKey.has("erp_company_profile_v1")) {
      await upsertWorkspace("erp_company_profile", { extra: parseJson(byKey.get("erp_company_profile_v1")) || {} });
    }
    if (byKey.has("erp_google_payroll_settings_v1")) {
      const settings = asObject(byKey.get("erp_google_payroll_settings_v1"));
      delete settings.refreshToken;
      delete settings.accessToken;
      await upsertWorkspace("erp_google_payroll_settings", { extra: settings });
    }
    if (byKey.has("erp_google_payroll_live_v1")) {
      await upsertWorkspace("erp_google_payroll_live", { extra: asObject(byKey.get("erp_google_payroll_live_v1")) });
    }
    if (byKey.has("erp_payroll_islam_settings_v1")) {
      await upsertWorkspace("erp_payroll_islam_settings", { extra: asObject(byKey.get("erp_payroll_islam_settings_v1")) });
    }
    if (byKey.has("erp_payroll_sheet_removed_v1")) {
      await upsertWorkspace("erp_payroll_sheet_removed", { extra: asObject(byKey.get("erp_payroll_sheet_removed_v1")) });
    }

    for (const row of asArray(byKey.get("erp_portal_logins_v1"))) {
      if (!row?.employeeId && !row?.id) continue;
      stats.secrets += 1;
      await client.query(
        `INSERT INTO private.erp_auth_secrets (workspace_id, subject_type, subject_id, login_email, password_hash, extra)
         VALUES ($1,'portal',$2,$3,$4,'{}'::jsonb)
         ON CONFLICT (workspace_id, subject_type, subject_id) DO UPDATE SET password_hash = COALESCE(EXCLUDED.password_hash, private.erp_auth_secrets.password_hash)`,
        [workspace, String(row.employeeId || row.id), text(row.loginEmail), text(row.loginPasswordHash)],
      );
    }

    const journalCodes = await client.query(
      `SELECT DISTINCT l.account_code
       FROM public.erp_journal_lines l
       WHERE l.workspace_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM public.chart_of_accounts c
           WHERE c.workspace_id = l.workspace_id AND c.code = l.account_code
         )`,
      [workspace],
    );
    for (const row of journalCodes.rows) {
      await except("erp_journal_entries_v3", row.account_code, "unknown_account_code", row);
    }

    const recomputed = await client.query(
      `SELECT sku, SUM(qty_in - qty_out) AS qty
       FROM public.erp_stock_movements
       WHERE workspace_id = $1
       GROUP BY sku`,
      [workspace],
    );
    for (const row of recomputed.rows) {
      await client.query(
        `INSERT INTO public.erp_stock_balances (workspace_id, sku, qty)
         VALUES ($1,$2,$3)
         ON CONFLICT (workspace_id, sku) DO UPDATE SET qty = EXCLUDED.qty`,
        [workspace, row.sku, row.qty],
      );
      if (Number(row.qty) < 0) {
        await except("erp_stock_movements_v1", row.sku, "negative_balance_preserved", row);
      }
    }

    const invoiceCount = await client.query(
      `SELECT count(*)::int AS n, coalesce(sum(total),0)::float AS total FROM public.erp_invoices WHERE workspace_id=$1 AND deleted_at IS NULL`,
      [workspace],
    );
    const journalBal = await client.query(
      `SELECT e.id, coalesce(sum(l.debit),0) AS debit, coalesce(sum(l.credit),0) AS credit
       FROM public.erp_journal_entries e
       LEFT JOIN public.erp_journal_lines l ON l.workspace_id=e.workspace_id AND l.entry_id=e.id
       WHERE e.workspace_id=$1
       GROUP BY e.id
       HAVING abs(coalesce(sum(l.debit),0) - coalesce(sum(l.credit),0)) > 0.009`,
      [workspace],
    );
    for (const row of journalBal.rows) {
      await except("erp_journal_entries_v3", row.id, "unbalanced_journal", row);
    }
    stats.keys = byKey.size;
    stats.reconcile = {
      invoices: invoiceCount.rows[0].n,
      invoiceTotal: invoiceCount.rows[0].total,
      unbalancedJournals: journalBal.rowCount,
      exceptions: stats.exceptions,
    };
    return stats;
  } finally {
    if (owned) await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1].replaceAll("\\", "/")}` || process.argv[1]?.endsWith("kv-to-relational.mjs")) {
  const database = arg("--database", process.env.ETL_DATABASE_URL || "");
  const file = arg("--file");
  const workspace = arg("--workspace", "eltemna-group");
  const allowLive = process.argv.includes("--allow-live");
  if (!database || !file) {
    console.error("Usage: node scripts/etl/kv-to-relational.mjs --database postgres://... --file snapshot.json --workspace eltemna-group [--allow-live]");
    process.exit(1);
  }
  const snapshot = JSON.parse(fs.readFileSync(file, "utf8"));
  const stats = await runEtl({ connectionString: database, snapshot, workspace, allowLive });
  console.log(JSON.stringify(stats, null, 2));
}
