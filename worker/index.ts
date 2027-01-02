import { DurableObject } from "cloudflare:workers";
import {
  ERP_SYNC_TOMBSTONE_KEY,
  applyTombstonesToValue,
  mergeTombstoneMaps,
  parseTombstoneMap,
  prepareStoredArrayValue,
  stringifyTombstoneMap,
} from "../src/lib/cloudSyncMerge";

type SyncRow = { storage_key: string; value: string; updated_at_ms: number };

const DEMO_CLEANUP_VERSION = "2026-08-30-v1";

const DEMO_IDS_BY_KEY: Record<string, Set<string>> = {
  erp_activity_branches_v1: new Set(["BR-001", "BR-002"]),
  erp_customers_v1: new Set(["C-001", "C-002", "C-003", "C-004", "C-005", "C-006"]),
  erp_inventory_v1: new Set(["MK126-PR001", "MK126-PR002", "MK226-PR001", "MK226-PR002", "MK326-PR001"]),
  erp_notifications_v1: new Set(["1"]),
  erp_product_brands_v1: new Set(["B-1"]),
  erp_product_brands_v2: new Set(["B-1"]),
  erp_product_catalog_v1: new Set(["CAT-001"]),
  erp_product_units_v1: new Set(["U-1", "U-2", "U-half", "U-3", "U-5", "U-6", "U-7"]),
  erp_purchase_invoice_rows_v1: new Set(["PO-001"]),
  erp_receipts_v1: new Set(["REC-001", "REC-002"]),
  erp_sales_groups_v1: new Set(["sg-wholesale", "sg-half", "sg-quarter", "sg-workshops", "sg-retail"]),
  erp_sales_groups_v2: new Set(["sg-wholesale", "sg-half", "sg-quarter", "sg-workshops", "sg-retail"]),
  erp_sales_invoice_rows_v1: new Set(["INV-001", "INV-002"]),
  erp_supplier_groups_v1: new Set(["sug-local", "sug-import", "sug-cash", "sug-credit"]),
  erp_suppliers_v1: new Set(["SUP-001", "SUP-002", "SUP-003", "SUP-004"]),
  erp_transfers_v1: new Set(["TRF-001"]),
  erp_warehouses_structure_v1: new Set(["WH-001", "WH-002", "WH-003"]),
};

const DEMO_REFERENCES = new Set(["INV-001", "INV-002", "PO-001", "EXP-001", "RET-001", "RCV-001"]);

function stringField(row: Record<string, unknown>, field: string): string {
  const value = row[field];
  return value == null ? "" : String(value);
}

function containsDemoReference(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const serialized = JSON.stringify(value);
  return serialized.includes("DEMO-CL-") || serialized.includes("DEMO-ISL-") || serialized.includes("CLS-DEMO");
}

function isDemoRow(storageKey: string, value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const id = stringField(row, "id");
  if (row.isDemo === true || id.startsWith("DEMO-CL-") || id.startsWith("DEMO-ISL-")) return true;
  if (DEMO_IDS_BY_KEY[storageKey]?.has(id)) {
    if (storageKey === "erp_notifications_v1") {
      return stringField(row, "title") === "مرحباً";
    }
    if (storageKey === "erp_transfers_v1") {
      return stringField(row, "date") === "2026-03-28" && stringField(row, "item") === "محرك كهربائي 5HP";
    }
    return true;
  }
  if (storageKey === "erp_stock_movements_v1") {
    return stringField(row, "refId") === "OPEN" && stringField(row, "sku") === "MK126-PR001";
  }
  if (storageKey === "erp_journal_entries_v3") {
    return DEMO_REFERENCES.has(stringField(row, "reference"));
  }
  if (storageKey === "erp_container_shipments_v1") return id === "CLS-DEMO";
  if (storageKey === "erp_container_plans_v1") return stringField(row, "shipmentId") === "CLS-DEMO";
  return containsDemoReference(row);
}

function cleanCategoryNodes(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value
    .filter((node) => {
      if (!node || typeof node !== "object") return true;
      const id = stringField(node as Record<string, unknown>, "id");
      return id !== "cat-bike" && !id.startsWith("cat-bike-") && id !== "cat-spare" && id !== "cat-acc" && id !== "c1" && !id.startsWith("m-محركات كهربائية");
    })
    .map((node) => {
      if (!node || typeof node !== "object") return node;
      const row = { ...(node as Record<string, unknown>) };
      if (Array.isArray(row.children)) row.children = cleanCategoryNodes(row.children);
      return row;
    });
}

