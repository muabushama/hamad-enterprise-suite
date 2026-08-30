import { describe, expect, it } from "vitest";
import { forecastSeries } from "@/lib/ai/forecast";
import { detectIntent, parseHorizon } from "@/lib/ai/questionEngine";

describe("توقعات شات AI السيستم", () => {
  it("يفهم أسئلة التوقع بالعامية", () => {
    expect(detectIntent("توقع أرباح 3 شهور").intent).toBe("forecast_profit");
    expect(detectIntent("هتبقى المبيعات كام الشهر الجاي").intent).toBe("forecast_sales");
    expect(detectIntent("كام هبيع").intent).toBe("forecast_sales");
    expect(detectIntent("هكسب كام").intent).toBe("forecast_profit");
    expect(detectIntent("إيه أفضل المنتجات مبيعاً؟").intent).toBe("top_products");
  });

  it("يقرأ عدد الشهور من السؤال", () => {
    expect(parseHorizon("توقع 6 شهور")).toBe(6);
    expect(parseHorizon("توقع شهر")).toBe(3);
    expect(parseHorizon("توقع أرباح")).toBe(3);
  });

  it("يبني توقع حتى من شهر واحد", () => {
    const result = forecastSeries([{ month: "2026-03", value: 120000 }], 3);
    expect(result.points).toHaveLength(3);
    expect(result.points[0].value).toBe(120000);
    expect(result.confidence).toBeGreaterThan(0);
  });
});
