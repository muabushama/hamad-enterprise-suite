/** مفاتيح لا تُزامَن — خاصة بالجهاز أو داخلية */
export const CLOUD_SYNC_EXCLUDED_KEYS = new Set([
  "erp_demo_session",
  "erp_payroll_demo_bundle_v1",
  "erp_cloud_sync_meta_v1",
  "erp_cloud_sync_last_seen_v1",
  "erp_cloud_sync_outbox_v1",
  "erp_cloudflare_migrated_v1",
  "erp_system_data_wiped",
  "erp_demo_data_cleared",
  "erp_demo_data_enabled",
  "erp_client_ready_v2",
]);

export function shouldSyncKey(key: string): boolean {
  return key.startsWith("erp_") && !CLOUD_SYNC_EXCLUDED_KEYS.has(key);
}

export function isEmptyValue(value?: string | null): boolean {
  if (value == null) return true;
  const text = String(value).trim();
  if (!text || text === "[]" || text === "{}" || text === "null") return true;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.length === 0;
    if (parsed && typeof parsed === "object") return Object.keys(parsed).length === 0;
  } catch {
    /* keep string */
  }
  return false;
}

export function shouldApplyRemote(input: {
  remoteTs: number;
  localTs: number;
  outboxTs?: number;
}): "apply" | "keep-local" {
  const outboxTs = Number(input.outboxTs) || 0;
  const localTs = Number(input.localTs) || 0;
  const remoteTs = Number(input.remoteTs) || 0;
  if (outboxTs > remoteTs) return "keep-local";
  if (localTs > remoteTs) return "keep-local";
  return "apply";
}

export function nextLastSeen(input: {
  current: number;
  appliedTs: number[];
  skippedTs: number[];
}): number {
  if (input.skippedTs.length) {
    return Math.max(0, Math.min(...input.skippedTs) - 1);
  }
  if (!input.appliedTs.length) return input.current;
  return Math.max(input.current, ...input.appliedTs);
}

export function chunkItems<T>(items: T[], size = 80): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}
