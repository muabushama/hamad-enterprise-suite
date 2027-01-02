export type ErpDataStatus = "loading" | "refreshing" | "success" | "empty" | "error";

export type CloudHydrateSnapshot = {
  started: boolean;
  ready: boolean;
  ok: boolean;
  refreshing: boolean;
  error: string | null;
};

export function deriveErpDataStatus(input: {
  started: boolean;
  ready: boolean;
  ok: boolean;
  refreshing: boolean;
  error: string | null;
  hasRows: boolean;
}): ErpDataStatus {
  if (input.hasRows) return input.refreshing ? "refreshing" : "success";
  if (input.ready && input.ok) return input.refreshing ? "refreshing" : "empty";
  if (input.started && (!input.ready || input.refreshing)) return "loading";
  if (input.started && input.ready && (!input.ok || input.error)) return "error";
  return "empty";
}
