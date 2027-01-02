import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { bindErpQueryClient, erpQueryKey } from "@/lib/db/queryClient";
import {
  createRecord,
  deleteRecord,
  getRecord,
  hydrateDomain,
  listRecords,
  persistCollection,
  updateRecord,
  type ListOpts,
} from "@/lib/db/records";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";
import { erpRpc } from "@/lib/db/client";
import { readBusinessArray } from "@/lib/erpStore";

export { erpQueryKey };

export function useCachedErpRows<T>(key: string, fallback: T[] = [], opts?: ListOpts): T[] {
  const query = useErpRecords<T>(key, { select: "detail", ...opts });
  return query.data?.rows ?? readBusinessArray<T>(key, fallback);
}

export function useErpRecords<T = Record<string, unknown>>(key: string, opts?: ListOpts) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(key, opts ?? null),
    queryFn: async () => {
      const result = await listRecords<T>(key, opts);
      return result;
    },
    enabled: Boolean(ws),
    staleTime: 15_000,
  });
}

export function useErpRecord<T = Record<string, unknown>>(key: string, id: string | undefined) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(key, { id }),
    queryFn: () => getRecord<T>(key, String(id)),
    enabled: Boolean(ws && id),
    staleTime: 15_000,
  });
}

export function useErpDomain<T = Record<string, unknown>>(key: string, filters?: unknown) {
  const opts = (filters && typeof filters === "object" ? filters : undefined) as ListOpts | undefined;
  const query = useErpRecords<T>(key, opts);
  return {
    ...query,
    data: query.data?.rows,
  };
}

export function useErpSingleton<T = Record<string, unknown>>(key: string) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(key),
    queryFn: async () => {
      const json = await hydrateDomain(key);
      return JSON.parse(json) as T;
    },
    enabled: Boolean(ws),
    staleTime: 15_000,
  });
}

export function useCreateErpRecord(key: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (row: Record<string, unknown>) => {
      const result = await createRecord(key, row);
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
    },
  });
}

export function useUpdateErpRecord(key: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Record<string, unknown> }) => {
      const result = await updateRecord(key, id, patch);
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
    },
  });
}

export function useDeleteErpRecord(key: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const result = await deleteRecord(key, id);
      if (!result.ok) throw new Error(result.error);
      return result;
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
    },
  });
}

export function useSaveErpCollection(key: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (rows: unknown) => persistCollection(key, rows),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
    },
  });
}

export function useErpReport<T = Record<string, unknown>>(name: "dashboard" | "profit_loss" | "financial") {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey(`report:${name}`),
    queryFn: async () => {
      const { data, error } = await erpRpc<T>(`erp_report_${name}`, { p_workspace: ws });
      if (error) throw new Error(error.message);
      return data as T;
    },
    enabled: Boolean(ws),
    staleTime: 10_000,
  });
}

export function useEnsureDomains(keys: string[]) {
  const ws = workspaceFromJwt();
  return useQuery({
    queryKey: erpQueryKey("ensure", keys),
    queryFn: async () => {
      const results = await Promise.allSettled(keys.map((key) => hydrateDomain(key)));
      for (let i = 0; i < results.length; i += 1) {
        const result = results[i];
        if (result.status === "rejected") {
          console.warn("[erp] hydrate failed", keys[i], result.reason);
        }
      }
      return true;
    },
    enabled: Boolean(ws && keys.length),
    staleTime: 15_000,
  });
}

export function useEmployees(opts?: ListOpts) {
  return useErpRecords("erp_employees_v1", { select: "detail", ...opts });
}

export function useProducts(opts?: ListOpts) {
  return useErpRecords("erp_product_catalog_v1", { select: "list", ...opts });
}

export function useCatalog(opts?: ListOpts) {
  return useErpRecords("erp_product_catalog_v1", { select: "pos", ...opts });
}

export function useInventory(opts?: ListOpts) {
  return useErpRecords("erp_inventory_v1", { select: "detail", ...opts });
}

export function useCustomers(opts?: ListOpts) {
  return useErpRecords("erp_customers_v1", { select: "detail", ...opts });
}

export function useAccounts(opts?: ListOpts) {
  return useErpRecords("erp_accounts_v3", { select: "detail", ...opts });
}

export function useAttendance(opts?: ListOpts) {
  return useErpRecords("erp_attendance_v2", { select: "detail", ...opts });
}

export function useJournals(opts?: ListOpts) {
  return useErpRecords("erp_journal_entries_v3", { select: "detail", ...opts });
}

export function useSalesInvoices(opts?: ListOpts) {
  return useErpRecords("erp_sales_invoice_rows_v1", { select: "detail", ...opts });
}

export function usePurchaseInvoices(opts?: ListOpts) {
  return useErpRecords("erp_purchase_invoice_rows_v1", { select: "detail", ...opts });
}

export function useErpQueryBridge() {
  const client = useQueryClient();
  useEffect(() => {
    bindErpQueryClient(client);
    const onUpd = (event: Event) => {
      const keys = (event as CustomEvent<{ keys?: string[] }>).detail?.keys;
      if (keys?.length) {
        for (const key of keys) {
          void client.invalidateQueries({
            queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key],
            refetchType: "none",
          });
        }
        return;
      }
      void client.invalidateQueries({ queryKey: ["erp"], refetchType: "none" });
    };
    window.addEventListener("erp-cloud-data-updated", onUpd);
    return () => window.removeEventListener("erp-cloud-data-updated", onUpd);
  }, [client]);
  return null;
}

export function prefetchErpDomains() {
  return Promise.resolve();
}
