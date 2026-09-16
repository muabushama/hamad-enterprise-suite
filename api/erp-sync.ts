import type { VercelRequest, VercelResponse } from "@vercel/node";
import { list, put } from "@vercel/blob";
import { applyCors, rateLimit, requireApiToken } from "./_auth";

type SyncRow = { storage_key: string; value: string; updated_at_ms: number };
type SyncState = { keys: Record<string, { value: string; updated_at_ms: number }> };

function supabaseUrl() {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
}

function supabaseKey() {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ""
  );
}

function supabaseHeaders(extra?: Record<string, string>) {
  const key = supabaseKey();
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

function isEmptyValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  if (!text || text === "[]" || text === "{}" || text === "null") return true;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.length === 0;
    if (parsed && typeof parsed === "object") return Object.keys(parsed).length === 0;
  } catch {
    /* keep as non-empty string */
  }
  return false;
}

function itemKey(item: unknown, index: number): string {
  if (item && typeof item === "object") {
    const row = item as Record<string, unknown>;
    const id = row.id ?? row.sku ?? row.code ?? row.key ?? row.invoiceId ?? row.productId;
    if (id != null && String(id)) return String(id);
  }
  return `anon:${index}:${JSON.stringify(item)}`;
}

function mergeValues(current: string | undefined, incoming: string): string {
  if (isEmptyValue(incoming)) return current ?? incoming;
  if (isEmptyValue(current)) return incoming;
  try {
    const a = JSON.parse(current as string);
    const b = JSON.parse(incoming);
    if (Array.isArray(a) && Array.isArray(b)) {
      const map = new Map<string, unknown>();
      a.forEach((item, i) => map.set(itemKey(item, i), item));
      b.forEach((item, i) => {
        const key = itemKey(item, i);
        const prev = map.get(key);
        if (prev && typeof prev === "object" && item && typeof item === "object") {
          map.set(key, { ...(prev as object), ...(item as object) });
        } else {
          map.set(key, item);
        }
      });
      return JSON.stringify([...map.values()]);
    }
  } catch {
    /* not mergeable JSON */
  }
  return incoming;
}

