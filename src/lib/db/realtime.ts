import { supabase } from "@/integrations/supabase/client";
import { DOCUMENT_SINGLETON_KEYS, KV_TABLE, SINGLETON_KEYS, rowToKvDocument } from "@/lib/db/mappers";
import { erpQueryClient, erpQueryKey } from "@/lib/db/queryClient";
import { patchCommittedRecord } from "@/lib/db/records";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

const TABLE_KEYS = new Map<string, string[]>();
for (const [key, table] of Object.entries(KV_TABLE)) {
  const list = TABLE_KEYS.get(table) || [];
  list.push(key);
  TABLE_KEYS.set(table, list);
}
for (const [key, spec] of Object.entries(SINGLETON_KEYS)) {
  const list = TABLE_KEYS.get(spec.table) || [];
  list.push(key);
  TABLE_KEYS.set(spec.table, list);
}
for (const [key, spec] of Object.entries(DOCUMENT_SINGLETON_KEYS)) {
  const list = TABLE_KEYS.get(spec.table) || [];
  list.push(key);
  TABLE_KEYS.set(spec.table, list);
}

let started = false;
let channel: ReturnType<typeof supabase.channel> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function emit(keys: string[], id?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("erp-cloud-data-updated", { detail: { keys, id } }));
}

function applyRealtime(table: string, eventType: "INSERT" | "UPDATE" | "DELETE", row: Record<string, unknown> | undefined) {
  const keys = [...(TABLE_KEYS.get(table) || [])];
  if (table === "erp_stock_balances") {
    keys.push("erp_inventory_v1", "erp_product_catalog_v1", "erp_stock_movements_v1");
  }
  const id = String(row?.id || row?.code || "");
  if (!id) {
    emit(keys);
    return;
  }
  const doc = row ? rowToKvDocument(row) : null;
  for (const key of keys) {
    patchCommittedRecord(key, id, eventType === "DELETE" ? null : doc, eventType);
    const client = erpQueryClient();
    if (!client) continue;
    client.setQueriesData({ queryKey: erpQueryKey(key) }, (old) => {
      if (!old) return old;
      if (Array.isArray(old)) {
        if (eventType === "DELETE") return old.filter((item) => String((item as { id?: string }).id) !== id);
        const hit = old.some((item) => String((item as { id?: string }).id) === id);
        return hit
          ? old.map((item) => (String((item as { id?: string }).id) === id ? { ...item, ...doc, id } : item))
          : [...old, { ...doc, id }];
      }
      return old;
    });
  }
  emit(keys, id);
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    started = false;
    startErpRealtime();
  }, 1500);
}

const REALTIME_TABLES = new Set([
  "erp_products",
  "erp_product_barcodes",
  "erp_product_sale_units",
  "erp_product_prices",
  "erp_invoices",
  "erp_invoice_lines",
  "erp_stock_lots",
  "erp_stock_movements",
  "erp_stock_balances",
  "erp_stock_holds",
  "erp_checkout_commits",
  "erp_parties",
  "erp_purchase_invoices",
  "erp_purchase_invoice_lines",
  "erp_journal_entries",
  "erp_attendance",
  "erp_attendance_presence",
  "erp_notifications",
  "erp_payroll_runs",
  "erp_payroll_lines",
  "erp_employees",
]);

export function startErpRealtime() {
  if (started || typeof window === "undefined") return;
  started = true;
  channel = supabase.channel("erp-sql-records");
  for (const table of REALTIME_TABLES) {
    channel.on(
      "postgres_changes",
      { event: "*", schema: "public", table },
      (payload) => {
        const eventType = payload.eventType as "INSERT" | "UPDATE" | "DELETE";
        const row = (eventType === "DELETE" ? payload.old : payload.new) as Record<string, unknown> | undefined;
        applyRealtime(table, eventType, row);
      },
    );
  }
  void channel.subscribe((status) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
      started = false;
      scheduleReconnect();
    }
  });
}

export function stopErpRealtime() {
  started = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (channel) {
    void supabase.removeChannel(channel);
    channel = null;
  }
}

void workspaceFromJwt;
void permissionScopeFromJwt;
