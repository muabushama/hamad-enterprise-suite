import { getErpAccessToken } from "@/integrations/supabase/client";

function jwtClaims(token = getErpAccessToken()): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    return JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/"))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function workspaceFromJwt(token = getErpAccessToken()): string | null {
  const json = jwtClaims(token);
  if (!json) return null;
  return String(json.workspace_id || json.workspace || "").trim() || null;
}

export function permissionScopeFromJwt(token = getErpAccessToken()): string {
  const json = jwtClaims(token);
  if (!json) return "anon";
  const role = String(json.app_role || "");
  const staff = String(json.staff_id || json.employee_id || "");
  return `${role}:${staff}`;
}