function cleanNestedDemoRows(storageKey: string, value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !isDemoRow(storageKey, item))
      .map((item) => cleanNestedDemoRows(storageKey, item));
  }
  if (!value || typeof value !== "object") return value;
  if (isDemoRow(storageKey, value)) return undefined;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const cleaned = cleanNestedDemoRows(storageKey, child);
    if (cleaned !== undefined) next[key] = cleaned;
  }
  return next;
}

function sanitizeDemoValue(storageKey: string, rawValue: string): string {
  if (storageKey === "erp_demo_data_cleared") return "true";
  if (storageKey === "erp_payroll_demo_bundle_v1") return "";
  try {
    const parsed = JSON.parse(rawValue) as unknown;
    const cleaned = storageKey === "erp_categories_tree_v1" || storageKey === "erp_categories_tree_v2"
      ? cleanCategoryNodes(parsed)
      : cleanNestedDemoRows(storageKey, parsed);
    return JSON.stringify(cleaned ?? (Array.isArray(parsed) ? [] : {}));
  } catch {
    return rawValue;
  }
}

function importItemKey(item: unknown, index: number): string {
  if (item && typeof item === "object") {
    const row = item as Record<string, unknown>;
    const id = row.id ?? row.sku ?? row.code ?? row.key ?? row.invoiceId ?? row.productId ?? row.employeeId ?? row.customerId ?? row.supplierId;
    if (id != null && String(id)) return String(id);
  }
  return `anon:${index}:${JSON.stringify(item)}`;
}

function mergeImportedValue(current: string | undefined, incoming: string): string {
  if (!current) return incoming;
  if (!incoming) return current;
  try {
    const currentValue = JSON.parse(current) as unknown;
    const incomingValue = JSON.parse(incoming) as unknown;
    if (Array.isArray(currentValue) && Array.isArray(incomingValue)) {
      const merged = new Map<string, unknown>();
      currentValue.forEach((item, index) => merged.set(importItemKey(item, index), item));
      incomingValue.forEach((item, index) => {
        const key = importItemKey(item, index);
        const previous = merged.get(key);
        if (previous && typeof previous === "object" && item && typeof item === "object") {
          merged.set(key, { ...(previous as Record<string, unknown>), ...(item as Record<string, unknown>) });
        } else {
          merged.set(key, item);
        }
      });
      return JSON.stringify([...merged.values()]);
    }
  } catch {
    /* scalar and non-JSON values are imported as last-device-wins */
  }
  return incoming;
}

