/**
 * مفسّر أسئلة شات AI السيستم — عربي فصحى وعامية مصرية.
 * كل إجابة تُبنى من فهرس بيانات النظام مباشرة: الأرقام محسوبة، مش مولّدة.
 */
import {
  buildSystemSnapshot,
  type PartyFact,
  type ProductFact,
  type SystemSnapshot,
} from "@/lib/ai/systemIndex";
import { detectAnomalies, forecastSeries, monthLabelAr, projectProfit } from "@/lib/ai/forecast";
import { learnedRoute } from "@/lib/ai/learning";
import { normalizeAr } from "@/lib/ai/arabic";
import { matchTrainingQuestion } from "@/lib/ai/trainingCorpus";
import { classifyCompanyIntent, retrieveCompanyDocs, trainCompanyModel } from "@/lib/ai/companyModel";

export { normalizeAr } from "@/lib/ai/arabic";

export type ChartSpec = {
  kind: "line" | "bar";
  title: string;
  series: Array<{ name: string; key: string }>;
  data: Array<Record<string, string | number>>;
};

export type TableSpec = {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
};

export type AnswerIntent =
  | "sales_summary"
  | "profit_summary"
  | "forecast_sales"
  | "forecast_profit"
  | "top_products"
  | "worst_products"
  | "top_customers"
  | "receivables"
  | "payables"
  | "inventory"
  | "low_stock"
  | "dead_stock"
  | "purchases_summary"
  | "supplier_summary"
  | "returns"
  | "anomalies"
  | "containers"
  | "lookup_product"
  | "lookup_customer"
  | "lookup_supplier"
  | "lookup_employee"
  | "lookup_invoice"
  | "hr_summary"
  | "attendance"
  | "leaves"
  | "tasks"
  | "treasury"
  | "overview"
  | "help"
  | "unknown";

export type Answer = {
  intent: AnswerIntent;
  text: string;
  bullets?: string[];
  chart?: ChartSpec;
  table?: TableSpec;
  followUps?: string[];
  /** ثقة الإجابة على مستوى فهم السؤال */
  confidence: number;
  /** مصادر البيانات المستخدمة */
  sources: string[];
};

const EGP = (v: number) =>
  `${Math.round(v).toLocaleString("ar-EG")} ج.م`;
const PCT = (v: number) => `${v.toFixed(1)}%`;
const NUM = (v: number) => Math.round(v).toLocaleString("ar-EG");

const hasAny = (q: string, words: string[]) => words.some((w) => w && q.includes(w));
const countHits = (q: string, words: string[]) => words.filter((w) => w && q.includes(w)).length;

const FORECAST_HINTS = [
  "توقع",
  "متوقع",
  "هيبقي",
  "هتبقي",
  "هيبقى",
  "هتبقى",
  "هيكون",
  "هتكون",
  "هكسب",
  "هخسر",
  "هبيع",
  "هشتري",
  "المستقبل",
  "الشهر الجاي",
  "الشهر القادم",
  "الشهور الجايه",
  "الشهور القادمه",
  "السنه الجايه",
  "السنة الجاية",
  "تنبا",
  "تنبأ",
  "forecast",
  "predict",
];
const PROFIT_HINTS = ["ربح", "ارباح", "خساره", "خسائر", "مكسب", "هامش", "مارجن", "هكسب", "هخسر"];
const SALES_HINTS = ["بيع", "مبيعات", "بعت", "ايراد", "ايرادات", "دخل", "فاتوره بيع", "هبيع"];
const BAGS: Array<{ intent: AnswerIntent; words: string[]; weight: number }> = [
  { intent: "help", words: ["تعرف تعمل ايه", "مساعده", "help", "ازاي استخدمك", "امثله", "قدراتك", "اسئله مقترحه", "دليل الاستخدام"], weight: 6 },
  { intent: "forecast_profit", words: ["توقع الربح", "توقع الارباح", "توقع الخساره", "الارباح الجايه", "هكسب كام", "الربح المتوقع"], weight: 8 },
  { intent: "forecast_sales", words: ["توقع المبيعات", "توقع البيع", "كام هبيع", "هبيع كام", "المبيعات الجايه", "المبيعات المتوقعه"], weight: 8 },
  { intent: "top_products", words: ["افضل منتج", "اكتر منتج", "توب منتج", "احسن صنف", "اكتر مبيع", "المنتجات الرابحه"], weight: 5 },
  { intent: "worst_products", words: ["اقل مبيع", "اضعف صنف", "مش بتتباع", "ماتبيع", "منتجات ضعيفه", "بطيء البيع"], weight: 5 },
  { intent: "top_customers", words: ["اكبر عميل", "افضل عميل", "توب عملاء", "كبار العملاء", "عملاء مهمين"], weight: 5 },
  { intent: "receivables", words: ["مديونيه", "فلوس ليا", "مستحقات العملاء", "متاخرين", "تحصيل", "ذمم مدينه"], weight: 4 },
  { intent: "payables", words: ["فلوس عليا", "مطلوب للمورد", "مستحقات الموردين", "ذمم دائنه", "ديون الموردين"], weight: 4 },
  { intent: "low_stock", words: ["قرب يخلص", "حد الطلب", "اعاده طلب", "ناقص مخزون", "اصناف حرجه", "مخزون واطي"], weight: 5 },
  { intent: "dead_stock", words: ["راكد", "راكده", "بايت", "مش بيتحرك", "مخزون ميت", "اصناف نائمه"], weight: 4 },
  { intent: "inventory", words: ["مخزون", "مخزن", "بضاعه", "رصيد المخزن", "قيمه المخزون", "جرد"], weight: 3 },
  { intent: "purchases_summary", words: ["شراء", "مشتريات", "اشتريت", "استيراد", "فواتير الشراء"], weight: 3 },
  { intent: "supplier_summary", words: ["مورد", "موردين", "سبلاير", "سبلايرز"], weight: 3 },
  { intent: "returns", words: ["مرتجع", "مرتجعات", "رجيع", "ارجاع", "ريتيرن", "ريتيرنز"], weight: 4 },
  { intent: "anomalies", words: ["شاذ", "غريب", "طفره", "هبوط مفاجئ", "ليه نزلت", "ليه زادت", "ارتفاع مفاجئ"], weight: 3 },
  { intent: "containers", words: ["حاويه", "حاويات", "شحنه", "شحنات", "تحميل", "كونتينر", "خطط التحميل"], weight: 4 },
  { intent: "attendance", words: ["حضور", "انصراف", "بصمه", "بصمة", "مين حضر", "مين غايب", "الحضور النهارده", "الغياب"], weight: 6 },
  { intent: "leaves", words: ["اجازه", "اجازات", "اذن", "اذونات", "مغادره"], weight: 5 },
  { intent: "tasks", words: ["مهام", "مهمه", "تكليفات", "التاسكات"], weight: 5 },
  { intent: "hr_summary", words: ["موظفين", "موظفينك", "الموظفين", "الموارد البشريه", "hr", "القوى العامله"], weight: 5 },
  { intent: "treasury", words: ["خزينه", "الخزينه", "كاش", "سيوله", "وارد الخزينه", "pos"], weight: 5 },
  { intent: "sales_summary", words: ["مبيعات", "فواتير بيع", "ايرادات", "حجم البيع", "دخل البيع"], weight: 2 },
  { intent: "profit_summary", words: ["ربح", "ارباح", "خساره", "هامش", "مكسب", "صافي الربح"], weight: 2 },
  { intent: "overview", words: ["ملخص", "نظره عامه", "الوضع", "احوال", "الشركه", "عامل ايه", "ماشي ازاي", "تقرير عام"], weight: 3 },
];

