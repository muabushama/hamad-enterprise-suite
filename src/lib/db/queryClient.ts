import type { QueryClient } from "@tanstack/react-query";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

let bound: QueryClient | null = null;

export function erpQueryKey(domain: string, filters?: unknown) {
  return ["erp", workspaceFromJwt(), permissionScopeFromJwt(), domain, filters ?? null] as const;
}

export function bindErpQueryClient(client: QueryClient) {
  bound = client;
}

export function erpQueryClient(): QueryClient | null {
  return bound;
}
