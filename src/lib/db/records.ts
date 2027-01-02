import { peekCommitted, putCommitted } from "@/lib/erpCommittedCache";
import {
  CHILD_TABLES,
  DEFAULT_LIST_LIMIT,
  POS_CATALOG_CHILD_TABLES,
  detailSelect,
  listSelect,
  moneyValue,
  pkColumn,
  tableHas,
} from "@/lib/db/columns";
import { erpRpc, erpTable } from "@/lib/db/client";
import {
  CHILD_OWNED_KV_KEYS,
  DOCUMENT_SINGLETON_KEYS,
  INVOICE_FILTER,
  KV_TABLE,
  PARTY_KIND,
  PERIOD_BAG_KEYS,
  SINGLETON_KEYS,
  TREE_TABLES,
  childrenOf,
  documentToSqlRow,
  flattenTree,
  flattenWarehouseNodes,
  nestTree,
  nestWarehouseNodes,
  rowToKvDocument,
} from "@/lib/db/mappers";
import { erpQueryClient } from "@/lib/db/queryClient";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

export type ListOpts = {
  select?: "list" | "detail" | "pos";
  q?: string;
  qColumn?: string;
  filters?: Record<string, string | number | boolean | null>;
  page?: number;
  pageSize?: number;
  order?: string;
  ascending?: boolean;
  includeDeleted?: boolean;
  exactCount?: boolean;
};

export type RecordWriteResult = { ok: true; id: string } | { ok: false; error: string };

const pending = new Map<string, Promise<void>>();
let writeEpoch = 0;
let suppressQuerySync = 0;

export function cancelPendingBusinessWrites() {
  writeEpoch += 1;
  pending.clear();
}

export function pendingBusinessWrite(key?: string): Promise<void> {
  if (key) return pending.get(key) || Promise.resolve();
  return Promise.all([...pending.values()]).then(() => undefined);
}

function tableFor(key: string): string | null {
  return KV_TABLE[key] || SINGLETON_KEYS[key]?.table || DOCUMENT_SINGLETON_KEYS[key]?.table || null;
}

function currentPayrollPeriodKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function domainFilters(key: string): Record<string, string> {
  const filters: Record<string, string> = {};
  if (PARTY_KIND[key]) filters.kind = PARTY_KIND[key];
  const inv = INVOICE_FILTER[key];
  if (inv?.channel) filters.channel = inv.channel;
  if (inv?.docKind) filters.doc_kind = inv.docKind;
  if (key === "erp_payroll_v1") filters.run_id = currentPayrollPeriodKey();
  return filters;
}

async function ensurePayrollRun(workspace: string, runId: string) {
  const id = String(runId || "").trim();
  if (!id) return;
  const existing = await erpTable("erp_payroll_runs").select("id").eq("id", id).maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data) return;
  const inserted = await erpTable("erp_payroll_runs").insert({
    workspace_id: workspace,
    id,
    period_key: id,
    extra: {},
    settings_snapshot: {},
    audit: [],
  });
  if (inserted.error && !/duplicate|unique/i.test(inserted.error.message)) {
    throw new Error(inserted.error.message);
  }
}

function recordId(rec: Record<string, unknown>): string {
  return String(rec.id || rec.code || "");
}

