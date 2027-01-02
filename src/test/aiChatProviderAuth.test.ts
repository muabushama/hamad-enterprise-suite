import { afterEach, describe, expect, it, vi } from "vitest";
import { setErpAccessToken } from "@/integrations/supabase/client";
import { aiChatHeaders, generateLlmReply } from "@/lib/ai/provider";
import { buildSystemSnapshot } from "@/lib/ai/systemIndex";
import type { Answer } from "@/lib/ai/questionEngine";

const localAnswer: Answer = {
  intent: "hr_summary",
  text: "عندك موظف واحد.",
  confidence: 90,
  sources: ["الموظفون"],
  bullets: ["موظف واحد"],
};

afterEach(() => {
  setErpAccessToken(null);
  sessionStorage.clear();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("ai-chat ERP auth headers", () => {
  it("sends the ERP access token and never a provider secret", () => {
    setErpAccessToken("erp-jwt-test");
    const headers = aiChatHeaders(true);
    expect(headers.Authorization).toBe("Bearer erp-jwt-test");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.stringify(headers)).not.toMatch(/OPENAI|sk-|HF_TOKEN|GEMINI/i);
  });

  it("omits Authorization when no ERP session exists", () => {
    const headers = aiChatHeaders();
    expect(headers.Authorization).toBeUndefined();
  });

  it("forwards the ERP bearer on generateLlmReply", async () => {
    setErpAccessToken("erp-jwt-live");
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, text: "رد من الموديل", provider: "openai" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await generateLlmReply("إيه الموظفين", localAnswer);
    expect(result.provider).toBe("openai");
    expect(fetchMock).toHaveBeenCalled();
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer erp-jwt-live");
    expect(headers.get("Content-Type")).toBe("application/json");
  });
});

describe("AI snapshot loaders vs current ERP storage", () => {
  it("reads catalog, inventory, POS invoices and treasury without throwing", () => {
    localStorage.setItem(
      "erp_product_catalog_v1",
      JSON.stringify([{ id: "CAT-1", sku: "SKU-1", nameAr: "محرك", defaultSalePrice: 10 }]),
    );
    localStorage.setItem(
      "erp_inventory_v1",
      JSON.stringify([{ id: "INV-1", productCode: "SKU-1", name: "محرك", qty: 4, salePrice: 10 }]),
    );
    localStorage.setItem(
      "erp_pos_invoice_rows_v1",
      JSON.stringify([
        {
          id: "POS-1",
          customer: "نقدي",
          type: "POS",
          subtotal: 10,
          discount: 0,
          tax: 0,
          amount: "10",
          date: "2026-01-02",
          status: "posted",
          confirmed: true,
          items: 1,
          salesperson: "نقطة البيع",
        },
      ]),
    );
    localStorage.setItem(
      "erp_treasury_transactions_v1",
      JSON.stringify([{ id: "T-1", type: "وارد", description: "POS", amount: "10", date: "2026-01-02", by: "pos", payVia: "cash" }]),
    );
    const snap = buildSystemSnapshot(true);
    expect(snap.posCount).toBe(1);
    expect(snap.totals.productCount).toBe(1);
    expect(snap.totals.stockQty).toBe(4);
    expect(snap.treasury.count).toBeGreaterThanOrEqual(0);
  });
});
