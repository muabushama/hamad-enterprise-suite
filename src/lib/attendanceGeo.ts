import type { WorkLocation } from "@/lib/workLocationsStorage";

/** مسافة تقريبية بالمتر بين نقطتين (Haversine) */
export function distanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function parseLatLng(raw: string): { lat: number; lng: number } | null {
  const fix = parsePunchFix(raw);
  if (!fix) return null;
  return { lat: fix.lat, lng: fix.lng };
}

/** بصمة الجهاز: lat, lng أو lat, lng, accuracyMeters */
export function parsePunchFix(raw: string): { lat: number; lng: number; accuracy?: number } | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*$/.exec(raw);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const accuracy = m[3] != null ? Number(m[3]) : undefined;
  return {
    lat,
    lng,
    accuracy: Number.isFinite(accuracy) ? accuracy : undefined,
  };
}

/** دقة GPS تتضاف للنطاق عشان القراءة جوه المبنى متترفضش بالغلط */
export function punchAccuracyAllowance(accuracy?: number): number {
  if (!Number.isFinite(accuracy) || Number(accuracy) <= 0) return 0;
  return Math.min(120, Number(accuracy));
}

/** يقرأ الإحداثيات من لينك خرائط أو نص lat,lng */
export function parseLatLngFromMapsUrl(url: string): { lat: number; lng: number } | null {
  const text = String(url || "").trim();
  if (!text) return null;
  const fromPlain = parseLatLng(text);
  if (fromPlain) return fromPlain;
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&]ll=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /destination=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }
  return null;
}

export function mapsUrlFromLatLng(lat: number, lng: number) {
  return `https://maps.google.com/?q=${lat},${lng}`;
}

export function shouldAutoCheckoutOnLeave(emp: { floatingAttendance?: boolean } | undefined): boolean {
  return !emp?.floatingAttendance;
}

/** نطاق البصمة كما ضُبط على المكان. افتراضي 100م، بين 30 و500. */
export function punchRadiusMeters(loc?: { radiusMeters?: number } | null): number {
  const configured = Number(loc?.radiusMeters);
  if (Number.isFinite(configured) && configured > 0) {
    return Math.min(500, Math.max(30, configured));
  }
  return 100;
}

export type GeoFix = { lat: number; lng: number; accuracy?: number; timeMs?: number };

/** أبعد من كده عن أقرب مكان مربوط = قراءة شبكة/GPS غلط مش إن الموظف برّه الـ200م */
export const IMPLAUSIBLE_GPS_METERS = 1_200;

/** في مصر خط العرض أصغر من خط الطول (30, 31). لو متعاكسين نعدّلهم. */
export function normalizeEgyptLatLng(lat: number, lng: number): { lat: number; lng: number } {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { lat, lng };
  const looksEgypt = lat >= 21 && lat <= 37 && lng >= 21 && lng <= 37;
  if (looksEgypt && lat > lng) return { lat: lng, lng: lat };
  return { lat, lng };
}

export function pickBestGeoFix(fixes: Array<GeoFix | null | undefined>): GeoFix | null {
  const ok = fixes.filter((fix): fix is GeoFix => {
    if (!fix) return false;
    return Number.isFinite(fix.lat) && Number.isFinite(fix.lng);
  });
  if (!ok.length) return null;
  return ok.slice().sort((a, b) => {
    const accA = Number.isFinite(a.accuracy) ? Number(a.accuracy) : 9_999;
    const accB = Number.isFinite(b.accuracy) ? Number(b.accuracy) : 9_999;
    if (accA !== accB) return accA - accB;
    return (b.timeMs || 0) - (a.timeMs || 0);
  })[0];
}

/** مسافة الموظف عن مكان الحضور — بدون عكس lat/lng */
export function siteDistanceMeters(
  user: { lat: number; lng: number },
  loc: Pick<WorkLocation, "lat" | "lng">,
): number {
  const site = normalizeEgyptLatLng(Number(loc.lat), Number(loc.lng));
  const userFix = normalizeEgyptLatLng(user.lat, user.lng);
  if (!Number.isFinite(site.lat) || !Number.isFinite(site.lng)) return Number.POSITIVE_INFINITY;
  return distanceMeters(userFix.lat, userFix.lng, site.lat, site.lng);
}

export type PunchGeoResult =
  | { ok: true; locationStr: string; workLocationId?: string; workLocationName?: string }
  | { ok: false; error: string };

/**
 * يتحقق من موقع البصمة ضمن نصف القطر المضبوط لمكان الحضور.
 * مكان بدون إحداثيات صحيحة يُرفض.
 */