function cacheArray(key: string): Record<string, unknown>[] {
  const raw = peekCommitted(key);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

function cacheObject(key: string): Record<string, unknown> {
  const raw = peekCommitted(key);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function patchCommittedRecord(
  key: string,
  id: string,
  doc: Record<string, unknown> | null,
  event: "INSERT" | "UPDATE" | "DELETE",
) {
  if (PERIOD_BAG_KEYS.has(key) || SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key]) {
    if (event === "DELETE") {
      const bag = cacheObject(key);
      delete bag[id];
      putCommitted(key, JSON.stringify(bag), Date.now(), "server");
      syncQueryCache(key);
      return;
    }
    const bag = cacheObject(key);
    bag[id] = { ...(typeof bag[id] === "object" && bag[id] ? (bag[id] as object) : {}), ...doc, id };
    putCommitted(key, JSON.stringify(bag), Date.now(), "server");
    syncQueryCache(key);
    return;
  }
  const rows = cacheArray(key);
  if (event === "DELETE") {
    putCommitted(key, JSON.stringify(rows.filter((row) => recordId(row) !== id)), Date.now(), "server");
    syncQueryCache(key);
    return;
  }
  const next = rows.some((row) => recordId(row) === id)
    ? rows.map((row) => (recordId(row) === id ? { ...row, ...doc, id } : row))
    : [...rows, { ...doc, id }];
  putCommitted(key, JSON.stringify(next), Date.now(), "server");
  syncQueryCache(key);
}

function syncQueryCache(key: string) {
  if (suppressQuerySync > 0) return;
  const client = erpQueryClient();
  if (!client) return;
  const ws = workspaceFromJwt();
  const scope = permissionScopeFromJwt();
  const raw = peekCommitted(key);
  client.setQueriesData({ queryKey: ["erp", ws, scope, key] }, (old) => {
    if (old == null) return old;
    if (PERIOD_BAG_KEYS.has(key) || SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key]) {
      try {
        return raw ? JSON.parse(raw) : old;
      } catch {
        return old;
      }
    }
    const rows = cacheArray(key);
    if (Array.isArray(old)) return rows;
    if (typeof old === "object" && old && "rows" in (old as { rows?: unknown })) {
      return { ...(old as object), rows, count: rows.length };
    }
    return old;
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("erp-cloud-data-updated", { detail: { keys: [key] } }));
    if (key === "erp_product_catalog_v1") {
      window.dispatchEvent(new Event("erp-catalog-updated"));
    }
  }
}

const sqlMetrics = { calls: 0, bytes: 0, startedAt: Date.now() };

function recordSqlTraffic(bytes: number) {
  sqlMetrics.calls += 1;
  sqlMetrics.bytes += Math.max(0, Number(bytes) || 0);
}

export function getSqlHydrateMetrics() {
  return { ...sqlMetrics, elapsedMs: Date.now() - sqlMetrics.startedAt };
}

export function resetSqlHydrateMetrics() {
  sqlMetrics.calls = 0;
  sqlMetrics.bytes = 0;
  sqlMetrics.startedAt = Date.now();
}

async function queryRows(table: string, opts: ListOpts = {}, extraFilters?: Record<string, string>) {
  const cols = opts.select === "list" ? listSelect(table) : detailSelect(table);
  let q = erpTable(table).select(cols, opts.exactCount ? { count: "exact" } : undefined);
  if (!opts.includeDeleted && tableHas(table, "deleted_at")) q = q.is("deleted_at", null);
  const filters = { ...(extraFilters || {}), ...(opts.filters || {}) };
  for (const [col, val] of Object.entries(filters)) {
    if (val == null) q = q.is(col, null);
    else q = q.eq(col, val);
  }
  if (opts.q && (opts.qColumn || tableHas(table, "name"))) {
    q = q.ilike(opts.qColumn || "name", `%${opts.q}%`);
  }
  const order = opts.order || (tableHas(table, "updated_at") ? "updated_at" : pkColumn(table));
  q = q.order(order, { ascending: opts.ascending ?? order !== "updated_at" });
  const pageSize = opts.pageSize ?? 500;
  const page = Math.max(1, opts.page || 1);
  const from = (page - 1) * pageSize;
  q = q.range(from, from + pageSize - 1);
  const { data, error, count } = await q;
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  recordSqlTraffic(JSON.stringify(rows).length);
  return { rows, count: count ?? rows.length };
}

async function queryAllRows(table: string, opts: ListOpts = {}, extraFilters?: Record<string, string>) {
  const pageSize = Math.min(opts.pageSize || 500, 500);
  let page = 1;
  const all: Record<string, unknown>[] = [];
  while (page <= 50) {
    const { rows } = await queryRows(table, { ...opts, page, pageSize }, extraFilters);
    all.push(...rows);
    if (rows.length < pageSize) break;
    page += 1;
  }
  return { rows: all, count: all.length };
}

async function existingRecordIds(key: string, table: string): Promise<string[]> {
  const pk = pkColumn(table);
  let q = erpTable(table).select(pk);
  if (tableHas(table, "deleted_at")) q = q.is("deleted_at", null);
  for (const [col, val] of Object.entries(domainFilters(key))) {
    q = q.eq(col, val);
  }
  const { data, error } = await q.range(0, 9999);
  if (error) throw new Error(error.message);
  return ((data as Array<Record<string, unknown>>) || [])
    .map((row) => String(row[pk] || ""))
    .filter(Boolean);
}