export function parseHorizon(question: string): number {
  const q = normalizeAr(question);
  const m = q.match(/([0-9٠-٩]+)\s*(شهر|شهور|اشهر)/);
  if (m) {
    const raw = m[1].replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    const n = Number(raw);
    if (n >= 1 && n <= 18) return n;
  }
  if (q.includes("سنه") || q.includes("عام")) return 12;
  if (q.includes("ربع")) return 3;
  return 3;
}

export function detectIntent(question: string): { intent: AnswerIntent; confidence: number } {
  const q = normalizeAr(question);

  const learned = learnedRoute(q);
  if (learned) return { intent: learned as AnswerIntent, confidence: 95 };

  const trained = matchTrainingQuestion(q);
  if (trained) return trained;

  const modeled = classifyCompanyIntent(q);
  if (modeled) return modeled;

  const forecast = hasAny(q, FORECAST_HINTS);
  const profit = hasAny(q, PROFIT_HINTS);
  const sales = hasAny(q, SALES_HINTS);

  if (forecast && profit) return { intent: "forecast_profit", confidence: 92 };
  if (forecast && sales) return { intent: "forecast_sales", confidence: 92 };
  if (forecast) return { intent: "forecast_sales", confidence: 84 };

  const bestish = hasAny(q, ["افضل", "احسن", "اكتر", "اعلي", "توب", "اكبر"]);
  const worstish = hasAny(q, ["اقل", "اضعف", "اسوا", "راكد", "ماتبيع", "مش بتتباع"]);
  if (bestish && hasAny(q, ["عميل", "عملاء", "كلاينت"])) return { intent: "top_customers", confidence: 88 };
  if (bestish && hasAny(q, ["مورد", "موردين"])) return { intent: "supplier_summary", confidence: 86 };
  if (bestish && hasAny(q, ["منتج", "منتجات", "صنف", "اصناف", "مبيع"])) return { intent: "top_products", confidence: 90 };
  if (worstish && hasAny(q, ["منتج", "منتجات", "صنف", "اصناف", "مبيع", "مخزون"])) {
    return { intent: q.includes("راكد") ? "dead_stock" : "worst_products", confidence: 88 };
  }

  const scores = new Map<AnswerIntent, number>();
  for (const bag of BAGS) {
    const hits = countHits(q, bag.words);
    if (!hits) continue;
    scores.set(bag.intent, (scores.get(bag.intent) ?? 0) + hits * bag.weight);
  }

  let best: { intent: AnswerIntent; score: number } = { intent: "unknown", score: 0 };
  for (const [intent, score] of scores) {
    if (score > best.score) best = { intent, score };
  }

  if (best.intent === "unknown") return { intent: "unknown", confidence: 28 };
  return { intent: best.intent, confidence: Math.min(96, 50 + best.score * 6) };
}

function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function ensureSeries(history: Array<{ month: string; value: number }>, fallback: number) {
  if (history.length) return history;
  if (fallback !== 0) return [{ month: currentMonthKey(), value: fallback }];
  return [];
}

type EntityHit =
  | { kind: "product"; row: ProductFact }
  | { kind: "customer"; row: PartyFact }
  | { kind: "supplier"; row: PartyFact }
  | { kind: "employee"; row: SystemSnapshot["employees"][number] }
  | { kind: "invoice"; row: SystemSnapshot["sales"][number] };

function findEntity(question: string, snap: SystemSnapshot): EntityHit | null {
  const q = normalizeAr(question);
  if (q.length < 2) return null;
  const scoreName = (name: string) => {
    const n = normalizeAr(name);
    if (!n || n.length < 2) return 0;
    if (q.includes(n)) return n.length + 2;
    const parts = n.split(/\s+/).filter((w) => w.length > 2);
    return parts.filter((w) => q.includes(w)).length * 4;
  };
  let best: { hit: EntityHit; score: number } | null = null;
  const consider = (score: number, hit: EntityHit) => {
    if (score < 4) return;
    if (!best || score > best.score) best = { hit, score };
  };
  for (const p of snap.products) consider(scoreName(p.name) || (p.sku && q.includes(normalizeAr(p.sku)) ? 8 : 0), {
    kind: "product",
    row: p,
  });
  for (const c of snap.customers) consider(scoreName(c.name), { kind: "customer", row: c });
  for (const s of snap.suppliers) consider(scoreName(s.name), { kind: "supplier", row: s });
  for (const e of snap.employees) {
    consider(scoreName(e.name) || (e.id && q.includes(normalizeAr(e.id)) ? 8 : 0), { kind: "employee", row: e });
  }
  for (const inv of snap.sales) {
    const id = normalizeAr(inv.id);
    if (id && q.includes(id)) consider(12, { kind: "invoice", row: inv });
  }
  return best?.hit ?? null;
}

