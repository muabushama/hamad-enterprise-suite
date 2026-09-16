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
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(raw);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export type PunchGeoResult =
  | { ok: true; locationStr: string; workLocationId?: string; workLocationName?: string }
  | { ok: false; error: string };

/**
 * يتحقق من موقع البصمة ضمن نصف القطر (50–100م) لمكان الحضور المعيّن.
 * إن لم يُحدد مكان أو لم تُحفظ إحداثيات — يُسمح بالبصم مع تسجيل الموقع فقط.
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

  const user = parseLatLng(locationStr);
  if (!user) {
    return { ok: false, error: "تعذر قراءة إحداثيات موقعك" };
  }

  if (!workLoc?.lat || !workLoc?.lng) {
    return {
      ok: true,
      locationStr,
      workLocationId: workLoc?.id,
      workLocationName: workLoc?.name,
    };
  }

  const siteLat = Number(workLoc.lat);
  const siteLng = Number(workLoc.lng);
  if (!Number.isFinite(siteLat) || !Number.isFinite(siteLng)) {
    return {
      ok: true,
      locationStr,
      workLocationId: workLoc.id,
      workLocationName: workLoc.name,
    };
  }

  const radius = Math.min(100, Math.max(50, workLoc.radiusMeters ?? 100));
  const dist = distanceMeters(user.lat, user.lng, siteLat, siteLng);
  if (dist > radius) {
    return {
      ok: false,
      error: `خارج نطاق البصمة: أنت على بعد ${Math.round(dist)}م — المسموح ${radius}م من «${workLoc.name}»`,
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

  const user = parseLatLng(locationStr);
  if (!user) {
    return validatePunchAtLocation(locationStr, workLocs[0], opts);
  }

  let inside: { loc: WorkLocation; dist: number } | null = null;
  let nearest: { loc: WorkLocation; dist: number; radius: number } | null = null;
  for (const loc of withCoords) {
    const dist = distanceMeters(user.lat, user.lng, Number(loc.lat), Number(loc.lng));
    const radius = Math.min(100, Math.max(50, loc.radiusMeters ?? 100));
    if (!nearest || dist < nearest.dist) nearest = { loc, dist, radius };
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
    return {
      ok: false,
      error: `خارج نطاق البصمة: أقرب مكان «${nearest.loc.name}» على بعد ${Math.round(nearest.dist)}م — المسموح ${nearest.radius}م`,
    };
  }
  return validatePunchAtLocation(locationStr, workLocs[0], opts);
}
