import { getNativeDeviceLocation } from "@/lib/appDeviceBridge";
import { pickBestGeoFix, type GeoFix } from "@/lib/attendanceGeo";

function formatFix(fix: GeoFix): string {
  const acc = Number.isFinite(fix.accuracy) ? Math.round(Number(fix.accuracy)) : "";
  return acc !== ""
    ? `${fix.lat.toFixed(6)}, ${fix.lng.toFixed(6)}, ${acc}`
    : `${fix.lat.toFixed(6)}, ${fix.lng.toFixed(6)}`;
}

function fromPosition(pos: GeolocationPosition): GeoFix {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: pos.coords.accuracy,
    timeMs: pos.timestamp || Date.now(),
  };
}

/** شبكة المحمول غالبًا كم — GPS جوه المبنى غالبًا 30–250م */
export const PUNCH_ACCURACY_MAX_M = 250;
export const PUNCH_COARSE_REJECT_M = 500;
const FRESH_FIX_MS = 45_000;
const WATCH_MS = 20_000;

function isFreshFix(fix: GeoFix | null | undefined): fix is GeoFix {
  if (!fix) return false;
  const age = Date.now() - (fix.timeMs || 0);
  return age >= 0 && age <= FRESH_FIX_MS;
}

function isUsableFix(fix: GeoFix | null | undefined): fix is GeoFix {
  return isFreshFix(fix) && (fix.accuracy ?? 9_999) <= PUNCH_ACCURACY_MAX_M;
}

function isGoodFix(fix: GeoFix | null | undefined): fix is GeoFix {
  return isFreshFix(fix) && (fix.accuracy ?? 9_999) <= 80;
}

function browserWatch(timeoutMs: number): Promise<GeoFix | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    let best: GeoFix | null = null;
    let done = false;
    const finish = (fix: GeoFix | null) => {
      if (done) return;
      done = true;
      try {
        navigator.geolocation.clearWatch(watchId);
      } catch {
        /* ignore */
      }
      resolve(fix);
    };
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const next = fromPosition(pos);
        best = pickBestGeoFix([best, next]);
        if (isGoodFix(next)) finish(next);
      },
      () => {
        /* keep waiting until timeout */
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
    window.setTimeout(() => finish(best), timeoutMs);
  });
}

/** يجمع GPS الأصلي + المتصفح ويختار أدق قراءة جديدة، من غير شبكة خشنة */
export async function collectPunchLocation(): Promise<string> {
  if (typeof navigator === "undefined") return "location-not-supported";
  const nativeP = getNativeDeviceLocation();
  const webP = browserWatch(WATCH_MS);
  const native = await nativeP;
  if (isGoodFix(native)) return formatFix(native);
  const web = await webP;
  const best = pickBestGeoFix([isUsableFix(native) ? native : null, isUsableFix(web) ? web : null]);
  if (best) return formatFix(best);
  if (!navigator.geolocation) return "location-not-supported";
  const coarse = pickBestGeoFix([isFreshFix(native) ? native : null, isFreshFix(web) ? web : null]);
  if (coarse && (coarse.accuracy ?? 9_999) > PUNCH_COARSE_REJECT_M) return "location-inaccurate";
  if (coarse) return "location-inaccurate";
  return "location-denied";
}