const SEARCH_STOP = new Set([
  "ايه",
  "اي",
  "كام",
  "فين",
  "عن",
  "من",
  "في",
  "علي",
  "الي",
  "هل",
  "عايز",
  "عاوز",
  "قولي",
  "قلي",
  "عايزه",
  "بيانات",
  "معلومه",
  "معلومات",
  "السيستم",
  "سيستم",
  "النظام",
]);

function retrieveFacts(question: string, snap: SystemSnapshot): Array<{ line: string; source: string }> {
  const q = normalizeAr(question);
  const tokens = q.split(/\s+/).filter((w) => w.length >= 2 && !SEARCH_STOP.has(w));
  if (!tokens.length) return [];
  const hits: Array<{ line: string; source: string; score: number }> = [];
  const add = (text: string, source: string) => {
    const n = normalizeAr(text);
    const score = tokens.reduce((a, t) => a + (n.includes(t) ? t.length : 0), 0);
    if (score >= 4) hits.push({ line: text, source, score });
  };
  add(
    `${snap.companyName}: مبيعات ${EGP(snap.totals.salesTotal)} · ربح ${EGP(snap.totals.grossProfit)} · مخزون ${EGP(snap.totals.stockValue)}`,
    "ملخص الشركة",
  );
  for (const p of snap.products.slice(0, 80)) {
    add(`منتج «${p.name}» (${p.sku}): مبيع ${NUM(p.qtySold)} · إيراد ${EGP(p.revenue)} · رصيد ${NUM(p.stockQty)}`, "المنتجات");
  }
  for (const c of snap.customers.slice(0, 40)) {
    add(`عميل «${c.name}»: فواتير ${NUM(c.invoices)} · إجمالي ${EGP(c.total)} · متبقي ${EGP(c.due)}`, "العملاء");
  }
  for (const s of snap.suppliers.slice(0, 40)) {
    add(`مورد «${s.name}»: فواتير ${NUM(s.invoices)} · إجمالي ${EGP(s.total)} · متبقي ${EGP(s.due)}`, "الموردين");
  }
  for (const e of snap.employees ?? []) {
    add(`موظف «${e.name}» (${e.id}): ${e.position} · ${e.department} · الحالة ${e.status || "—"}`, "الموظفين");
  }
  for (const a of snap.attendanceToday ?? []) {
    add(`حضور اليوم «${a.name}»: دخول ${a.checkIn || "—"} · خروج ${a.checkOut || "—"} · ${a.location || a.status}`, "الحضور");
  }
  for (const t of snap.tasks ?? []) {
    add(`مهمة «${t.title}» (${t.id}): ${t.assigneeName || "بدون مسؤول"} · ${t.status} · استحقاق ${t.dueDate || "—"}`, "المهام");
  }
  for (const l of (snap.leaves ?? []).slice(0, 20)) {
    add(`إجازة «${l.employeeName}»: ${l.type} من ${l.from} إلى ${l.to} · ${l.status}`, "الإجازات");
  }
  for (const inv of snap.sales.slice(-30)) {
    add(`فاتورة بيع ${inv.id} · ${inv.customer} · ${EGP(inv.total)} · ${inv.date} · متبقي ${EGP(inv.due)}`, "فواتير البيع");
  }
  hits.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const out: Array<{ line: string; source: string }> = [];
  for (const h of hits) {
    if (seen.has(h.line)) continue;
    seen.add(h.line);
    out.push({ line: h.line, source: h.source });
    if (out.length >= 8) break;
  }
  return out;
}

/* ============================== الأدوات ============================== */

function seriesChart(
  title: string,
  history: Array<{ month: string; value: number }>,
  forecast?: Array<{ month: string; value: number }>
): ChartSpec {
  const data: Array<Record<string, string | number>> = history.map((p) => ({
    month: monthLabelAr(p.month),
    فعلي: Math.round(p.value),
  }));
  if (forecast?.length) {
    for (const p of forecast) {
      data.push({ month: monthLabelAr(p.month), متوقع: Math.round(p.value) });
    }
  }
  return {
    kind: "line",
    title,
    series: forecast?.length
      ? [
          { name: "فعلي", key: "فعلي" },
          { name: "متوقع", key: "متوقع" },
        ]
      : [{ name: "فعلي", key: "فعلي" }],
    data,
  };
}

function productsTable(title: string, rows: ProductFact[]): TableSpec {
  return {
    title,
    columns: ["المنتج", "SKU", "الكمية المبيعة", "الإيراد", "التكلفة", "الربح", "الهامش", "الرصيد"],
    rows: rows.map((p) => [
      p.name,
      p.sku,
      NUM(p.qtySold),
      EGP(p.revenue),
      EGP(p.cost),
      EGP(p.profit),
      p.revenue > 0 ? PCT((p.profit / p.revenue) * 100) : "—",
      NUM(p.stockQty),
    ]),
  };
}

function partyTable(title: string, rows: PartyFact[], nameLabel: string): TableSpec {
  return {
    title,
    columns: [nameLabel, "عدد الفواتير", "الإجمالي", "المسدد", "المتبقي", "آخر تعامل"],
    rows: rows.map((c) => [
      c.name,
      NUM(c.invoices),
      EGP(c.total),
      EGP(c.paid),
      EGP(c.due),
      c.lastDate ? new Date(c.lastDate).toLocaleDateString("ar-EG") : "—",
    ]),
  };
}

/* ============================== المجيب ============================== */

