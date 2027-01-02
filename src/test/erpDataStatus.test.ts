import { describe, expect, it } from "vitest";
import { deriveErpDataStatus } from "@/lib/erpDataStatus";

const base = {
  started: false,
  ready: false,
  ok: false,
  refreshing: false,
  error: null as string | null,
  hasRows: false,
};

describe("deriveErpDataStatus", () => {
  it("keeps empty tables before hydrate starts", () => {
    expect(deriveErpDataStatus(base)).toBe("empty");
  });

  it("shows loading only during initial hydration without rows", () => {
    expect(deriveErpDataStatus({ ...base, started: true })).toBe("loading");
    expect(deriveErpDataStatus({ ...base, started: true, refreshing: true })).toBe("loading");
  });

  it("keeps existing rows during background refresh", () => {
    expect(
      deriveErpDataStatus({
        ...base,
        started: true,
        ready: true,
        ok: true,
        refreshing: true,
        hasRows: true,
      }),
    ).toBe("refreshing");
  });

  it("does not reskeleton an already-empty hydrated dataset", () => {
    expect(
      deriveErpDataStatus({
        ...base,
        started: true,
        ready: true,
        ok: true,
        refreshing: true,
      }),
    ).toBe("refreshing");
  });

  it("shows success or empty after a successful hydrate", () => {
    expect(
      deriveErpDataStatus({ ...base, started: true, ready: true, ok: true, hasRows: true }),
    ).toBe("success");
    expect(deriveErpDataStatus({ ...base, started: true, ready: true, ok: true })).toBe("empty");
  });

  it("shows error with retry after a failed hydrate with no rows", () => {
    expect(
      deriveErpDataStatus({
        ...base,
        started: true,
        ready: true,
        ok: false,
        error: "network",
      }),
    ).toBe("error");
  });

  it("prefers existing rows over a later pull failure", () => {
    expect(
      deriveErpDataStatus({
        ...base,
        started: true,
        ready: true,
        ok: false,
        error: "network",
        hasRows: true,
      }),
    ).toBe("success");
  });
});
