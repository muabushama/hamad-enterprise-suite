import { putCommitted } from "@/lib/erpCommittedCache";
import { erpRpc, erpTable } from "@/lib/db/client";
import {
  DOCUMENT_SINGLETON_KEYS,
  INVOICE_FILTER,
  KV_TABLE,
  PARTY_KIND,
  PERIOD_BAG_KEYS,
  SECRET_STRIP_KEYS,
  SINGLETON_KEYS,
  stripCredentialFields,
} from "@/lib/db/mappers";
import { workspaceFromJwt } from "@/lib/db/workspace";

const pending = new Map<string, ReturnType<typeof setTimeout>>();
let writeEpoch = 0;

export function cancelPendingBusinessWrites() {
  writeEpoch += 1;
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
}

export function saveBusiness(key: string, value: string) {
  const epoch = writeEpoch;
  putCommitted(key, value);
  const ws = workspaceFromJwt();
  if (!ws) return;
  const prev = pending.get(key);
  if (prev) clearTimeout(prev);
  pending.set(
    key,
    setTimeout(() => {
      pending.delete(key);
      if (epoch !== writeEpoch) return;
      void flushBusiness(key, value).catch((err) => console.warn("[db] write failed", key, err));
    }, 200),
  );
}

export async function flushBusiness(key: string, value: string) {
  const ws = workspaceFromJwt();
  if (!ws) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return;
  }

  const singleton = SINGLETON_KEYS[key];
  if (singleton) {
    const { error } = await erpTable(singleton.table).upsert(
      { workspace_id: ws, [singleton.payloadColumn]: parsed },
      { onConflict: "workspace_id" },
    );
    if (error) throw new Error(error.message);
    return;
  }

  const document = DOCUMENT_SINGLETON_KEYS[key];
  if (document) {
    const { error } = await erpTable(document.table).upsert(
      { workspace_id: ws, id: document.id, [document.payloadColumn]: parsed },
      { onConflict: "workspace_id,id" },
    );
    if (error) throw new Error(error.message);
    return;
  }

  const table = KV_TABLE[key];
  if (!table) return;
  if (PERIOD_BAG_KEYS.has(key) && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const bag = parsed as Record<string, Record<string, unknown>>;
    const payload = Object.entries(bag).map(([period, run]) => ({
      workspace_id: ws,
      id: period,
      period_key: period,
      extra: run || {},
      status: typeof run?.status === "string" ? run.status : null,
    }));
    if (payload.length) {
      const { error } = await erpTable(table).upsert(payload, { onConflict: "workspace_id,id" });
      if (error) throw new Error(error.message);
    }
    if (table === "erp_payroll_runs") {
      const lines = Object.entries(bag).flatMap(([period, run]) => {
        const rows = Array.isArray(run?.rows) ? run.rows : [];
        return rows.map((row) => {
          const rec = row as Record<string, unknown>;
          return {
            workspace_id: ws,
            id: String(rec.id || rec.code || ""),
            run_id: period,
            extra: rec,
            employee_id: null,
            employee_name: rec.name ?? null,
            job_title: rec.jobTitle ?? null,
          };
        }).filter((row) => row.id);
      });
      if (lines.length) {
        const { error } = await erpTable("erp_payroll_lines").upsert(lines, { onConflict: "workspace_id,id" });
        if (error) throw new Error(error.message);
      }
    }
    return;
  }
  const rows = Array.isArray(parsed) ? parsed : [];
  const payload = rows.map((row) => {
    const rec = row as Record<string, unknown>;
    const id = String(rec.id || rec.code || "");
    const extra = SECRET_STRIP_KEYS.has(key) ? stripCredentialFields(rec) : rec;
    const out: Record<string, unknown> = {
      workspace_id: ws,
    };
    if (table !== "chart_of_accounts") out.extra = extra;
    if (table === "chart_of_accounts" || table === "erp_currency_rates") out.code = id;
    else out.id = id;
    if (PARTY_KIND[key]) out.kind = PARTY_KIND[key];
    const inv = INVOICE_FILTER[key];
    if (inv?.channel) out.channel = inv.channel;
    if (inv?.docKind) out.doc_kind = inv.docKind;
    if (typeof rec.name === "string") out.name = rec.name;
    if (typeof rec.nameAr === "string") out.name_ar = rec.nameAr;
    if (typeof rec.status === "string") out.status = rec.status;
    if (typeof rec.sku === "string") out.sku = rec.sku;
    return out;
  }).filter((r) => r.id || r.code);
  if (!payload.length) return;

  if (key === "erp_employees_v1" || key === "erp_hr_staff_accounts_v1") {
    for (const rec of rows as Record<string, unknown>[]) {
      const hash = String(rec.loginPasswordHash || "");
      if (!hash) continue;
      await erpRpc("erp_upsert_auth_secret", {
        p_workspace: ws,
        p_subject_type: key === "erp_hr_staff_accounts_v1" ? "staff" : "employee",
        p_subject_id: String(rec.id || ""),
        p_login_email: rec.loginEmail || null,
        p_password_hash: hash,
      });
    }
  }

  if (table === "erp_invoices") {
    const drafts = payload.filter((row) => {
      const extra = row.extra as Record<string, unknown>;
      return extra.confirmed !== true;
    });
    if (drafts.length) {
      const { error } = await erpTable(table).upsert(drafts, { onConflict: "workspace_id,id" });
      if (error) throw new Error(error.message);
    }
    for (const rec of rows as Record<string, unknown>[]) {
      if (rec.confirmed !== true) continue;
      await confirmSalesInvoice(String(rec.id), rec);
    }
    return;
  }

  if (table === "erp_purchase_invoices") {
    const drafts = payload.filter((row) => (row.extra as Record<string, unknown>).confirmed !== true);
    if (drafts.length) {
      const { error } = await erpTable(table).upsert(drafts, { onConflict: "workspace_id,id" });
      if (error) throw new Error(error.message);
    }
    for (const rec of rows as Record<string, unknown>[]) {
      if (rec.confirmed !== true && rec.status !== "posted") continue;
      await postPurchaseInvoice(String(rec.id), rec);
    }
    return;
  }

  if (table === "erp_journal_entries") {
    const drafts = payload.filter((row) => {
      const extra = row.extra as Record<string, unknown>;
      return extra.status !== "posted";
    });
    if (drafts.length) {
      const { error } = await erpTable(table).upsert(drafts, { onConflict: "workspace_id,id" });
      if (error) throw new Error(error.message);
    }
    for (const rec of rows as Record<string, unknown>[]) {
      if (rec.status !== "posted") continue;
      await postJournal(rec);
    }
    return;
  }

  if (table === "erp_treasury_transactions") {
    for (const rec of rows as Record<string, unknown>[]) {
      if (rec.finalized === true || rec.status === "posted") {
        await postTreasury(rec);
      }
    }
    const drafts = payload.filter((row) => {
      const extra = row.extra as Record<string, unknown>;
      return extra.finalized !== true && extra.status !== "posted";
    });
    if (drafts.length) {
      const { error } = await erpTable(table).upsert(drafts, { onConflict: "workspace_id,id" });
      if (error) throw new Error(error.message);
    }
    return;
  }

  const conflict = table === "chart_of_accounts" || table === "erp_currency_rates"
    ? "workspace_id,code"
    : "workspace_id,id";
  const { error } = await erpTable(table).upsert(payload, { onConflict: conflict });
  if (error) throw new Error(error.message);
}

