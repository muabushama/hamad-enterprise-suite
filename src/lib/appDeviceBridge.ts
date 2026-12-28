type DeviceReply = {
  ok?: boolean;
  error?: string;
  publicKey?: string;
  keyId?: string;
  signature?: string;
  deviceModel?: string;
  androidVersion?: string;
  lat?: number;
  lng?: number;
  accuracy?: number;
  timeMs?: number;
};

type Pending = {
  resolve: (v: DeviceReply) => void;
  reject: (e: Error) => void;
};

const pending = new Map<string, Pending>();
let listenerBound = false;

function getPort(): { postMessage: (msg: string) => void; addEventListener: (t: string, fn: (e: { data: string }) => void) => void } | null {
  const w = window as unknown as { TemnaDevice?: { postMessage: (msg: string) => void; addEventListener: (t: string, fn: (e: { data: string }) => void) => void } };
  return w.TemnaDevice ?? null;
}

function ensureListener() {
  if (listenerBound) return;
  const port = getPort();
  if (!port) return;
  listenerBound = true;
  port.addEventListener("message", (e) => {
    let parsed: DeviceReply & { id?: string } = {};
    try {
      parsed = JSON.parse(String(e.data || "{}"));
    } catch {
      return;
    }
    const id = parsed.id;
    if (!id) return;
    const waiter = pending.get(id);
    if (!waiter) return;
    pending.delete(id);
    waiter.resolve(parsed);
  });
}

function callNative(cmd: string, payload?: Record<string, unknown>, timeoutMs = 12000): Promise<DeviceReply> {
  const port = getPort();
  if (!port) return Promise.reject(new Error("NO_DEVICE_BRIDGE"));
  ensureListener();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const t = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error("DEVICE_TIMEOUT"));
    }, timeoutMs);
    const wrap = (v: DeviceReply) => {
      window.clearTimeout(t);
      resolve(v);
    };
    pending.set(id, { resolve: wrap, reject });
    port.postMessage(JSON.stringify({ id, cmd, payload: payload || {} }));
  });
}

export function hasSecureDeviceBridge(): boolean {
  return Boolean(getPort());
}

export async function ensureDeviceKey(): Promise<{ publicKey: string; keyId: string }> {
  const r = await callNative("ensureKey");
  if (!r.ok || !r.publicKey || !r.keyId) throw new Error(r.error || "KEY_FAILED");
  return { publicKey: r.publicKey, keyId: r.keyId };
}

export async function signDevicePayload(payloadJson: string): Promise<string> {
  const r = await callNative("signPayload", { payload: payloadJson });
  if (!r.ok || !r.signature) throw new Error(r.error || "SIGN_FAILED");
  return r.signature;
}

export async function getDeviceMeta(): Promise<{ deviceModel: string; androidVersion: string }> {
  const r = await callNative("getDeviceMeta");
  return {
    deviceModel: r.deviceModel || "",
    androidVersion: r.androidVersion || "",
  };
}

export async function getNativeDeviceLocation(): Promise<{
  lat: number;
  lng: number;
  accuracy?: number;
  timeMs?: number;
} | null> {
  try {
    const r = await callNative("getLocation", undefined, 32_000);
    const lat = Number(r.lat);
    const lng = Number(r.lng);
    if (!r.ok || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return {
      lat,
      lng,
      accuracy: Number.isFinite(Number(r.accuracy)) ? Number(r.accuracy) : undefined,
      timeMs: Number.isFinite(Number(r.timeMs)) ? Number(r.timeMs) : Date.now(),
    };
  } catch {
    return null;
  }
}