function childSpecs(table: string) {
  return CHILD_TABLES[table] || [];
}

async function replaceChildSpec(
  spec: (typeof CHILD_TABLES)[string][number],
  parentId: string,
  rec: Record<string, unknown>,
  workspace: string,
) {
  if (spec.mode === "barcodes") {
    const codes = (Array.isArray(rec.barcodes) ? rec.barcodes : [])
      .map((code) => String(code || "").trim())
      .filter(Boolean);
    const del = await erpTable(spec.table).delete().eq(spec.fk, parentId);
    if (del.error) throw new Error(del.error.message);
    if (!codes.length) return;
    const payload = codes.map((barcode) => ({
      workspace_id: workspace,
      product_id: parentId,
      barcode,
    }));
    const { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,barcode" });
    if (error) throw new Error(error.message);
    return;
  }
  if (spec.mode === "prices") {
    const del = await erpTable(spec.table).delete().eq(spec.fk, parentId);
    if (del.error) throw new Error(del.error.message);
    const payload: Record<string, unknown>[] = [];
    const pushPrices = (list: unknown, kind: string, source: string) => {
      if (!Array.isArray(list)) return;
      list.forEach((row, i) => {
        const item = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
        const sql = documentToSqlRow(
          spec.table,
          {
            ...item,
            id: String(item.id || `${parentId}-${kind}-${source}-${i + 1}`),
            kind,
            source,
            amount: item.amount ?? item.price ?? item.value,
            label: item.label ?? item.name,
            isDefault: item.isDefault ?? item.default,
            groupId: item.groupId,
          },
          workspace,
        );
        sql[spec.fk] = parentId;
        payload.push(sql);
      });
    };
    pushPrices(rec.salePrices, "sale", "named");
    pushPrices(rec.purchasePrices, "purchase", "named");
    pushPrices(rec.tierPrices, "sale", "tier");
    pushPrices(rec.tierPurchasePrices, "purchase", "tier");
    if (!payload.length) return;
    const { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,id" });
    if (error) throw new Error(error.message);
    return;
  }
  if (spec.mode === "components") {
    const del = await erpTable(spec.table).delete().eq(spec.fk, parentId);
    if (del.error) throw new Error(del.error.message);
    const payload: Record<string, unknown>[] = [];
    const pushKind = (list: unknown, kind: string) => {
      if (!Array.isArray(list)) return;
      list.forEach((row, i) => {
        const item = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
        const sql = documentToSqlRow(
          spec.table,
          { ...item, id: String(item.id || `${parentId}-${kind}-${i + 1}`), kind },
          workspace,
        );
        sql[spec.fk] = parentId;
        sql.kind = kind;
        payload.push(sql);
      });
    };
    pushKind(rec.comboLines, "combo");
    pushKind(rec.assemblyLines, "assembly");
    if (!payload.length) return;
    const { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,id" });
    if (error) throw new Error(error.message);
    return;
  }
  if (spec.mode === "branch_stock") {
    const del = await erpTable(spec.table).delete().eq(spec.fk, parentId);
    if (del.error) throw new Error(del.error.message);
    const list = Array.isArray(rec.branchStocks) ? (rec.branchStocks as Record<string, unknown>[]) : [];
    const payload = list
      .map((row) => {
        const branchId = String(row.branchId || row.branch_id || "").trim();
        if (!branchId) return null;
        return {
          workspace_id: workspace,
          product_id: parentId,
          branch_id: branchId,
          qty: moneyValue(row.qty ?? row.quantity) ?? 0,
          extra: {},
        };
      })
      .filter(Boolean);
    if (!payload.length) return;
    const { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,product_id,branch_id" });
    if (error) throw new Error(error.message);
    return;
  }
  if (spec.mode === "warehouse_nodes") {
    const del = await erpTable(spec.table).delete().eq(spec.fk, parentId);
    if (del.error) throw new Error(del.error.message);
    const payload = flattenWarehouseNodes(rec, parentId, workspace);
    if (!payload.length) return;
    const { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,id" });
    if (error) throw new Error(error.message);
    return;
  }
  const kids = childrenOf(rec, spec.fields);
  const existing = await erpTable(spec.table).select("id").eq(spec.fk, parentId);
  if (existing.error) throw new Error(existing.error.message);
  const keep = new Set(kids.map((row, i) => String(row.id || `${parentId}-${i + 1}`)));
  const prev = Array.isArray(existing.data) ? (existing.data as Array<{ id?: string }>) : [];
  for (const row of prev) {
    const id = String(row.id || "");
    if (id && !keep.has(id)) {
      const del = await erpTable(spec.table).delete().eq("id", id).eq(spec.fk, parentId);
      if (del.error) throw new Error(del.error.message);
    }
  }
  if (!kids.length) return;
  if (spec.table === "erp_payroll_lines") {
    await ensurePayrollRun(workspace, parentId);
  }
  const payload = kids.map((row, i) => {
    const id = String(row.id || `${parentId}-${i + 1}`);
    const sql = documentToSqlRow(spec.table, { ...row, id }, workspace);
    sql[spec.fk] = parentId;
    if (tableHas(spec.table, "line_no")) sql.line_no = i;
    return sql;
  });
  let { error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,id" });
  if (error && spec.table === "erp_payroll_lines" && /employee_id/i.test(error.message)) {
    for (const row of payload) row.employee_id = null;
    ({ error } = await erpTable(spec.table).upsert(payload, { onConflict: "workspace_id,id" }));
  }
  if (error) throw new Error(error.message);
}

async function replaceChildren(
  parentTable: string,
  parentId: string,
  rec: Record<string, unknown>,
  workspace: string,
) {
  for (const spec of childSpecs(parentTable)) {
    await replaceChildSpec(spec, parentId, rec, workspace);
  }
}

function applyChildRows(
  spec: (typeof CHILD_TABLES)[string][number],
  byId: Map<string, Record<string, unknown>>,
  rows: Record<string, unknown>[],
) {
  const grouped = new Map<string, Record<string, unknown>[]>();
  for (const line of rows) {
    const pid = String(line[spec.fk] || "");
    const list = grouped.get(pid) || [];
    list.push(line);
    grouped.set(pid, list);
  }
  for (const [pid, doc] of byId) {
    const lines = grouped.get(pid) || [];
    if (spec.mode === "barcodes") {
      doc.barcodes = lines.map((row) => String(row.barcode || "")).filter(Boolean);
      continue;
    }
    if (spec.mode === "prices") {
      const mapped = lines.map(rowToKvDocument);
      doc.salePrices = mapped.filter((row) => row.kind === "sale" && row.source === "named");
      doc.purchasePrices = mapped.filter((row) => row.kind === "purchase" && row.source === "named");
      doc.tierPrices = mapped.filter((row) => row.kind === "sale" && row.source === "tier");
      doc.tierPurchasePrices = mapped.filter((row) => row.kind === "purchase" && row.source === "tier");
      continue;
    }
    if (spec.mode === "components") {
      const mapped = lines.map(rowToKvDocument);
      doc.comboLines = mapped.filter((row) => row.kind !== "assembly");
      doc.assemblyLines = mapped.filter((row) => row.kind === "assembly");
      continue;
    }
    if (spec.mode === "branch_stock") {
      doc.branchStocks = lines.map(rowToKvDocument);
      continue;
    }
    if (spec.mode === "warehouse_nodes") {
      const rooms = nestWarehouseNodes(lines);
      const floors =
        doc.roomFloors && typeof doc.roomFloors === "object" && !Array.isArray(doc.roomFloors)
          ? (doc.roomFloors as Record<string, unknown>)
          : {};
      doc.rooms = rooms.map((room) => ({
        ...room,
        floor: floors[String(room.id)] ?? room.floor,
      }));
      continue;
    }
    doc[spec.fields[0]] = lines.map(rowToKvDocument);
  }
}

async function attachChildren(
  table: string,
  docs: Record<string, unknown>[],
  allowedTables?: Set<string>,
) {
  if (!docs.length) return docs;
  const specs = childSpecs(table).filter((spec) => !allowedTables || allowedTables.has(spec.table));
  if (!specs.length) return docs;
  const ids = docs.map((d) => String(d.id || "")).filter(Boolean);
  if (!ids.length) return docs;
  const byId = new Map(docs.map((d) => [String(d.id || ""), { ...d }]));
  const results = await Promise.all(
    specs.map(async (spec) => {
      const cols = detailSelect(spec.table);
      const child = await erpTable(spec.table).select(cols && cols !== "*" ? cols : "*").in(spec.fk, ids);
      if (child.error) {
        console.warn("[erp] child load failed", spec.table, child.error.message);
        return { spec, rows: [] as Record<string, unknown>[] };
      }
      const rows = (child.data as Record<string, unknown>[]) || [];
      recordSqlTraffic(JSON.stringify(rows).length);
      return { spec, rows };
    }),
  );
  for (const { spec, rows } of results) applyChildRows(spec, byId, rows);
  return [...byId.values()];
}

async function attachStockBalances(docs: Record<string, unknown>[]) {
  const skus = [
    ...new Set(
      docs
        .flatMap((doc) => [doc.warehouseSku, doc.sku, doc.id])
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  ];
  if (!skus.length) return docs;
  const { data, error } = await erpTable("erp_stock_balances").select("sku,qty,side_a,side_b").in("sku", skus);
  if (error) {
    console.warn("[erp] stock balances load failed", error.message);
    return docs;
  }
  const rows = (data as Array<{ sku?: string; qty?: number; side_a?: number; side_b?: number }>) || [];
  recordSqlTraffic(JSON.stringify(rows).length);
  const bySku = new Map(rows.map((row) => [String(row.sku || ""), row]));
  return docs.map((doc) => {
    const hit =
      bySku.get(String(doc.warehouseSku || "")) ||
      bySku.get(String(doc.sku || "")) ||
      bySku.get(String(doc.id || ""));
    if (!hit) return doc;
    const qty = Number(hit.qty) || 0;
    return {
      ...doc,
      qty,
      availableQty: qty,
      onHand: qty,
      sideA: Number(hit.side_a) || 0,
      sideB: Number(hit.side_b) || 0,
    };
  });
}

function confirmedInvoice(rec: Record<string, unknown>) {
  return rec.confirmed === true || rec.status === "confirmed" || rec.status === "posted";
}

async function writeViaRpc(key: string, table: string, rec: Record<string, unknown>) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  const id = recordId(rec);
  if (table === "erp_invoices" && confirmedInvoice(rec)) {
    const { error } = await erpRpc("erp_confirm_sales_invoice", {
      p_workspace: ws,
      p_invoice_id: id,
      p_payload: rec,
    });
    if (error) throw new Error(error.message);
    return true;
  }
  if (
    table === "erp_purchase_invoices" &&
    (rec.confirmed === true || rec.status === "posted") &&
    rec.shippingType !== "opening" &&
    rec.invoiceKind !== "opening"
  ) {
    const { error } = await erpRpc("erp_post_purchase_invoice", {
      p_workspace: ws,
      p_invoice_id: id,
      p_payload: rec,
    });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_sales_returns" && (rec.confirmed === true || rec.status === "posted")) {
    const { error } = await erpRpc("erp_post_sales_return", {
      p_workspace: ws,
      p_return_id: id,
      p_payload: rec,
    });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_purchase_returns" && (rec.confirmed === true || rec.status === "posted")) {
    const { error } = await erpRpc("erp_post_purchase_return", {
      p_workspace: ws,
      p_return_id: id,
      p_payload: rec,
    });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_journal_entries" && rec.status === "posted") {
    const { error } = await erpRpc("erp_post_journal", { p_workspace: ws, p_payload: rec });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_treasury_transactions" && (rec.finalized === true || rec.status === "posted")) {
    const { error } = await erpRpc("erp_post_treasury", { p_workspace: ws, p_payload: rec });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_goods_receipts" && (rec.status === "received" || rec.received === true)) {
    const { error } = await erpRpc("erp_receive_goods", {
      p_workspace: ws,
      p_receipt_id: id,
      p_payload: rec,
    });
    if (error) throw new Error(error.message);
    return true;
  }
  if (table === "erp_stock_movements") {
    const ref = String(rec.refType || rec.ref_type || "");
    if (ref === "transfer") {
      const { error } = await erpRpc("erp_transfer_stock", { p_workspace: ws, p_payload: rec });
      if (error) throw new Error(error.message);
      return true;
    }
    if (ref === "adjustment" || ref === "opening") {
      const { error } = await erpRpc("erp_adjust_stock", { p_workspace: ws, p_payload: rec });
      if (error) throw new Error(error.message);
      return true;
    }
  }
  if (table === "erp_attendance" && (rec.punch === true || rec.source === "punch")) {
    const { error } = await erpRpc("erp_punch_attendance", { p_workspace: ws, p_payload: rec });
    if (error) throw new Error(error.message);
    return true;
  }
  void key;
  return false;
}

async function upsertAuthSecret(key: string, rec: Record<string, unknown>, workspace: string) {
  if (key !== "erp_employees_v1" && key !== "erp_hr_staff_accounts_v1") return;
  const hash = String(rec.loginPasswordHash || "");
  if (!hash) return;
  const { error } = await erpRpc("erp_upsert_auth_secret", {
    p_workspace: workspace,
    p_subject_type: key === "erp_hr_staff_accounts_v1" ? "staff" : "employee",
    p_subject_id: recordId(rec),
    p_login_email: rec.loginEmail || null,
    p_password_hash: hash,
  });
  if (error) throw new Error(error.message);
}

export async function listRecords<T = Record<string, unknown>>(
  key: string,
  opts: ListOpts = {},
): Promise<{ rows: T[]; count: number }> {
  const ws = workspaceFromJwt();
  if (!ws) return { rows: cacheArray(key) as T[], count: cacheArray(key).length };
  const table = tableFor(key);
  if (!table) return { rows: cacheArray(key) as T[], count: cacheArray(key).length };
  const limit = opts.pageSize ?? DEFAULT_LIST_LIMIT[key] ?? DEFAULT_LIST_LIMIT[table] ?? 500;
  const fetchAll = !opts.page && !opts.q && !opts.filters;
  const { rows, count } = fetchAll
    ? await queryAllRows(table, { ...opts, pageSize: limit }, domainFilters(key))
    : await queryRows(table, { ...opts, pageSize: limit }, domainFilters(key));
  let docs = rows.map(rowToKvDocument);
  if (TREE_TABLES.has(table) && !opts.page) docs = nestTree(docs);
  const wantPos = opts.select === "pos" || (opts.select !== "list" && key === "erp_product_catalog_v1");
  if (wantPos && table === "erp_products" && docs.length) {
    docs = await attachChildren(table, docs, POS_CATALOG_CHILD_TABLES);
    docs = await attachStockBalances(docs);
  } else if (opts.select !== "list" && docs.length && docs.length <= 300) {
    docs = await attachChildren(table, docs);
  }
  if (fetchAll) {
    putCommitted(key, JSON.stringify(TREE_TABLES.has(table) ? nestTree(docs) : docs), Date.now(), "server");
    syncQueryCache(key);
  }
  return { rows: docs as T[], count };
}

export async function getRecord<T = Record<string, unknown>>(key: string, id: string): Promise<T | null> {
  const ws = workspaceFromJwt();
  if (!ws) {
    return (cacheArray(key).find((row) => recordId(row) === id) as T) || null;
  }
  const table = tableFor(key);
  if (!table) return null;
  const pk = pkColumn(table);
  let q = erpTable(table).select(detailSelect(table)).eq(pk, id);
  if (tableHas(table, "deleted_at")) q = q.is("deleted_at", null);
  const { data, error } = await q.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const attached = await attachChildren(table, [rowToKvDocument(data as Record<string, unknown>)]);
  const doc = attached[0] || rowToKvDocument(data as Record<string, unknown>);
  patchCommittedRecord(key, id, doc, "UPDATE");
  return doc as T;
}

export async function upsertRecord(key: string, rec: Record<string, unknown>): Promise<RecordWriteResult> {
  const ws = workspaceFromJwt();
  if (!ws) {
    const id = recordId(rec);
    patchCommittedRecord(key, id, rec, "UPDATE");
    return { ok: true, id };
  }
  try {
    const table = KV_TABLE[key];
    if (!table) throw new Error(`unmapped domain ${key}`);
    const id = recordId(rec);
    if (!id) throw new Error("record id required");
    const rpcNeedsExistingRow =
      table === "erp_sales_returns" || table === "erp_purchase_returns" || table === "erp_goods_receipts";
    if (!rpcNeedsExistingRow && (await writeViaRpc(key, table, rec))) {
      patchCommittedRecord(key, id, rec, "UPDATE");
      return { ok: true, id };
    }
    const sql = documentToSqlRow(table, rec, ws, {
      kind: PARTY_KIND[key],
      channel: INVOICE_FILTER[key]?.channel,
      docKind: INVOICE_FILTER[key]?.docKind,
    });
    if (table === "erp_payroll_lines") {
      await ensurePayrollRun(ws, String(sql.run_id || rec.periodKey || rec.runId || ""));
    }
    const conflict = `${"workspace_id"},${pkColumn(table)}`;
    const { error } = await erpTable(table).upsert(sql, { onConflict: conflict });
    if (error) throw new Error(error.message);
    await replaceChildren(table, id, rec, ws);
    if (rpcNeedsExistingRow && (await writeViaRpc(key, table, rec))) {
      await upsertAuthSecret(key, rec, ws);
      patchCommittedRecord(key, id, rec, "UPDATE");
      return { ok: true, id };
    }
    await upsertAuthSecret(key, rec, ws);
    patchCommittedRecord(key, id, rec, "UPDATE");
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function createRecord(key: string, rec: Record<string, unknown>): Promise<RecordWriteResult> {
  return upsertRecord(key, rec);
}

export async function updateRecord(
  key: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<RecordWriteResult> {
  const current = (await getRecord(key, id)) || {};
  return upsertRecord(key, { ...current, ...patch, id });
}

export async function deleteRecord(key: string, id: string): Promise<RecordWriteResult> {
  const ws = workspaceFromJwt();
  if (!ws) {
    patchCommittedRecord(key, id, null, "DELETE");
    return { ok: true, id };
  }
  try {
    const table = KV_TABLE[key];
    if (!table) throw new Error(`unmapped domain ${key}`);
    const pk = pkColumn(table);
    if (tableHas(table, "deleted_at")) {
      const { error } = await erpTable(table).update({ deleted_at: new Date().toISOString() }).eq(pk, id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await erpTable(table).delete().eq(pk, id);
      if (error) throw new Error(error.message);
    }
    patchCommittedRecord(key, id, null, "DELETE");
    return { ok: true, id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function persistSingleton(key: string, parsed: unknown, workspace: string) {
  const spec = SINGLETON_KEYS[key];
  if (!spec) return;
  const { error } = await erpTable(spec.table).upsert(
    { workspace_id: workspace, [spec.payloadColumn]: parsed },
    { onConflict: "workspace_id" },
  );
  if (error) throw new Error(error.message);
}

async function persistDocument(key: string, parsed: unknown, workspace: string) {
  const spec = DOCUMENT_SINGLETON_KEYS[key];
  if (!spec) return;
  const { error } = await erpTable(spec.table).upsert(
    { workspace_id: workspace, id: spec.id, [spec.payloadColumn]: parsed },
    { onConflict: "workspace_id,id" },
  );
  if (error) throw new Error(error.message);
}

async function persistPeriodBag(key: string, parsed: unknown, workspace: string) {
  const table = KV_TABLE[key];
  if (!table || !parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
  const bag = parsed as Record<string, Record<string, unknown>>;
  const nextIds = new Set(Object.keys(bag));
  const prev = Object.keys(cacheObject(key));
  for (const id of prev) {
    if (!nextIds.has(id)) {
      const result = await deleteRecord(key, id);
      if (!result.ok) throw new Error(result.error);
    }
  }
  for (const [period, run] of Object.entries(bag)) {
    const sql = documentToSqlRow(table, { ...run, id: period, periodKey: period }, workspace);
    const { error } = await erpTable(table).upsert(sql, { onConflict: "workspace_id,id" });
    if (error) throw new Error(error.message);
    if (table === "erp_payroll_runs") {
      await replaceChildren(table, period, run, workspace);
    }
  }
}

export async function persistCollection(key: string, parsed: unknown, previousIds?: string[]): Promise<void> {
  const ws = workspaceFromJwt();
  if (!ws) return;
  suppressQuerySync += 1;
  try {
    await persistCollectionInner(key, parsed, ws, previousIds);
  } finally {
    suppressQuerySync -= 1;
    syncQueryCache(key);
  }
}

async function persistCollectionInner(
  key: string,
  parsed: unknown,
  ws: string,
  previousIds?: string[],
): Promise<void> {
  if (SINGLETON_KEYS[key]) {
    await persistSingleton(key, parsed, ws);
    return;
  }
  if (DOCUMENT_SINGLETON_KEYS[key]) {
    await persistDocument(key, parsed, ws);
    return;
  }
  if (PERIOD_BAG_KEYS.has(key)) {
    await persistPeriodBag(key, parsed, ws);
    return;
  }
  if (CHILD_OWNED_KV_KEYS.has(key)) {
    return;
  }
  const table = KV_TABLE[key];
  if (!table) return;
  let rows = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  if (TREE_TABLES.has(table)) rows = flattenTree(rows);
  const nextIds = new Set(rows.map(recordId).filter(Boolean));
  const prevIds = (previousIds ?? []).filter(Boolean);
  for (const id of prevIds) {
    if (!nextIds.has(id)) {
      const result = await deleteRecord(key, id);
      if (!result.ok) throw new Error(result.error);
    }
  }
  for (const rec of rows) {
    const result = await upsertRecord(key, rec);
    if (!result.ok) throw new Error(result.error);
  }
}

export async function persistJson(key: string, value: string): Promise<void> {
  const previousIds = cacheArray(key).map(recordId).filter(Boolean);
  putCommitted(key, value, Date.now(), workspaceFromJwt() ? "pending" : "local");
  if (!workspaceFromJwt()) return;
  const epoch = writeEpoch;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return;
  }
  const run = persistCollection(key, parsed, previousIds).then(() => {
    if (epoch !== writeEpoch) return;
    putCommitted(key, value, Date.now(), "server");
    syncQueryCache(key);
  });
  pending.set(key, run);
  await run;
}

export async function hydrateDomain(key: string, opts: ListOpts = {}): Promise<string> {
  if (!workspaceFromJwt()) {
    return peekCommitted(key) || (PERIOD_BAG_KEYS.has(key) || SINGLETON_KEYS[key] ? "{}" : "[]");
  }
  if (SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key]) {
    const spec = SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key];
    const { data, error } = await erpTable(spec.table).select("*");
    if (error) throw new Error(error.message);
    const row = Array.isArray(data) ? (data[0] as Record<string, unknown> | undefined) : undefined;
    const payload = row
      ? row[spec.payloadColumn] && typeof row[spec.payloadColumn] === "object"
        ? row[spec.payloadColumn]
        : rowToKvDocument(row)
      : SINGLETON_KEYS[key] ? {} : {};
    const json = JSON.stringify(payload ?? {});
    putCommitted(key, json, Date.now(), "server");
    syncQueryCache(key);
    return json;
  }
  if (PERIOD_BAG_KEYS.has(key)) {
    const table = KV_TABLE[key];
    const { rows } = await queryAllRows(table, { select: "detail", pageSize: 200 });
    const bag: Record<string, Record<string, unknown>> = {};
    for (const row of rows) {
      const extra =
        row.extra && typeof row.extra === "object" && !Array.isArray(row.extra)
          ? { ...(row.extra as Record<string, unknown>) }
          : {};
      const period = String(row.period_key || row.id || "");
      if (!period) continue;
      bag[period] = { ...extra, ...rowToKvDocument(row), periodKey: period };
    }
    if (table === "erp_payroll_runs") {
      const lines = await queryRows("erp_payroll_lines", { select: "detail", pageSize: 2000 });
      const byRun = new Map<string, Record<string, unknown>[]>();
      for (const line of lines.rows) {
        const runId = String(line.run_id || "");
        const list = byRun.get(runId) || [];
        list.push(rowToKvDocument(line));
        byRun.set(runId, list);
      }
      for (const [period, run] of Object.entries(bag)) {
        run.rows = byRun.get(period) || [];
      }
    }
    const json = JSON.stringify(bag);
    putCommitted(key, json, Date.now(), "server");
    syncQueryCache(key);
    return json;
  }
  const { rows } = await listRecords(key, {
    ...opts,
    select: opts.select || (key === "erp_product_catalog_v1" ? "pos" : "detail"),
  });
  const json = JSON.stringify(rows);
  putCommitted(key, json, Date.now(), "server");
  syncQueryCache(key);
  return json;
}

export function loadBusiness(key: string): string | null {
  return peekCommitted(key);
}