async function callRpc(name: string, args: Record<string, unknown>) {
  const { error, data } = await erpRpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

export async function confirmSalesInvoice(id: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_confirm_sales_invoice", {
    p_workspace: ws,
    p_invoice_id: id,
    p_payload: payload ?? {},
  });
}

export async function postPurchaseInvoice(id: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_post_purchase_invoice", {
    p_workspace: ws,
    p_invoice_id: id,
    p_payload: payload ?? {},
  });
}

export async function receiveGoods(id: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_receive_goods", {
    p_workspace: ws,
    p_receipt_id: id,
    p_payload: payload ?? {},
  });
}

export async function postSalesReturn(id: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_post_sales_return", {
    p_workspace: ws,
    p_return_id: id,
    p_payload: payload ?? {},
  });
}

export async function postPurchaseReturn(id: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_post_purchase_return", {
    p_workspace: ws,
    p_return_id: id,
    p_payload: payload ?? {},
  });
}

export async function postTreasury(payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_post_treasury", { p_workspace: ws, p_payload: payload ?? {} });
}

export async function adjustStock(payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_adjust_stock", { p_workspace: ws, p_payload: payload ?? {} });
}

export async function transferStock(payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_transfer_stock", { p_workspace: ws, p_payload: payload ?? {} });
}

export async function postJournal(payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_post_journal", { p_workspace: ws, p_payload: payload ?? {} });
}

export async function punchAttendance(payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_punch_attendance", { p_workspace: ws, p_payload: payload ?? {} });
}

export async function posCheckout(idempotencyKey: string, payload: unknown) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_pos_checkout", {
    p_workspace_id: ws,
    p_idempotency_key: idempotencyKey,
    p_payload: payload ?? {},
  });
}
