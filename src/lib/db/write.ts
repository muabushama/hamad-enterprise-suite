import { erpRpc } from "@/lib/db/client";
import {
  cancelPendingBusinessWrites,
  persistJson,
  pendingBusinessWrite,
} from "@/lib/db/records";
import { workspaceFromJwt } from "@/lib/db/workspace";

export { cancelPendingBusinessWrites, pendingBusinessWrite };

export async function saveBusiness(key: string, value: string) {
  await persistJson(key, value);
}

export async function flushBusiness(key: string, value: string) {
  await persistJson(key, value);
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

export async function reverseJournal(entryId: string) {
  const ws = workspaceFromJwt();
  if (!ws) throw new Error("workspace claim required");
  return callRpc("erp_reverse_journal", { p_workspace: ws, p_entry_id: entryId });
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
