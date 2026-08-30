import { describe, expect, it } from "vitest";
import { detectIntent } from "@/lib/ai/questionEngine";
import { TRAINING_COUNT, TRAINING_QUESTIONS, matchTrainingQuestion } from "@/lib/ai/trainingCorpus";

describe("بنك تدريب شات AI", () => {
  it("فيه حوالي ألف سؤال فريد", () => {
    expect(TRAINING_COUNT).toBeGreaterThanOrEqual(1000);
    const unique = new Set(TRAINING_QUESTIONS.map((x) => x.q));
    expect(unique.size).toBe(TRAINING_COUNT);
  });

  it("يغطي أقسام النظام الأساسية", () => {
    const intents = new Set(TRAINING_QUESTIONS.map((x) => x.intent));
    expect(intents.has("sales_summary")).toBe(true);
    expect(intents.has("forecast_profit")).toBe(true);
    expect(intents.has("inventory")).toBe(true);
    expect(intents.has("containers")).toBe(true);
    expect(intents.has("receivables")).toBe(true);
  });

  it("يفهم كل أسئلة التدريب بنفس النية", () => {
    const misses: string[] = [];
    for (const row of TRAINING_QUESTIONS) {
      const got = detectIntent(row.q).intent;
      if (got !== row.intent) misses.push(`${row.q} => ${got} (متوقع ${row.intent})`);
    }
    expect(misses.slice(0, 8)).toEqual([]);
    expect(misses).toHaveLength(0);
  });

  it("يطابق السؤال حتى لو اتكتب من غير همزات", () => {
    const hit = matchTrainingQuestion("ايه ملخص الشركه");
    expect(hit?.intent).toBe("overview");
  });
});
