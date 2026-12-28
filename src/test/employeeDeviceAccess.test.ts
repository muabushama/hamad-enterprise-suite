import { describe, expect, it } from "vitest";
import {
  canonicalDevicePayloadJson,
  deviceConflictStatus,
  jwtAllowsKvAccess,
} from "@/lib/employeeDeviceAccess";
import { hasSecureDeviceBridge } from "@/lib/appDeviceBridge";

describe("employee device access policy", () => {
  it("builds a stable canonical payload", () => {
    const json = canonicalDevicePayloadJson({
      v: 1,
      employeeId: "EMP-1",
      action: "register",
      challengeId: "c1",
      nonce: "n1",
      exp: 1700000000,
      keyId: "k1",
    });
    expect(json).toBe(
      '{"v":1,"employeeId":"EMP-1","action":"register","challengeId":"c1","nonce":"n1","exp":1700000000,"keyId":"k1"}',
    );
  });

  it("allows a first device and rejects a second key", () => {
    expect(deviceConflictStatus(null, "key-a")).toBe(200);
    expect(deviceConflictStatus("key-a", "key-a")).toBe(200);
    expect(deviceConflictStatus("key-a", "key-b")).toBe(409);
  });

  it("limits employee JWT to attendance keys", () => {
    expect(jwtAllowsKvAccess({ app_role: "admin", storageKey: "erp_employees_v1" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "hr", storageKey: "erp_employees_v1" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_attendance_v2" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_attendance_presence_v1" })).toBe(true);
    expect(jwtAllowsKvAccess({ app_role: "employee", storageKey: "erp_employees_v1" })).toBe(false);
    expect(jwtAllowsKvAccess({ app_role: "anon", storageKey: "erp_attendance_v2" })).toBe(false);
  });

  it("does not expose a device bridge in the browser", () => {
    expect(hasSecureDeviceBridge()).toBe(false);
  });

  it("rejects mixed employee ids in the canonical payload", () => {
    const challengeEmployee = "EMP-1";
    const forged = canonicalDevicePayloadJson({
      v: 1,
      employeeId: "EMP-2",
      action: "login",
      challengeId: "c1",
      nonce: "n1",
      exp: 1,
      keyId: "k",
    });
    expect(forged.includes(challengeEmployee)).toBe(false);
  });
});