export class ErpSyncWorkspace extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_kv (
          storage_key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at_ms INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_meta (
          meta_key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_cleanup_backups (
          cleanup_version TEXT PRIMARY KEY,
          created_at_ms INTEGER NOT NULL,
          snapshot_json TEXT NOT NULL
        )
      `);
    });
  }

  private ensureDemoCleanup(): void {
    const completed = this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM sync_meta WHERE meta_key = 'demo_cleanup_version'")
      .toArray()[0]?.value;
    if (completed === DEMO_CLEANUP_VERSION) return;

    const snapshot = this.ctx.storage.sql
      .exec<SyncRow>("SELECT storage_key, value, updated_at_ms FROM sync_kv ORDER BY storage_key")
      .toArray();
    const now = Date.now();
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO sync_cleanup_backups (cleanup_version, created_at_ms, snapshot_json) VALUES (?, ?, ?)",
      DEMO_CLEANUP_VERSION,
      now,
      JSON.stringify(snapshot),
    );

    let version = Math.max(now, this.getVersion() + 1);
    for (const row of snapshot) {
      const cleaned = sanitizeDemoValue(row.storage_key, row.value);
      if (cleaned === row.value) continue;
      this.ctx.storage.sql.exec(
        "UPDATE sync_kv SET value = ?, updated_at_ms = ? WHERE storage_key = ?",
        cleaned,
        version++,
        row.storage_key,
      );
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO sync_kv (storage_key, value, updated_at_ms) VALUES ('erp_demo_data_cleared', 'true', ?)
       ON CONFLICT(storage_key) DO UPDATE SET value = 'true', updated_at_ms = excluded.updated_at_ms`,
      version++,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO sync_meta (meta_key, value) VALUES ('demo_cleanup_version', ?)
       ON CONFLICT(meta_key) DO UPDATE SET value = excluded.value`,
      DEMO_CLEANUP_VERSION,
    );
  }

  getRows(since = 0, readOnly = false): SyncRow[] {
    if (!readOnly) this.ensureDemoCleanup();
    const tombstones = this.readTombstones();
    return this.ctx.storage.sql
      .exec<SyncRow>(
        "SELECT storage_key, value, updated_at_ms FROM sync_kv WHERE updated_at_ms > ? ORDER BY updated_at_ms ASC",
        since,
      )
      .toArray()
      .map((row) => ({
        ...row,
        value: applyTombstonesToValue(row.storage_key, row.value, tombstones),
      }));
  }

  getVersion(): number {
    const row = this.ctx.storage.sql
      .exec<{ version: number }>("SELECT COALESCE(MAX(updated_at_ms), 0) AS version FROM sync_kv")
      .one();
    return Number(row.version) || 0;
  }

  private readTombstones() {
    const row = this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM sync_kv WHERE storage_key = ?", ERP_SYNC_TOMBSTONE_KEY)
      .toArray()[0];
    return parseTombstoneMap(row?.value);
  }

  private readStoredValue(storageKey: string): string | undefined {
    return this.ctx.storage.sql
      .exec<{ value: string }>("SELECT value FROM sync_kv WHERE storage_key = ?", storageKey)
      .toArray()[0]?.value;
  }

  putRows(rows: Array<Pick<SyncRow, "storage_key" | "value">>): SyncRow[] {
    this.ensureDemoCleanup();
    const baseVersion = Math.max(Date.now(), this.getVersion() + 1);
    let tombstones = this.readTombstones();
    const incomingTombstones = rows.find((row) => row.storage_key === ERP_SYNC_TOMBSTONE_KEY);
    if (incomingTombstones) {
      tombstones = mergeTombstoneMaps(tombstones, parseTombstoneMap(incomingTombstones.value));
    }

    const prepared: Array<Pick<SyncRow, "storage_key" | "value">> = [];
    for (const row of rows) {
      if (row.storage_key === ERP_SYNC_TOMBSTONE_KEY) continue;
      const existing = this.readStoredValue(row.storage_key);
      const sanitized = sanitizeDemoValue(row.storage_key, row.value);
      const next = prepareStoredArrayValue(row.storage_key, existing, sanitized, tombstones);
      tombstones = next.tombstones;
      prepared.push({ storage_key: row.storage_key, value: next.value });
    }
    prepared.push({ storage_key: ERP_SYNC_TOMBSTONE_KEY, value: stringifyTombstoneMap(tombstones) });

    const saved: SyncRow[] = [];
    prepared.forEach((row, index) => {
      const savedRow: SyncRow = {
        storage_key: row.storage_key,
        value: row.storage_key === ERP_SYNC_TOMBSTONE_KEY ? row.value : sanitizeDemoValue(row.storage_key, row.value),
        updated_at_ms: baseVersion + index,
      };
      this.ctx.storage.sql.exec(
        `INSERT INTO sync_kv (storage_key, value, updated_at_ms)
         VALUES (?, ?, ?)
         ON CONFLICT(storage_key) DO UPDATE SET
           value = excluded.value,
           updated_at_ms = excluded.updated_at_ms`,
        savedRow.storage_key,
        savedRow.value,
        savedRow.updated_at_ms,
      );
      saved.push(savedRow);
    });

    this.broadcastSync(saved);
    return saved;
  }

  importRows(rows: Array<Pick<SyncRow, "storage_key" | "value">>): SyncRow[] {
    this.ensureDemoCleanup();
    const mergedRows = rows.map((row) => {
      const existing = this.ctx.storage.sql
        .exec<{ value: string }>("SELECT value FROM sync_kv WHERE storage_key = ?", row.storage_key)
        .toArray()[0];
      const incoming = sanitizeDemoValue(row.storage_key, row.value);
      return { storage_key: row.storage_key, value: sanitizeDemoValue(row.storage_key, mergeImportedValue(existing?.value, incoming)) };
    });
    return this.putRows(mergedRows);
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected websocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ connectedAt: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcastSync(saved: SyncRow[]): void {
    const keys = saved.map((row) => row.storage_key);
    const withRows = JSON.stringify({ type: "sync", keys, rows: saved });
    const keysOnly = JSON.stringify({ type: "sync", keys });
    const payload = withRows.length <= 800_000 ? withRows : keysOnly;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(payload);
      } catch {
        socket.close(1011, "sync delivery failed");
      }
    }
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): void {
    if (message === "ping") socket.send("pong");
  }

  webSocketClose(_socket: WebSocket, _code: number, _reason: string, _wasClean: boolean): void {}
}

function workspaceFrom(url: URL): string {
  return (url.searchParams.get("workspace") || "eltemna-group")
    .replace(/[^a-z0-9-_]/gi, "")
    .slice(0, 80) || "eltemna-group";
}

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    },
  });
}

function parseRows(body: Record<string, unknown>): Array<Pick<SyncRow, "storage_key" | "value">> {
  const candidates = Array.isArray(body.keys)
    ? body.keys
    : [{ storage_key: body.key, value: body.value }];
  return candidates
    .map((candidate) => {
      const item = candidate as Record<string, unknown>;
      return { storage_key: String(item.storage_key || ""), value: String(item.value ?? "") };
    })
    .filter((row) => row.storage_key.startsWith("erp_"))
    .slice(0, 250);
}

async function handleSync(request: Request, env: Env, url: URL): Promise<Response> {
  const workspace = workspaceFrom(url);
  const stub = env.ERP_SYNC.getByName(workspace);

  if (url.pathname === "/api/erp-sync/ws") return stub.fetch(request);
  if (request.method === "OPTIONS") return json({ ok: true });
  if (request.method === "GET") {
    if (url.searchParams.get("meta") === "1") {
      return json({ ok: true, backend: "cloudflare-do", updated_at_ms: await stub.getVersion() });
    }
    const since = Number(url.searchParams.get("since")) || 0;
    const readOnly = url.searchParams.get("export") === "1" || url.searchParams.get("readonly") === "1";
    return json({ ok: true, backend: "cloudflare-do", keys: await stub.getRows(since, readOnly), server_time: Date.now() });
  }
  if (request.method === "POST" || request.method === "PUT") {
    const body = await request.json<Record<string, unknown>>();
    const rows = parseRows(body);
    if (!rows.length) return json({ ok: false, error: "key or keys[] is required" }, 400);
    const saved = url.searchParams.get("mode") === "import"
      ? await stub.importRows(rows)
      : await stub.putRows(rows);
    return json({ ok: true, backend: "cloudflare-do", saved: saved.length, keys: saved });
  }
  if (request.method === "DELETE") {
    return json({ ok: true, ignored: true, backend: "cloudflare-do" });
  }
  return json({ ok: false, error: "method not allowed" }, 405);
}

async function handleUpload(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method === "OPTIONS") return json({ ok: true });
  if (request.method !== "POST") return json({ ok: false, error: "method not allowed" }, 405);
  const body = await request.json<{ dataUrl?: string; workspace?: string }>();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(body.dataUrl || ""));
  if (!match) return json({ ok: false, error: "dataUrl image is required" }, 400);
  const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
  if (!bytes.length || bytes.length > 3 * 1024 * 1024) return json({ ok: false, error: "invalid image size" }, 413);
  const workspace = String(body.workspace || "eltemna-group").replace(/[^a-z0-9-_]/gi, "") || "eltemna-group";
  const ext = match[1].includes("png") ? "png" : match[1].includes("webp") ? "webp" : "jpg";
  const key = `${workspace}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: match[1], cacheControl: "public, max-age=2592000" } });
  return json({ ok: true, url: `${url.origin}/media/${key}` });
}

