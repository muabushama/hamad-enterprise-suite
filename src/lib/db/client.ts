import { supabase } from "@/integrations/supabase/client";

export type ErpError = { message: string; code?: string } | null;

export type ErpResult<T = unknown> = {
  data: T | null;
  error: ErpError;
  count?: number | null;
};

type Filterable = {
  select: (cols?: string, opts?: { count?: "exact"; head?: boolean }) => Filterable & PromiseLike<ErpResult>;
  eq: (col: string, val: unknown) => Filterable;
  neq: (col: string, val: unknown) => Filterable;
  is: (col: string, val: unknown) => Filterable;
  in: (col: string, val: unknown[]) => Filterable;
  ilike: (col: string, val: string) => Filterable;
  gte: (col: string, val: unknown) => Filterable;
  lte: (col: string, val: unknown) => Filterable;
  order: (col: string, opts?: { ascending?: boolean }) => Filterable;
  range: (from: number, to: number) => Filterable;
  limit: (n: number) => Filterable;
  maybeSingle: () => PromiseLike<ErpResult>;
  insert: (rows: unknown) => PromiseLike<ErpResult>;
  update: (row: unknown) => Filterable & PromiseLike<ErpResult>;
  upsert: (rows: unknown, opts?: { onConflict?: string }) => PromiseLike<ErpResult>;
  delete: () => Filterable & PromiseLike<ErpResult>;
};

export function erpTable(name: string): Filterable {
  return (supabase as unknown as { from: (table: string) => Filterable }).from(name);
}

export function erpRpc<T = unknown>(name: string, args: Record<string, unknown>): PromiseLike<ErpResult<T>> {
  return (supabase as unknown as {
    rpc: (fn: string, params: Record<string, unknown>) => PromiseLike<ErpResult<T>>;
  }).rpc(name, args);
}

export async function throwIfError<T>(result: ErpResult<T> | Awaited<PromiseLike<ErpResult<T>>>, context: string): Promise<T> {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
  return result.data as T;
}