export function answerQuestion(question: string, snapshot?: SystemSnapshot): Answer {
  const snap = snapshot ?? buildSystemSnapshot();
  const horizon = parseHorizon(question);
  const entity = findEntity(question, snap);
  let { intent, confidence } = detectIntent(question);
  if (intent === "unknown" && entity) {
    intent =
      entity.kind === "product"
        ? "lookup_product"
        : entity.kind === "customer"
          ? "lookup_customer"
          : entity.kind === "supplier"
            ? "lookup_supplier"
            : entity.kind === "employee"
              ? "lookup_employee"
              : "lookup_invoice";
    confidence = 82;
  }
  const t = snap.totals;
  const salesHistory = ensureSeries(snap.monthly.sales, t.salesTotal);
  const profitHistory = ensureSeries(snap.monthly.profit, t.grossProfit);
  const purchaseHistory = ensureSeries(snap.monthly.purchases, t.purchasesTotal);
  const noData =
    t.salesCount === 0 &&
    t.purchasesCount === 0 &&
    t.productCount === 0 &&
    (snap.products?.length ?? 0) === 0 &&
    (snap.customers?.length ?? 0) === 0 &&
    (snap.employees?.length ?? 0) === 0 &&
    (snap.tasks?.length ?? 0) === 0;

  if (noData) {
    return {
      intent: "overview",
      text: "مفيش بيانات في السيستم لحد الآن — لا فواتير بيع ولا شراء ولا منتجات. أول ما تدخل بيانات، هحلّلها فوراً وأجاوبك بأرقام حقيقية.",
      confidence: 90,
      sources: ["المبيعات", "المشتريات", "المنتجات"],
    };
  }

  switch (intent) {
    case "sales_summary": {
      const f = forecastSeries(salesHistory, 1);
      const lastMonth = salesHistory[salesHistory.length - 1];
      return {
        intent,
        text: `إجمالي المبيعات ${EGP(t.salesTotal)} من ${NUM(t.salesCount)} فاتورة، منها محصّل ${EGP(
          t.salesPaid
        )} ومتبقي على العملاء ${EGP(t.receivable)}.`,
        bullets: [
          lastMonth ? `آخر شهر (${monthLabelAr(lastMonth.month)}): ${EGP(lastMonth.value)}` : "",
          `متوسط الفاتورة: ${EGP(t.salesCount ? t.salesTotal / t.salesCount : 0)}`,
          `الربح الإجمالي: ${EGP(t.grossProfit)} بهامش ${PCT(t.grossMarginPct)}`,
          f.points.length
            ? `توقع الشهر القادم: ${EGP(f.points[0].value)} (بين ${EGP(f.points[0].low)} و${EGP(
                f.points[0].high
              )}) — ثقة ${f.confidence}%`
            : "",
        ].filter(Boolean),
        chart: seriesChart("المبيعات الشهرية", salesHistory, f.points),
        followUps: ["إيه أفضل المنتجات مبيعاً؟", "توقع مبيعات 3 شهور", "مين أكبر العملاء؟"],
        confidence,
        sources: ["فواتير البيع"],
      };
    }

    case "profit_summary": {
      const best = [...snap.products].sort((a, b) => b.profit - a.profit).slice(0, 5);
      const loss = snap.products.filter((p) => p.profit < 0).sort((a, b) => a.profit - b.profit);
      return {
        intent,
        text: `الربح الإجمالي ${EGP(t.grossProfit)} من مبيعات ${EGP(t.salesTotal)} — هامش ${PCT(
          t.grossMarginPct
        )}.`,
        bullets: [
          `المشتريات: ${EGP(t.purchasesTotal)} · المطلوب للموردين: ${EGP(t.payable)}`,
          `مرتجعات البيع: ${EGP(t.salesReturns)} · مرتجعات الشراء: ${EGP(t.purchaseReturns)}`,
          loss.length
            ? `${NUM(loss.length)} صنف بيبيع بأقل من تكلفته — أكبرها «${loss[0].name}» بخسارة ${EGP(
                Math.abs(loss[0].profit)
              )}`
            : "مفيش صنف بيبيع تحت التكلفة.",
        ],
        chart: seriesChart("الربح الشهري", profitHistory),
        table: productsTable("أعلى 5 أصناف ربحاً", best),
        followUps: ["توقع الأرباح للشهور القادمة", "إيه الأصناف الخسرانة؟"],
        confidence,
        sources: ["فواتير البيع", "أسعار الشراء", "المرتجعات"],
      };
    }

    case "forecast_sales": {
      const f = forecastSeries(salesHistory, horizon);
      if (!f.points.length) {
        return {
          intent,
          text: "لسه مفيش فواتير بيع بتاريخ أقدر أبني عليها توقع. أول فاتورة هتخش، أحسب لك الشهر الجاي فوراً.",
          confidence,
          sources: ["فواتير البيع"],
        };
      }
      return {
        intent,
        text: `بنيت توقع المبيعات لـ ${NUM(horizon)} شهر من بيانات النظام: ${f.points
          .map((p) => `${monthLabelAr(p.month)} حوالي ${EGP(p.value)}`)
          .join("، ")}. الطريقة: ${f.methodLabel}، وثقة الحساب ${f.confidence}%.`,
        bullets: [
          `الاتجاه: ${f.slope >= 0 ? "صاعد" : "هابط"} بمعدل ${EGP(Math.abs(f.slope))} شهرياً (${PCT(
            Math.abs(f.growthPct)
          )})`,
          `فاصل التوقع للشهر الأول: من ${EGP(f.points[0].low)} إلى ${EGP(f.points[0].high)}`,
          ...f.notes,
        ],
        chart: seriesChart("المبيعات: فعلي مقابل متوقع", f.history, f.points),
        followUps: ["توقع الأرباح", "إيه الشهور الشاذة؟"],
        confidence,
        sources: ["فواتير البيع"],
      };
    }

    case "forecast_profit": {
      const p = projectProfit({
        monthlySales: salesHistory,
        monthlyPurchases: purchaseHistory,
        monthlyProfit: profitHistory,
        horizon,
      });
      if (!p.months.length) {
        return {
          intent,
          text: "لسه مفيش حركة بيع أو ربح أقدر أبني عليها توقع. أول ما تتسجل فواتير، أحسب لك المكسب أو الخسارة المتوقعة.",
          confidence,
          sources: ["فواتير البيع", "فواتير الشراء"],
        };
      }
      return {
        intent,
        text: `توقع الأرباح لـ ${NUM(horizon)} شهر: ${p.months
          .map((m) => `${monthLabelAr(m.month)} ${EGP(m.profit)} بهامش ${PCT(m.marginPct)}`)
          .join("، ")}.`,
        bullets: [p.breakevenNote, `ثقة توقع الربح ${p.profitForecast.confidence}%`, ...p.profitForecast.notes],
        chart: seriesChart("الربح: فعلي مقابل متوقع", p.profitForecast.history, p.profitForecast.points),
        table: {
          title: "تفصيل التوقع",
          columns: ["الشهر", "المبيعات المتوقعة", "المشتريات المتوقعة", "الربح المتوقع", "الهامش"],
          rows: p.months.map((m) => [
            monthLabelAr(m.month),
            EGP(m.sales),
            EGP(m.purchases),
            EGP(m.profit),
            PCT(m.marginPct),
          ]),
        },
        followUps: ["توقع المبيعات", "إيه الأصناف الأكثر ربحاً؟"],
        confidence,
        sources: ["فواتير البيع", "فواتير الشراء"],
      };
    }

    case "top_products": {
      const rows = snap.products.filter((p) => p.qtySold > 0).slice(0, 10);
      if (!rows.length) {
        return {
          intent,
          text: "مفيش أصناف مبيعة لحد الآن — الفواتير المسجّلة مفيهاش أصناف بتفاصيل.",
          confidence,
          sources: ["فواتير البيع"],
        };
      }
      return {
        intent,
        text: `أفضل صنف مبيعاً «${rows[0].name}» بإيراد ${EGP(rows[0].revenue)} من ${NUM(
          rows[0].qtySold
        )} وحدة وربح ${EGP(rows[0].profit)}.`,
        bullets: rows
          .slice(0, 5)
          .map((p, i) => `${i + 1}. ${p.name} — ${EGP(p.revenue)} · ربح ${EGP(p.profit)}`),
        chart: {
          kind: "bar",
          title: "أعلى 10 أصناف إيراداً",
          series: [{ name: "الإيراد", key: "الإيراد" }],
          data: rows.map((p) => ({ month: p.name, الإيراد: Math.round(p.revenue) })),
        },
        table: productsTable("تفصيل أعلى الأصناف", rows),
        followUps: ["إيه الأصناف الراكدة؟", "إيه أقل الأصناف مبيعاً؟"],
        confidence,
        sources: ["فواتير البيع", "المنتجات"],
      };
    }

    case "worst_products": {
      const rows = snap.products
        .filter((p) => p.stockQty > 0 || p.qtySold > 0)
        .sort((a, b) => a.revenue - b.revenue)
        .slice(0, 10);
      return {
        intent,
        text: rows.length
          ? `أقل الأصناف حركة: «${rows[0].name}» بإيراد ${EGP(rows[0].revenue)} ورصيد ${NUM(
              rows[0].stockQty
            )} وحدة.`
          : "مفيش بيانات كافية لتحديد الأصناف الضعيفة.",
        table: productsTable("الأصناف الأقل حركة", rows),
        followUps: ["إيه المخزون الراكد؟", "إيه أفضل المنتجات؟"],
        confidence,
        sources: ["فواتير البيع", "المخزون"],
      };
    }

    case "top_customers": {
      const rows = snap.customers.slice(0, 10);
      return {
        intent,
        text: rows.length
          ? `أكبر عميل «${rows[0].name}» بإجمالي ${EGP(rows[0].total)} من ${NUM(
              rows[0].invoices
            )} فاتورة، متبقي عليه ${EGP(rows[0].due)}.`
          : "مفيش عملاء بفواتير لحد الآن.",
        bullets: rows.slice(0, 5).map((c, i) => `${i + 1}. ${c.name} — ${EGP(c.total)}`),
        table: partyTable("أكبر العملاء", rows, "العميل"),
        followUps: ["مين عليه مديونية؟", "إيه إجمالي المبيعات؟"],
        confidence,
        sources: ["فواتير البيع", "العملاء"],
      };
    }

    case "receivables": {
      const rows = snap.customers.filter((c) => c.due > 0).sort((a, b) => b.due - a.due);
      return {
        intent,
        text: `إجمالي المستحق على العملاء ${EGP(t.receivable)} موزّع على ${NUM(rows.length)} عميل.`,
        bullets: rows.slice(0, 5).map((c) => `${c.name}: ${EGP(c.due)}`),
        table: partyTable("مديونيات العملاء", rows.slice(0, 20), "العميل"),
        followUps: ["إيه المطلوب للموردين؟", "إيه إجمالي التحصيل؟"],
        confidence,
        sources: ["فواتير البيع", "المدفوعات"],
      };
    }

    case "payables": {
      const rows = snap.suppliers.filter((s) => s.due > 0).sort((a, b) => b.due - a.due);
      return {
        intent,
        text: `إجمالي المطلوب للموردين ${EGP(t.payable)} على ${NUM(rows.length)} مورد.`,
        bullets: rows.slice(0, 5).map((s) => `${s.name}: ${EGP(s.due)}`),
        table: partyTable("مستحقات الموردين", rows.slice(0, 20), "المورد"),
        followUps: ["إيه مديونيات العملاء؟", "إيه إجمالي المشتريات؟"],
        confidence,
        sources: ["فواتير الشراء", "المدفوعات"],
      };
    }

    case "inventory": {
      const top = [...snap.products].sort((a, b) => b.stockValue - a.stockValue).slice(0, 10);
      return {
        intent,
        text: `المخزون ${NUM(t.stockQty)} وحدة بقيمة تقديرية ${EGP(t.stockValue)} على ${NUM(
          t.productCount
        )} منتج.`,
        bullets: [
          `${NUM(snap.lowStock.length)} صنف عند أو تحت حد الطلب`,
          `${NUM(snap.deadStock.length)} صنف راكد (رصيد بدون أي بيع)`,
        ],
        table: {
          title: "أعلى الأصناف قيمة مخزنية",
          columns: ["المنتج", "SKU", "الرصيد", "قيمة المخزون", "الكمية المبيعة"],
          rows: top.map((p) => [p.name, p.sku, NUM(p.stockQty), EGP(p.stockValue), NUM(p.qtySold)]),
        },
        followUps: ["إيه الأصناف الناقصة؟", "إيه المخزون الراكد؟"],
        confidence,
        sources: ["المخزون", "المنتجات", "أسعار الشراء"],
      };
    }

    case "low_stock": {
      return {
        intent,
        text: snap.lowStock.length
          ? `${NUM(snap.lowStock.length)} صنف وصل حد الطلب أو أقل — محتاج شراء.`
          : "مفيش أصناف تحت حد الطلب حالياً.",
        table: snap.lowStock.length
          ? {
              title: "أصناف تحتاج إعادة طلب",
              columns: ["المنتج", "SKU", "الرصيد", "حد الطلب", "النقص"],
              rows: snap.lowStock.map((r) => [
                r.name,
                r.sku,
                NUM(r.qty),
                NUM(r.minQty),
                NUM(Math.max(0, r.minQty - r.qty)),
              ]),
            }
          : undefined,
        followUps: ["إيه قيمة المخزون؟", "إيه أفضل المنتجات مبيعاً؟"],
        confidence,
        sources: ["المخزون", "حدود الطلب"],
      };
    }

    case "dead_stock": {
      const total = snap.deadStock.reduce((a, r) => a + r.stockValue, 0);
      return {
        intent,
        text: snap.deadStock.length
          ? `${NUM(snap.deadStock.length)} صنف راكد بقيمة ${EGP(total)} — رصيد موجود بدون أي بيع.`
          : "مفيش مخزون راكد — كل الأصناف اللي عندها رصيد عليها حركة بيع.",
        table: snap.deadStock.length
          ? {
              title: "المخزون الراكد",
              columns: ["المنتج", "SKU", "الرصيد", "القيمة"],
              rows: snap.deadStock.map((r) => [r.name, r.sku, NUM(r.qty), EGP(r.stockValue)]),
            }
          : undefined,
        followUps: ["إيه أفضل المنتجات؟", "إيه قيمة المخزون؟"],
        confidence,
        sources: ["المخزون", "فواتير البيع"],
      };
    }

    case "purchases_summary": {
      const f = forecastSeries(purchaseHistory, 1);
      const imports = snap.purchases.filter((p) => p.isImport);
      return {
        intent,
        text: `إجمالي المشتريات ${EGP(t.purchasesTotal)} من ${NUM(t.purchasesCount)} فاتورة، المطلوب للموردين ${EGP(
          t.payable
        )}.`,
        bullets: [
          `فواتير استيراد: ${NUM(imports.length)} بإجمالي ${EGP(
            imports.reduce((a, p) => a + p.total, 0)
          )}`,
          f.points.length ? `توقع الشهر القادم: ${EGP(f.points[0].value)}` : "",
        ].filter(Boolean),
        chart: seriesChart("المشتريات الشهرية", purchaseHistory, f.points),
        followUps: ["مين أكبر الموردين؟", "إيه المطلوب للموردين؟"],
        confidence,
        sources: ["فواتير الشراء"],
      };
    }

    case "supplier_summary": {
      const rows = snap.suppliers.slice(0, 10);
      return {
        intent,
        text: rows.length
          ? `أكبر مورد «${rows[0].name}» بإجمالي ${EGP(rows[0].total)} من ${NUM(rows[0].invoices)} فاتورة.`
          : "مفيش موردين بفواتير لحد الآن.",
        table: partyTable("أكبر الموردين", rows, "المورد"),
        followUps: ["إيه المطلوب للموردين؟", "إيه إجمالي المشتريات؟"],
        confidence,
        sources: ["فواتير الشراء", "الموردين"],
      };
    }

    case "returns": {
      const returns = snap.sales.filter((s) => s.isReturn);
      const ratio = t.salesTotal > 0 ? (t.salesReturns / t.salesTotal) * 100 : 0;
      return {
        intent,
        text: `مرتجعات البيع ${EGP(t.salesReturns)} (${PCT(ratio)} من المبيعات) — ${NUM(
          returns.length
        )} فاتورة مرتجع. مرتجعات الشراء ${EGP(t.purchaseReturns)}.`,
        chart: seriesChart("المرتجعات الشهرية", snap.monthly.returns),
        followUps: ["إيه إجمالي المبيعات؟", "إيه الأصناف الأكثر مرتجعاً؟"],
        confidence,
        sources: ["المرتجعات", "فواتير البيع"],
      };
    }

    case "anomalies": {
      const salesAnom = detectAnomalies(snap.monthly.sales);
      const profitAnom = detectAnomalies(snap.monthly.profit);
      const all = [
        ...salesAnom.map((a) => ({ ...a, metric: "المبيعات" })),
        ...profitAnom.map((a) => ({ ...a, metric: "الربح" })),
      ];
      return {
        intent,
        text: all.length
          ? `لقيت ${NUM(all.length)} شهر خارج المعتاد.`
          : "كل الشهور داخل النطاق الطبيعي — مفيش طفرات ولا هبوط مفاجئ.",
        bullets: all.map(
          (a) =>
            `${a.metric} في ${monthLabelAr(a.month)}: ${EGP(a.value)} — ${
              a.kind === "spike" ? "أعلى" : "أقل"
            } من المتوسط بنسبة ${PCT(Math.abs(a.deviationPct))}`
        ),
        chart: seriesChart("المبيعات الشهرية", salesHistory),
        followUps: ["توقع المبيعات", "إيه الربح الإجمالي؟"],
        confidence,
        sources: ["فواتير البيع", "الربح المحسوب"],
      };
    }

    case "containers": {
      return {
        intent,
        text: `عندك ${NUM(t.shipmentCount)} شحنة و${NUM(
          t.planCount
        )} خطة تحميل محفوظة. لتفاصيل التحميل والحاويات والخطة ثلاثية الأبعاد، استخدم «مساعد تحميل الحاويات» جوّه مودويول تحسين تحميل الحاويات — هو متوصّل بمحرك التحميل مباشرة.`,
        bullets: [
          `منتجات بأبعاد شحن مضبوطة: ${NUM(
            snap.products.filter((p) => p.hasShippingDims).length
          )} من ${NUM(t.productCount)}`,
        ],
        followUps: ["إيه قيمة المخزون؟", "إيه إجمالي المشتريات؟"],
        confidence,
        sources: ["شحنات التحميل", "خطط التحميل"],
      };
    }

    case "lookup_product": {
      const p = entity?.kind === "product" ? entity.row : snap.products[0];
      if (!p) {
        return { intent, text: "مفيش منتج مطابق للسؤال في الكتالوج.", confidence, sources: ["المنتجات"] };
      }
      return {
        intent,
        text: `المنتج «${p.name}» (${p.sku}): اتباع منه ${NUM(p.qtySold)} وحدة بإيراد ${EGP(
          p.revenue
        )} وربح ${EGP(p.profit)}، والرصيد الحالي ${NUM(p.stockQty)} بقيمة ${EGP(p.stockValue)}.`,
        bullets: [
          `سعر البيع المسجّل: ${EGP(p.salePrice)} · آخر تكلفة: ${EGP(p.purchasePrice)}`,
          p.qtyPurchased ? `كمية مشتراة: ${NUM(p.qtyPurchased)}` : "",
          p.categoryPath ? `التصنيف: ${p.categoryPath}` : "",
        ].filter(Boolean),
        table: productsTable("بيانات المنتج", [p]),
        followUps: ["توقع المبيعات", "إيه المخزون الراكد؟"],
        confidence,
        sources: ["المنتجات", "فواتير البيع", "المخزون"],
      };
    }

    case "lookup_customer": {
      const c = entity?.kind === "customer" ? entity.row : snap.customers[0];
      if (!c) {
        return { intent, text: "مفيش عميل مطابق للسؤال.", confidence, sources: ["العملاء"] };
      }
      return {
        intent,
        text: `العميل «${c.name}»: ${NUM(c.invoices)} فاتورة بإجمالي ${EGP(c.total)}، مسدد ${EGP(
          c.paid
        )} والمتبقي عليه ${EGP(c.due)}.`,
        table: partyTable("حركة العميل", [c], "العميل"),
        followUps: ["مين عليه مديونية؟", "إيه إجمالي المبيعات؟"],
        confidence,
        sources: ["فواتير البيع", "العملاء"],
      };
    }

    case "lookup_supplier": {
      const s = entity?.kind === "supplier" ? entity.row : snap.suppliers[0];
      if (!s) {
        return { intent, text: "مفيش مورد مطابق للسؤال.", confidence, sources: ["الموردين"] };
      }
      return {
        intent,
        text: `المورد «${s.name}»: ${NUM(s.invoices)} فاتورة بإجمالي ${EGP(s.total)}، مسدد ${EGP(
          s.paid
        )} والمتبقي له ${EGP(s.due)}.`,
        table: partyTable("حركة المورد", [s], "المورد"),
        followUps: ["إيه المطلوب للموردين؟", "إيه إجمالي المشتريات؟"],
        confidence,
        sources: ["فواتير الشراء", "الموردين"],
      };
    }

    case "lookup_employee": {
      const e = entity?.kind === "employee" ? entity.row : snap.employees[0];
      if (!e) return { intent, text: "مفيش موظف مطابق للسؤال.", confidence, sources: ["الموظفين"] };
      const att = snap.attendanceToday.find((a) => a.employeeId === e.id || a.name === e.name);
      return {
        intent,
        text: `الموظف «${e.name}» (${e.id}): ${e.position || "بدون مسمى"} في ${e.department || "بدون قسم"} — الحالة ${e.status || "—"}.`,
        bullets: [
          e.phone ? `الهاتف: ${e.phone}` : "",
          e.salary ? `الراتب المسجّل: ${e.salary}` : "",
          att
            ? `حضور اليوم: دخول ${att.checkIn || "—"} · خروج ${att.checkOut || "—"}`
            : "مفيش بصمة مسجّلة لليوم ده.",
        ].filter(Boolean),
        followUps: ["مين حضر النهاردة؟", "إيه ملخص الموظفين؟"],
        confidence,
        sources: ["الموظفين", "الحضور"],
      };
    }

    case "lookup_invoice": {
      const inv = entity?.kind === "invoice" ? entity.row : snap.sales[0];
      if (!inv) return { intent, text: "مفيش فاتورة مطابقة.", confidence, sources: ["فواتير البيع"] };
      return {
        intent,
        text: `فاتورة ${inv.id} للعميل «${inv.customer}» بتاريخ ${inv.date}: الإجمالي ${EGP(inv.total)}، المسدد ${EGP(inv.paid)} والمتبقي ${EGP(inv.due)}.`,
        bullets: [
          `الحالة: ${inv.status || "—"} · ${inv.isReturn ? "مرتجع" : "بيع"}`,
          `عدد الأصناف: ${NUM(inv.itemCount)} · الربح المحسوب: ${EGP(inv.profit)}`,
        ],
        table: inv.lines.length
          ? {
              title: "بنود الفاتورة",
              columns: ["الصنف", "SKU", "الكمية", "الإجمالي"],
              rows: inv.lines.slice(0, 20).map((l) => [l.name, l.sku, NUM(l.qty), EGP(l.total)]),
            }
          : undefined,
        followUps: ["مين عليه مديونية؟", "إيه إجمالي المبيعات؟"],
        confidence,
        sources: ["فواتير البيع"],
      };
    }

    case "hr_summary": {
      const active = snap.employees.filter((e) => !e.status || e.status === "active").length;
      return {
        intent,
        text: `عدد الموظفين ${NUM(snap.employees.length)} (نشط ${NUM(active)}). حضور اليوم ${NUM(snap.attendanceToday.length)} · إجازات مسجّلة ${NUM(snap.leaves.length)} · مهام ${NUM(snap.tasks.length)}.`,
        table: snap.employees.length
          ? {
              title: "الموظفون",
              columns: ["الاسم", "الكود", "القسم", "المسمى", "الحالة"],
              rows: snap.employees.slice(0, 20).map((e) => [e.name, e.id, e.department, e.position, e.status || "—"]),
            }
          : undefined,
        followUps: ["مين حضر النهاردة؟", "إيه الإجازات؟"],
        confidence,
        sources: ["الموظفين", "الحضور", "الإجازات", "المهام"],
      };
    }

    case "attendance": {
      const present = snap.attendanceToday.filter((a) => a.checkIn && a.checkIn !== "-");
      const out = present.filter((a) => a.checkOut && a.checkOut !== "-");
      return {
        intent,
        text: snap.attendanceToday.length
          ? `حضور اليوم ${NUM(present.length)} من أصل ${NUM(snap.employees.length || snap.attendanceToday.length)} · انصرف ${NUM(out.length)}.`
          : "مفيش سجلات حضور لليوم ده.",
        table: snap.attendanceToday.length
          ? {
              title: "حضور اليوم",
              columns: ["الموظف", "دخول", "خروج", "المكان"],
              rows: snap.attendanceToday.map((a) => [a.name, a.checkIn || "—", a.checkOut || "—", a.location || "—"]),
            }
          : undefined,
        followUps: ["إيه ملخص الموظفين؟", "مين في إجازة؟"],
        confidence,
        sources: ["الحضور"],
      };
    }

    case "leaves": {
      const pending = snap.leaves.filter((l) => l.status === "pending");
      return {
        intent,
        text: snap.leaves.length
          ? `مسجّل ${NUM(snap.leaves.length)} طلب إجازة/إذن، منها ${NUM(pending.length)} قيد الموافقة.`
          : "مفيش إجازات مسجّلة.",
        table: snap.leaves.length
          ? {
              title: "الإجازات",
              columns: ["الموظف", "النوع", "من", "إلى", "الأيام", "الحالة"],
              rows: snap.leaves.slice(0, 20).map((l) => [l.employeeName, l.type, l.from, l.to, NUM(l.days), l.status]),
            }
          : undefined,
        followUps: ["إيه ملخص الموظفين؟", "مين حضر النهاردة؟"],
        confidence,
        sources: ["الإجازات"],
      };
    }

    case "tasks": {
      const open = snap.tasks.filter((t) => t.status !== "completed");
      return {
        intent,
        text: snap.tasks.length
          ? `${NUM(snap.tasks.length)} مهمة، منها ${NUM(open.length)} لسه مفتوحة.`
          : "مفيش مهام مسجّلة.",
        table: snap.tasks.length
          ? {
              title: "المهام",
              columns: ["الكود", "العنوان", "المسؤول", "الحالة", "الاستحقاق"],
              rows: snap.tasks.slice(0, 20).map((t) => [t.id, t.title, t.assigneeName || "—", t.status, t.dueDate || "—"]),
            }
          : undefined,
        followUps: ["إيه ملخص الموظفين؟", "إيه ملخص الشركة؟"],
        confidence,
        sources: ["المهام"],
      };
    }

    case "treasury": {
      return {
        intent,
        text: `وارد الخزينة ${EGP(snap.treasury.total)} من ${NUM(snap.treasury.count)} حركة. فواتير نقاط البيع ${NUM(snap.posCount)} · تحصيل الفواتير ${EGP(t.collections)}.`,
        bullets: [`المسدد من فواتير البيع: ${EGP(t.salesPaid)} · المتبقي على العملاء: ${EGP(t.receivable)}`],
        followUps: ["مين عليه مديونية؟", "إيه إجمالي المبيعات؟"],
        confidence,
        sources: ["الخزينة", "نقاط البيع", "فواتير البيع"],
      };
    }

    case "help": {
      return {
        intent,
        text: `أنا مساعد ${snap.companyName || "السيستم"} — بقرأ البيانات الفعلية وأجاوب بالأرقام. اسأل بالعامية عن أي حاجة: مبيعات، مخزون، موظفين، حضور، مهام، خزينة.`,
        bullets: [
          "المبيعات والأرباح والمديونيات والعملاء",
          "المخزون والأصناف الناقصة والراكدة",
          "المشتريات والموردين والمرتجعات",
          "الموظفين والحضور اليوم والإجازات والمهام",
          "الخزينة ونقاط البيع والحاويات",
          "توقع المبيعات والأرباح من حركة الفواتير",
        ],
        followUps: ["إيه ملخص الشركة؟", "توقع أرباح 3 شهور", "إيه الأصناف الناقصة؟"],
        confidence: 96,
        sources: ["كل مخازن النظام"],
      };
    }

    case "overview":
    default: {
      if (intent === "unknown") {
        try {
          trainCompanyModel();
        } catch {
          /* الموديل اختياري */
        }
        const modelHits = retrieveCompanyDocs(question);
        const hits = modelHits.length
          ? modelHits.map((h) => ({ line: h.text, source: h.source }))
          : retrieveFacts(question, snap);
        if (hits.length) {
          return {
            intent: "unknown",
            text: `من بيانات «${snap.companyName}» لقيت الآتي بخصوص سؤالك:`,
            bullets: hits.map((h) => h.line),
            followUps: ["إيه ملخص الشركة؟", "مين حضر النهاردة؟", "إيه الأصناف الناقصة؟"],
            confidence: 70,
            sources: [...new Set(hits.map((h) => h.source))],
          };
        }
      }
      const f = forecastSeries(salesHistory, 1);
      const answer: Answer = {
        intent: intent === "unknown" ? "overview" : "overview",
        text:
          intent === "unknown"
            ? `ملخص «${snap.companyName}»: مبيعات ${EGP(t.salesTotal)}، ربح ${EGP(t.grossProfit)}، مخزون ${EGP(
                t.stockValue
              )}، موظفين ${NUM(snap.employees.length)}. اكتب اسم منتج أو عميل أو موظف وأجيبك من البيانات.`
            : `ملخص ${snap.companyName}: مبيعات ${EGP(t.salesTotal)} بربح ${EGP(t.grossProfit)} (هامش ${PCT(
                t.grossMarginPct
              )}).`,
        bullets: [
          `المشتريات ${EGP(t.purchasesTotal)} · المطلوب للموردين ${EGP(t.payable)}`,
          `المستحق على العملاء ${EGP(t.receivable)} · التحصيل ${EGP(t.collections)}`,
          `المخزون ${NUM(t.stockQty)} وحدة بقيمة ${EGP(t.stockValue)}`,
          `${NUM(t.customerCount)} عميل · ${NUM(t.supplierCount)} مورد · ${NUM(t.productCount)} منتج · ${NUM(snap.employees?.length ?? 0)} موظف`,
          f.points.length ? `توقع مبيعات الشهر القادم ${EGP(f.points[0].value)} بثقة ${f.confidence}%` : "",
        ].filter(Boolean),
        chart: seriesChart("المبيعات والربح", salesHistory, f.points),
        followUps: [
          "توقع الأرباح للشهور القادمة",
          "إيه أفضل المنتجات مبيعاً؟",
          "مين عليه مديونية؟",
          "إيه الأصناف الناقصة؟",
        ],
        confidence: intent === "unknown" ? 40 : confidence,
        sources: ["المبيعات", "المشتريات", "المخزون", "العملاء", "الموردين"],
      };
      return answer;
    }
  }
}
