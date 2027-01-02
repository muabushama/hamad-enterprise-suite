import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { hydrateDomain } from "@/lib/db/hydrate";
import { domainKeys, listDomain, readDomain } from "@/lib/db/repositories";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

export function erpQueryKey(domain: string, filters?: unknown) {
  return ["erp", workspaceFromJwt(), permissionScopeFromJwt(), domain, filters ?? null] as const;
}

export function useErpDomain<T = Record<string, unknown>>(key: string, filters?: unknown) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(key, filters),
    queryFn: () => listDomain<T>(key),
    enabled: Boolean(ws),
    staleTime: 15_000,
  });
}

export function useErpSingleton<T = Record<string, unknown>>(key: string) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(key),
    queryFn: () => readDomain<T>(key),
    enabled: Boolean(ws),
    staleTime: 15_000,
  });
}

export function useErpQueryBridge() {
  const client = useQueryClient();
  useEffect(() => {
    const onUpd = (event: Event) => {
      const keys = (event as CustomEvent<{ keys?: string[] }>).detail?.keys;
      if (keys?.length) {
        for (const key of keys) {
          void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
        }
        return;
      }
      void client.invalidateQueries({ queryKey: ["erp"] });
    };
    window.addEventListener("erp-cloud-data-updated", onUpd);
    window.addEventListener("erp-cloud-hydrate", onUpd);
    return () => {
      window.removeEventListener("erp-cloud-data-updated", onUpd);
      window.removeEventListener("erp-cloud-hydrate", onUpd);
    };
  }, [client]);
  return null;
}

export function prefetchErpDomains() {
  return Promise.all(domainKeys().map((key) => hydrateDomain(key).catch(() => undefined)));
}
