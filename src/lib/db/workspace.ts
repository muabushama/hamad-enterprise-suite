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

function jwtMeta(json: Record<string, unknown> | null): Record<string, unknown> {
  const meta = json?.app_metadata;
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {};
}

export function jwtClaim(json: Record<string, unknown> | null, key: string): string {
  if (!json) return "";
  const meta = jwtMeta(json);
  return String(json[key] || meta[key] || "").trim();
}

export function workspaceFromJwt(token = getErpAccessToken()): string | null {
  const json = jwtClaims(token);
  return jwtClaim(json, "workspace_id") || jwtClaim(json, "workspace") || null;
}

export function permissionScopeFromJwt(token = getErpAccessToken()): string {
  const json = jwtClaims(token);
  if (!json) return "anon";
  const role = jwtClaim(json, "app_role");
  const staff = jwtClaim(json, "staff_id") || jwtClaim(json, "employee_id");
  return `${role}:${staff}`;
}