export function validatePunchAtLocation(
  locationStr: string,
  workLoc: WorkLocation | undefined,
  opts?: { skipGeo?: boolean }
): PunchGeoResult {
  if (opts?.skipGeo || locationStr === "admin-skip") {
    return {
      ok: true,
      locationStr,
      workLocationId: workLoc?.id,
      workLocationName: workLoc?.name,
    };
  }
  if (locationStr === "location-not-supported") {
    return { ok: false, error: "المتصفح لا يدعم تحديد الموقع — فعّل GPS للبصم" };
  }
  if (locationStr === "location-denied") {
    return { ok: false, error: "تم رفض إذن الموقع — اسمح بالموقع للبصم ضمن النطاق" };
  }
  if (locationStr === "location-inaccurate") {
    return {
      ok: false,
      error: "الموقع مش دقيق (شبكة مش GPS). افتح الموقع الدقيق واستنى إشارة الأقمار برا أو جنب الشباك، بعدين سجّل الحضور تاني.",
    };
  }

  const user = parseLatLng(locationStr);
  if (!user) {
    return { ok: false, error: "تعذر قراءة إحداثيات موقعك" };
  }

  if (!workLoc?.lat || !workLoc?.lng) {
    return {
      ok: false,
      error: "مكان الحضور مفيهوش إحداثيات على الخريطة. راجع الإدارة قبل البصم.",
    };
  }

  const siteLat = Number(workLoc.lat);
  const siteLng = Number(workLoc.lng);
  if (!Number.isFinite(siteLat) || !Number.isFinite(siteLng)) {
    return {
      ok: false,
      error: "إحداثيات مكان الحضور غير صالحة. راجع الإدارة.",
    };
  }

  const configured = punchRadiusMeters(workLoc);
  const radius = configured + punchAccuracyAllowance(parsePunchFix(locationStr)?.accuracy);
  const dist = siteDistanceMeters(user, workLoc);
  if (dist > IMPLAUSIBLE_GPS_METERS) {
    return {
      ok: false,
      error: `الجهاز قاري موقع غلط (حوالي ${Math.round(dist / 1000)} كم عن «${workLoc.name}»). فعّل الموقع الدقيق واستنى إشارة وحاول تاني.`,
    };
  }
  if (dist > radius) {
    return {
      ok: false,
      error: `خارج نطاق البصمة: أنت على بعد ${Math.round(dist)}م — المسموح ${configured}م من «${workLoc.name}»`,
    };
  }

  return {
    ok: true,
    locationStr: `${locationStr} (~${Math.round(dist)}م من ${workLoc.name})`,
    workLocationId: workLoc.id,
    workLocationName: workLoc.name,
  };
}

/** يتحقق من البصمة ضمن أي مكان عمل معيّن للموظف (أقرب موقع داخل النطاق) */
export function validatePunchAtAnyLocation(
  locationStr: string,
  workLocs: WorkLocation[],
  opts?: { skipGeo?: boolean }
): PunchGeoResult {
  if (!workLocs.length) return validatePunchAtLocation(locationStr, undefined, opts);
  if (opts?.skipGeo || locationStr === "admin-skip") {
    return validatePunchAtLocation(locationStr, workLocs[0], opts);
  }

  const withCoords = workLocs.filter(
    (l) => Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng))
  );
  if (!withCoords.length) {
    return validatePunchAtLocation(locationStr, workLocs[0], opts);
  }

  const user = parsePunchFix(locationStr);
  if (!user) {
    return validatePunchAtLocation(locationStr, workLocs[0], opts);
  }

  const accAllow = punchAccuracyAllowance(user.accuracy);
  let inside: { loc: WorkLocation; dist: number } | null = null;
  let nearest: { loc: WorkLocation; dist: number; radius: number } | null = null;
  for (const loc of withCoords) {
    const dist = siteDistanceMeters(user, loc);
    const configured = punchRadiusMeters(loc);
    const radius = configured + accAllow;
    if (!nearest || dist < nearest.dist) nearest = { loc, dist, radius: configured };
    if (dist <= radius && (!inside || dist < inside.dist)) {
      inside = { loc, dist };
    }
  }
  if (inside) {
    return {
      ok: true,
      locationStr: `${locationStr} (~${Math.round(inside.dist)}م من ${inside.loc.name})`,
      workLocationId: inside.loc.id,
      workLocationName: inside.loc.name,
    };
  }
  if (nearest) {
    const breakdown = withCoords
      .map((loc) => {
        const dist = Math.round(siteDistanceMeters(user, loc));
        return `«${loc.name}» ${dist}م / ${punchRadiusMeters(loc)}م`;
      })
      .join("، ");
    if (nearest.dist > IMPLAUSIBLE_GPS_METERS) {
      return {
        ok: false,
        error: `الجهاز قاري موقع غلط (أقرب مكان «${nearest.loc.name}» على بعد ${Math.round(nearest.dist)}م). فعّل الموقع الدقيق واستنى إشارة. الأماكن المربوطة: ${breakdown}`,
      };
    }
    return {
      ok: false,
      error: `خارج نطاق البصمة — ${breakdown}`,
    };
  }
  return validatePunchAtLocation(locationStr, workLocs[0], opts);
}
