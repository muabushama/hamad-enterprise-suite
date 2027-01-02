import { hydrateDomain } from "@/lib/db/hydrate";
import { DOCUMENT_SINGLETON_KEYS, KV_TABLE, SINGLETON_KEYS } from "@/lib/db/mappers";
import { saveBusiness } from "@/lib/db/write";
import { workspaceFromJwt } from "@/lib/db/workspace";

export type ErpRepository<T> = {
  key: string;
  list: () => Promise<T[]>;
  read: () => Promise<T | T[]>;
  save: (value: T | T[]) => void;
};

export function domainKeys(): string[] {
  return [...Object.keys(KV_TABLE), ...Object.keys(SINGLETON_KEYS), ...Object.keys(DOCUMENT_SINGLETON_KEYS)];
}

export async function listDomain<T = Record<string, unknown>>(key: string): Promise<T[]> {
  const json = await hydrateDomain(key);
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export async function readDomain<T = unknown>(key: string): Promise<T> {
  const json = await hydrateDomain(key);
  try {
    return JSON.parse(json) as T;
  } catch {
    return (Array.isArray(JSON.parse("[]")) ? [] : {}) as T;
  }
}

export function saveDomain(key: string, value: unknown) {
  saveBusiness(key, JSON.stringify(value));
}

export function createRepository<T>(key: string): ErpRepository<T> {
  return {
    key,
    list: () => listDomain<T>(key),
    read: () => readDomain<T>(key),
    save: (value) => saveDomain(key, value),
  };
}

export function currentWorkspace(): string | null {
  return workspaceFromJwt();
}
