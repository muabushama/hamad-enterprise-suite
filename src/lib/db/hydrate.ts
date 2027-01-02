import { peekCommitted, putCommitted } from "@/lib/erpCommittedCache";
import { erpTable } from "@/lib/db/client";
import {
  DOCUMENT_SINGLETON_KEYS,
  INVOICE_FILTER,
  KV_TABLE,
  PARTY_KIND,
  PERIOD_BAG_KEYS,
  SINGLETON_KEYS,
  TREE_TABLES,
  nestTree,
  rowToKvDocument,
} from "@/lib/db/mappers";
import { workspaceFromJwt } from "@/lib/db/workspace";

async function fetchRows(table: string, filters?: Record<string, string>) {
  let q = erpTable(table).select("*");
  if (filters) {
    for (const [col, val] of Object.entries(filters)) q = q.eq(col, val);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  return rows.filter((row) => row.deleted_at == null);
}

export async function hydrateDomain(key: string): Promise<string> {
  if (!workspaceFromJwt()) {
    if (SINGLETON_KEYS[key] || PERIOD_BAG_KEYS.has(key) || DOCUMENT_SINGLETON_KEYS[key]) {
      return peekCommitted(key) || "{}";
    }
    return peekCommitted(key) || "[]";
  }
  const singleton = SINGLETON_KEYS[key];
  if (singleton) {
    const rows = await fetchRows(singleton.table);
    const row = rows[0];
    const payload = row
      ? row[singleton.payloadColumn] && typeof row[singleton.payloadColumn] === "object"
        ? row[singleton.payloadColumn]
        : rowToKvDocument(row)
      : {};
    const json = JSON.stringify(payload ?? {});
    putCommitted(key, json, Date.now(), "server");
    return json;
  }

  const document = DOCUMENT_SINGLETON_KEYS[key];
  if (document) {
    const rows = await fetchRows(document.table);
    const row = rows[0];
    const payload = row?.[document.payloadColumn] ?? {};
    const json = JSON.stringify(payload ?? {});
    putCommitted(key, json, Date.now(), "server");
    return json;
  }

  const table = KV_TABLE[key];
  if (!table) return peekCommitted(key) || (PERIOD_BAG_KEYS.has(key) ? "{}" : "[]");
  if (PERIOD_BAG_KEYS.has(key)) {
    const rows = await fetchRows(table);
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
      const lines = await fetchRows("erp_payroll_lines");
      const byRun = new Map<string, Record<string, unknown>[]>();
      for (const line of lines) {
        const runId = String(line.run_id || "");
        const list = byRun.get(runId) || [];
        list.push(rowToKvDocument(line));
        byRun.set(runId, list);
      }
      for (const [period, run] of Object.entries(bag)) {
        run.rows = byRun.get(period) || (Array.isArray(run.rows) ? run.rows : []);
      }
    }
    const json = JSON.stringify(bag);
    putCommitted(key, json, Date.now(), "server");
    return json;
  }
  const filters: Record<string, string> = {};
  if (PARTY_KIND[key]) filters.kind = PARTY_KIND[key];
  const inv = INVOICE_FILTER[key];
  if (inv?.channel) filters.channel = inv.channel;
  if (inv?.docKind) filters.doc_kind = inv.docKind;
  const rows = await fetchRows(table, Object.keys(filters).length ? filters : undefined);
  let docs = rows.map(rowToKvDocument);
  if (TREE_TABLES.has(table)) docs = nestTree(docs);
  if (table === "erp_journal_entries") {
    const lines = await fetchRows("erp_journal_lines");
    const byEntry = new Map<string, Record<string, unknown>[]>();
    for (const line of lines) {
      const id = String(line.entry_id || "");
      const list = byEntry.get(id) || [];
      list.push({
        accountCode: line.account_code,
        accountName: line.account_name,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        description: line.description,
      });
      byEntry.set(id, list);
    }
    docs = docs.map((d) => ({ ...d, lines: byEntry.get(String(d.id)) || (d.lines as unknown[]) || [] }));
  }
  if (table === "erp_invoices") {
    const lines = await fetchRows("erp_invoice_lines");
    const byInv = new Map<string, Record<string, unknown>[]>();
    for (const line of lines) {
      const id = String(line.invoice_id || "");
      const list = byInv.get(id) || [];
      list.push(rowToKvDocument(line));
      byInv.set(id, list);
    }
    docs = docs.map((d) => ({
      ...d,
      invoiceItems: byInv.get(String(d.id)) || d.invoiceItems || [],
    }));
  }
  if (table === "erp_goods_receipts") {
    const lines = await fetchRows("erp_goods_receipt_lines");
    const byRec = new Map<string, Record<string, unknown>[]>();
    for (const line of lines) {
      const id = String(line.receipt_id || "");
      const list = byRec.get(id) || [];
      list.push(rowToKvDocument(line));
      byRec.set(id, list);
    }
    docs = docs.map((d) => ({ ...d, items: byRec.get(String(d.id)) || d.items || [] }));
  }
  const json = JSON.stringify(docs);
  putCommitted(key, json, Date.now(), "server");
  return json;
}

export async function hydrateAllSql(): Promise<void> {
  if (!workspaceFromJwt()) return;
  const keys = [
    ...Object.keys(KV_TABLE),
    ...Object.keys(SINGLETON_KEYS),
    ...Object.keys(DOCUMENT_SINGLETON_KEYS),
  ];
  await Promise.all(keys.map((key) => hydrateDomain(key).catch((err) => {
    console.warn("[db] hydrate failed", key, err);
  })));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("erp-cloud-hydrate"));
    window.dispatchEvent(new Event("erp-cloud-data-updated"));
  }
}

export function loadBusiness(key: string): string | null {
  return peekCommitted(key);
}
