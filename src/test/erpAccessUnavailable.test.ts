import { describe, expect, it } from "vitest";
import { isErpAuthServerUnavailable } from "@/lib/erpAccessClient";

describe("isErpAuthServerUnavailable", () => {
  it("treats 500 and network failures as server down", () => {
    const server = new Error("missing jwt secret");
    (server as Error & { status?: number }).status = 500;
    expect(isErpAuthServerUnavailable(server)).toBe(true);

    const network = new Error("Failed to fetch");
    (network as Error & { status?: number }).status = 0;
    expect(isErpAuthServerUnavailable(network)).toBe(true);

    const generic = new Error("فشل التحقق من الخادم");
    (generic as Error & { status?: number }).status = 500;
    expect(isErpAuthServerUnavailable(generic)).toBe(true);
  });

  it("does not treat invalid credentials as server down", () => {
    const invalid = new Error("بيانات الدخول غير صحيحة");
    (invalid as Error & { status?: number }).status = 401;
    expect(isErpAuthServerUnavailable(invalid)).toBe(false);
  });
});
