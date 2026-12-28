import { describe, expect, it } from "vitest";
import {
  IMPLAUSIBLE_GPS_METERS,
  pickBestGeoFix,
  punchRadiusMeters,
  siteDistanceMeters,
  validatePunchAtAnyLocation,
} from "@/lib/attendanceGeo";
import { resolveEmployeePunchLocations } from "@/lib/employeesStorage";
import type { StoredEmployee } from "@/lib/employeesStorage";
import type { WorkLocation } from "@/lib/workLocationsStorage";

const office: WorkLocation = {
  id: "LOC-OFFICE",
  name: "المكتب",
  kind: "office",
  lat: "30.044400",
  lng: "31.235700",
  radiusMeters: 200,
};

const shop: WorkLocation = {
  id: "LOC-SHOP",
  name: "المحل",
  kind: "shop",
  lat: "29.600000",
  lng: "31.250000",
  radiusMeters: 200,
};

describe("employee punch locations", () => {
  it("uses the assigned workplace and never falls back to the first company site", () => {
    const emp = {
      id: "EMP-1",
      defaultAttendanceLocationId: "LOC-SHOP",
      workLocationIds: ["LOC-SHOP"],
    } as StoredEmployee;
    expect(resolveEmployeePunchLocations(emp, [office, shop]).map((l) => l.id)).toEqual(["LOC-SHOP"]);
    expect(resolveEmployeePunchLocations(undefined, [office, shop])).toEqual([]);
  });

  it("resolves assigned sites even if the stored id casing differs", () => {
    const emp = {
      id: "EMP-1",
      workLocationIds: ["loc-shop"],
    } as StoredEmployee;
    expect(resolveEmployeePunchLocations(emp, [office, shop]).map((l) => l.id)).toEqual(["LOC-SHOP"]);
  });

  it("corrects a swapped Egypt pin (lng,lat) so punch still matches the shop", () => {
    const swapped: WorkLocation = { ...office, lat: office.lng, lng: office.lat };
    const result = validatePunchAtAnyLocation("30.044400, 31.235700", [swapped]);
    expect(result.ok).toBe(true);
  });

  it("does not keep leftover primary/default sites after workLocationIds is set", () => {
    const emp = {
      id: "EMP-1",
      workLocationIds: ["LOC-SHOP"],
      primaryWorkLocationId: "LOC-OFFICE",
      defaultAttendanceLocationId: "LOC-OFFICE",
    } as StoredEmployee;
    expect(resolveEmployeePunchLocations(emp, [office, shop]).map((l) => l.id)).toEqual(["LOC-SHOP"]);
  });

  it("rejects a workplace with no coordinates", () => {
    const bare: WorkLocation = { id: "LOC-BARE", name: "مكان", kind: "office" };
    const result = validatePunchAtAnyLocation("30.044400, 31.235700", [bare]);
    expect(result.ok).toBe(false);
  });

  it("treats a far reading as a bad GPS fix, not a geofence miss", () => {
    const result = validatePunchAtAnyLocation("30.550000, 31.235700", [office]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("موقع غلط");
      expect(result.error).not.toContain("المسموح 200");
    }
    expect(siteDistanceMeters({ lat: 30.55, lng: 31.2357 }, office)).toBeGreaterThan(IMPLAUSIBLE_GPS_METERS);
  });

  it("asks for a precise GPS instead of treating a coarse network point as outside the fence", () => {
    const result = validatePunchAtAnyLocation("location-inaccurate", [office]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("مش دقيق");
  });

  it("allows a GPS reading a bit outside the fence when accuracy is included", () => {
    const result = validatePunchAtAnyLocation("30.046400, 31.235700, 90", [office]);
    expect(result.ok).toBe(true);
  });

  it("prefers the more accurate GPS fix", () => {
    const best = pickBestGeoFix([
      { lat: 30.1, lng: 31.1, accuracy: 1800, timeMs: Date.now() },
      { lat: 30.0444, lng: 31.2357, accuracy: 18, timeMs: Date.now() - 1000 },
    ]);
    expect(best?.lat).toBeCloseTo(30.0444);
    expect(punchRadiusMeters({ radiusMeters: 100 })).toBe(100);
    expect(punchRadiusMeters({})).toBe(100);
  });
});