async function serveMedia(request: Request, env: Env, url: URL): Promise<Response> {
  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  const object = await env.MEDIA.get(key);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/erp-sync" || url.pathname === "/api/erp-sync/ws") {
        return await handleSync(request, env, url);
      }
      if (url.pathname === "/api/erp-upload") return await handleUpload(request, env, url);
      if (url.pathname.startsWith("/media/")) return await serveMedia(request, env, url);
      if (url.pathname === "/api/erp-migrate") return json({ ok: true, ready: true, backend: "cloudflare-do" });
      if (url.pathname === "/api/ai-chat") {
        const supabaseUrl = String(env.VITE_SUPABASE_URL || "https://zqaujjvipypanhushgjw.supabase.co").replace(/\/$/, "");
        const publishable = String(env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
        const headers = new Headers(request.headers);
        if (publishable) headers.set("apikey", publishable);
        const incomingAuth = request.headers.get("Authorization") || "";
        const incomingToken = incomingAuth.replace(/^Bearer\s+/i, "").trim();
        if (publishable && incomingToken && incomingToken === publishable) {
          headers.delete("Authorization");
        } else if (incomingAuth) {
          headers.set("Authorization", incomingAuth);
        } else {
          headers.delete("Authorization");
        }
        return fetch(`${supabaseUrl}/functions/v1/ai-chat`, {
          method: request.method,
          headers,
          body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
        });
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error(JSON.stringify({ event: "request_error", path: url.pathname, error: error instanceof Error ? error.message : String(error) }));
      return json({ ok: false, error: error instanceof Error ? error.message : "request failed" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
