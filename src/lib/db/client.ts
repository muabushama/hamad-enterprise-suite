import { supabase } from "@/integrations/supabase/client";

type AnyQuery = {
  select: (cols?: string) => AnyQuery & PromiseLike<{ data: unknown; error: { message: string } | null }>;
  eq: (col: string, val: unknown) => AnyQuery;
  is: (col: string, val: unknown) => AnyQuery;
  in: (col: string, val: unknown[]) => AnyQuery;
  upsert: (rows: unknown, opts?: unknown) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export function erpTable(name: string): AnyQuery {
  return (supabase as unknown as { from: (table: string) => AnyQuery }).from(name);
}

export function erpRpc(name: string, args: Record<string, unknown>) {
  return (supabase as unknown as {
    rpc: (
      fn: string,
      params: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  }).rpc(name, args);
}