async function supabaseTableReady() {
  if (!supabaseUrl() || !supabaseKey()) return false;
  try {
    const response = await fetch(`${supabaseUrl()}/rest/v1/erp_sync_kv?select=storage_key&limit=1`, {
      headers: supabaseHeaders(),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function loadSupabaseRows(workspace: string): Promise<SyncRow[]> {
  const response = await fetch(
    `${supabaseUrl()}/rest/v1/erp_sync_kv?workspace_id=eq.${encodeURIComponent(workspace)}&select=storage_key,value,updated_at_ms`,
    { headers: supabaseHeaders() }
  );
  if (!response.ok) throw new Error(`supabase pull failed (${response.status})`);
  return (await response.json()) as SyncRow[];
}

async function saveSupabaseBatch(workspace: string, rows: SyncRow[]): Promise<SyncRow[]> {
  if (!rows.length) return [];
  const serverNow = Date.now();
  const canonicalRows = rows.map((row, index) => ({
    storage_key: row.storage_key,
    value: row.value,
    updated_at_ms: serverNow + index,
  }));
  const response = await fetch(`${supabaseUrl()}/rest/v1/erp_sync_kv`, {
    method: "POST",
    headers: supabaseHeaders({ Prefer: "resolution=merge-duplicates,return=representation" }),
    body: JSON.stringify(
      canonicalRows.map((row) => ({
        workspace_id: workspace,
        storage_key: row.storage_key,
        value: row.value,
        updated_at_ms: row.updated_at_ms,
        updated_at: new Date(row.updated_at_ms).toISOString(),
      }))
    ),
  });
  if (!response.ok) throw new Error(`supabase batch push failed (${response.status})`);
  const saved = (await response.json()) as Array<SyncRow & { workspace_id?: string }>;
  return saved.map(({ storage_key, value, updated_at_ms }) => ({ storage_key, value, updated_at_ms }));
}

function statePath(workspace: string) {
  return `erp-sync/${workspace}/state.json`;
}

function versionPath(workspace: string) {
  return `erp-sync/${workspace}/version.json`;
}

function historyPath(workspace: string) {
  return `erp-sync/${workspace}/history/${new Date().toISOString().slice(0, 13)}.json`;
}

async function loadBlobVersion(workspace: string): Promise<number> {
  try {
    const { blobs } = await list({ prefix: `erp-sync/${workspace}/version.json`, limit: 5 });
    const versionBlob = blobs.find((blob) => blob.pathname === versionPath(workspace));
    if (!versionBlob) return 0;
    const response = await fetch(`${versionBlob.url}${versionBlob.url.includes("?") ? "&" : "?"}t=${Date.now()}`);
    if (!response.ok) return 0;
    const parsed = (await response.json()) as { updated_at_ms?: number };
    return Number(parsed?.updated_at_ms) || 0;
  } catch {
    return 0;
  }
}

async function saveBlobVersion(workspace: string, updatedAtMs: number) {
  await put(versionPath(workspace), JSON.stringify({ updated_at_ms: updatedAtMs }), {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
    allowOverwrite: true,
    cacheControlMaxAge: 0,
  });
}

async function loadBlobState(workspace: string): Promise<SyncState> {
  const pathname = statePath(workspace);
  const { blobs } = await list({ prefix: `erp-sync/${workspace}/`, limit: 100 });
  const stateBlob = blobs.find((blob) => blob.pathname === pathname);
  if (!stateBlob) return { keys: {} };
  const response = await fetch(`${stateBlob.url}${stateBlob.url.includes("?") ? "&" : "?"}t=${Date.now()}`);
  if (!response.ok) return { keys: {} };
  const parsed = (await response.json()) as SyncState;
  return parsed?.keys ? parsed : { keys: {} };
}

async function saveBlobState(workspace: string, state: SyncState) {
  const body = JSON.stringify(state);
  const updatedAtMs = Math.max(0, ...Object.values(state.keys).map((row) => Number(row.updated_at_ms) || 0));
  await put(statePath(workspace), body, {
    access: "public",
    addRandomSuffix: false,
    contentType: "application/json",
    allowOverwrite: true,
    cacheControlMaxAge: 0,
  });
  await saveBlobVersion(workspace, updatedAtMs);
  try {
    await put(historyPath(workspace), body, {
      access: "public",
      addRandomSuffix: false,
      contentType: "application/json",
      allowOverwrite: true,
    });
  } catch {
    /* history is best-effort */
  }
}

function rowsFromState(state: SyncState): SyncRow[] {
  return Object.entries(state.keys).map(([storage_key, row]) => ({
    storage_key,
    value: row.value,
    updated_at_ms: row.updated_at_ms,
  }));
}

function mergeRowsIntoState(state: SyncState, rows: SyncRow[]): SyncState {
  const next: SyncState = { keys: { ...state.keys } };
  const serverNow = Date.now();
  rows.forEach((row, index) => {
    if (!row.storage_key) return;
    next.keys[row.storage_key] = {
      value: row.value,
      updated_at_ms: serverNow + index,
    };
  });
  return next;
}

async function resolveSyncBackend(): Promise<"supabase" | "blob" | "none"> {
  if ((await supabaseTableReady()) && supabaseUrl() && supabaseKey()) return "supabase";
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) return "blob";
  return "none";
}

function cors(req: VercelRequest, res: VercelResponse) {
  applyCors(req, res, "GET,PUT,POST,DELETE,OPTIONS");
}

function parseRows(body: Record<string, unknown>): SyncRow[] {
  if (Array.isArray(body?.keys)) {
    return body.keys
      .map((row) => {
        const item = row as Record<string, unknown>;
        return {
          storage_key: String(item.storage_key || ""),
          value: String(item.value ?? ""),
          updated_at_ms: Number(item.updated_at_ms) || Date.now(),
        };
      })
      .filter((row) => row.storage_key.startsWith("erp_")).slice(0, 250);
  }

  const key = String(body?.key || "");
  if (!key.startsWith("erp_")) return [];
  return [
    {
      storage_key: key,
      value: String(body?.value ?? ""),
      updated_at_ms: Number(body?.updated_at_ms) || Date.now(),
    },
  ];
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  // كل بيانات المؤسسة تمر من هنا — كانت مقروءة وقابلة للكتابة بلا أي تحقق
  if (!rateLimit(req, res, 240)) return;
  if (!requireApiToken(req, res)) return;

  const workspace = String(req.query.workspace || "eltemna-group").replace(/[^a-z0-9-_]/gi, "").slice(0, 80) || "eltemna-group";

  try {
    const backend = await resolveSyncBackend();

    if (req.method === "GET") {
      if (backend === "none") {
        return res.status(200).json({
          ok: false,
          backend: "none",
          keys: [],
          hint: "Cloud storage is not configured.",
        });
      }
      if (String(req.query.meta || "") === "1") {
        const updatedAtMs =
          backend === "supabase"
            ? Math.max(0, ...(await loadSupabaseRows(workspace)).map((row) => Number(row.updated_at_ms) || 0))
            : await loadBlobVersion(workspace);
        return res.status(200).json({ ok: true, backend, updated_at_ms: updatedAtMs, server_time: Date.now() });
      }
      const since = Number(req.query.since) || 0;
      let keys =
        backend === "supabase" ? await loadSupabaseRows(workspace) : rowsFromState(await loadBlobState(workspace));
      if (since > 0) keys = keys.filter((row) => Number(row.updated_at_ms) > since);
      return res.status(200).json({ ok: true, backend, keys, server_time: Date.now() });
    }

    if (req.method === "PUT" || req.method === "POST") {
      if (backend === "none") return res.status(503).json({ ok: false, error: "cloud sync unavailable" });
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const rows = parseRows(body);
      if (!rows.length) return res.status(400).json({ error: "key or keys[] is required" });

      if (backend === "supabase") {
        const savedRows = await saveSupabaseBatch(workspace, rows);
        return res.status(200).json({ ok: true, backend, saved: savedRows.length, keys: savedRows });
      }

      const current = await loadBlobState(workspace);
      const merged = mergeRowsIntoState(current, rows);
      await saveBlobState(workspace, merged);
      const savedRows = rowsFromState(merged).filter((row) => rows.some((r) => r.storage_key === row.storage_key));
      return res.status(200).json({ ok: true, backend, saved: savedRows.length, keys: savedRows });
    }

    if (req.method === "DELETE") {
      return res.status(200).json({
        ok: true,
        ignored: true,
        backend: await resolveSyncBackend(),
        message: "Cloud data is protected and cannot be deleted.",
      });
    }

    return res.status(405).json({ error: "method not allowed" });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      backend: "error",
      keys: [],
      error: error instanceof Error ? error.message : "sync failed",
    });
  }
}
