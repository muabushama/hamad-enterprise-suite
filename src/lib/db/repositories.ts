import { DOCUMENT_SINGLETON_KEYS, KV_TABLE, SINGLETON_KEYS } from "@/lib/db/mappers";
import {
  createRecord,
  deleteRecord,
  getRecord,
  hydrateDomain,
  listRecords,
  persistCollection,
  type ListOpts,
  type RecordWriteResult,
} from "@/lib/db/records";
import { workspaceFromJwt } from "@/lib/db/workspace";

export type ErpRepository<T> = {
  key: string;
  list: (opts?: ListOpts) => Promise<{ rows: T[]; count: number }>;
  get: (id: string) => Promise<T | null>;
  create: (row: T) => Promise<RecordWriteResult>;
  update: (id: string, patch: Partial<T>) => Promise<RecordWriteResult>;
  remove: (id: string) => Promise<RecordWriteResult>;
  read: () => Promise<T | T[]>;
  save: (value: T | T[]) => Promise<void>;
};

export function domainKeys(): string[] {
  return [...Object.keys(KV_TABLE), ...Object.keys(SINGLETON_KEYS), ...Object.keys(DOCUMENT_SINGLETON_KEYS)];
}

export async function listDomain<T = Record<string, unknown>>(key: string, opts?: ListOpts): Promise<T[]> {
  const { rows } = await listRecords<T>(key, opts);
  return rows;
}

export async function readDomain<T = unknown>(key: string): Promise<T> {
  const json = await hydrateDomain(key);
  try {
    return JSON.parse(json) as T;
  } catch {
    return (SINGLETON_KEYS[key] || DOCUMENT_SINGLETON_KEYS[key] || key.endsWith("_v1") ? {} : []) as T;
  }
}

export async function saveDomain(key: string, value: unknown) {
  await persistCollection(key, value);
}

export function createRepository<T extends { id?: string; code?: string }>(key: string): ErpRepository<T> {
  return {
    key,
    list: (opts) => listRecords<T>(key, opts),
    get: (id) => getRecord<T>(key, id),
    create: (row) => createRecord(key, row as Record<string, unknown>),
    update: (id, patch) =>
      import("@/lib/db/records").then((m) => m.updateRecord(key, id, patch as Record<string, unknown>)),
    remove: (id) => deleteRecord(key, id),
    read: () => readDomain<T | T[]>(key),
    save: (value) => saveDomain(key, value),
  };
}

export function currentWorkspace(): string | null {
  return workspaceFromJwt();
}
