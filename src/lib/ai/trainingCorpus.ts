/**
 * بنك تدريب شات AI السيستم: أكثر من 1000 سؤال عربي (فصحى + عامية مصرية)
 * مربوط بنية التحليل الصحيحة. المطابقة تسبق القواعد العامة، وتصحيح المستخدم يسبق التدريب.
 */
import { normalizeAr } from "@/lib/ai/arabic";
import { questionFingerprint } from "@/lib/ai/learning";
import type { AnswerIntent } from "@/lib/ai/questionEngine";

export type TrainingQuestion = {
  q: string;
  intent: AnswerIntent;
};

const OPENERS = [
  "",
  "ممكن ",
  "قولي ",
  "وريني ",
  "عايز اعرف ",
  "عاوز اعرف ",
  "يا ريت ",
  "لو سمحت ",
  "محتاج ",
  "بسرعة ",
];

const TIMES = [
  "",
  " دلوقتي",
  " النهارده",
  " الشهر ده",
  " السنة دي",
  " من أول السنة",
  " آخر شهر",
  " آخر 3 شهور",
];

const ASK = ["", "؟"];

const CORES: Array<{ intent: AnswerIntent; lines: string[] }> = [
  {
    intent: "sales_summary",
    lines: [
      "كام المبيعات",
      "إيه حجم البيع",
      "المبيعات وصلت كام",
      "بعت بإجمالي كام",
      "إيه إيرادات البيع",
      "فواتير البيع كام",
      "الدخل من البيع قد إيه",
      "ملخص المبيعات",
      "تقرير المبيعات",
      "المبيعات الكلية",
      "حركة البيع",
      "إجمالي فواتير البيع",
      "البيع ماشي إزاي",
      "حققت مبيعات قد إيه",
      "إيه أرقام البيع",
    ],
  },
  {
    intent: "profit_summary",
    lines: [
      "كام الربح",
      "إيه الأرباح",
      "مكسبنا كام",
      "الهامش كام",
      "خسرنا ولا كسبنا",
      "صافي الربح",
      "إيه هامش الربح",
      "ملخص الأرباح",
      "تقرير الأرباح",
      "الربح الإجمالي",
      "المكسب الكلي",
      "الأرباح والخسائر",
      "عامل ربح قد إيه",
      "إيه نتيجة الربح",
      "الشركة كسبانة كام",
    ],
  },
  {
    intent: "forecast_sales",
    lines: [
      "توقع المبيعات",
      "توقع البيع",
      "كام هبيع",
      "هبيع كام",
      "هتبقى المبيعات كام",
      "هتبقى المبيعات كام الشهر الجاي",
      "المبيعات الجاية",
      "توقع مبيعات الشهر القادم",
      "توقع مبيعات 3 شهور",
      "توقع مبيعات 6 شهور",
      "توقع مبيعات السنة الجاية",
      "هبيع قد إيه بعد كده",
      "تنبأ بالمبيعات",
      "المبيعات المتوقعة",
      "forecast المبيعات",
    ],
  },
  {
    intent: "forecast_profit",
    lines: [
      "توقع الأرباح",
      "توقع الربح",
      "هكسب كام",
      "هخسر كام",
      "توقع أرباح 3 شهور",
      "توقع أرباح 6 شهور",
      "الأرباح الجاية",
      "هتبقى الأرباح كام",
      "توقع الخسارة",
      "توقع المكسب الشهر الجاي",
      "هكسب ولا هخسر",
      "تنبأ بالأرباح",
      "الربح المتوقع",
      "توقع هامش الربح",
      "الأرباح المتوقعة",
    ],
  },
  {
    intent: "top_products",
    lines: [
      "إيه أفضل المنتجات مبيعاً",
      "أكتر منتج بيتباع",
      "أحسن الأصناف",
      "توب المنتجات",
      "إيه أكتر صنف مبيع",
      "المنتجات الرابحة",
      "أفضل 10 منتجات",
      "إيه اللي بيتحرك في البيع",
      "أصناف الستار",
      "أعلى المنتجات إيراداً",
      "المنتج البطل",
      "رanking المنتجات",
      "أكثر الأصناف مبيعاً",
      "إيه اللي بيبيع كويس",
      "أقوى المنتجات",
    ],
  },
  {
    intent: "worst_products",
    lines: [
      "أقل المنتجات مبيعاً",
      "أضعف الأصناف",
      "إيه اللي مش بيتباع",
      "المنتجات الضعيفة",
      "أسوأ المبيعات",
      "أصناف مش بتمشي",
      "إيه اللي مات",
      "أقل 10 منتجات",
      "المنتجات الخاسرة",
      "إيه اللي مكسبوش",
      "أضعف حركة بيع",
      "الأصناف اللي تحت",
      "منتجات بطّيئة البيع",
      "إيه اللي مش شغال",
      "أقل الأصناف إيراداً",
    ],
  },
  {
    intent: "top_customers",
    lines: [
      "مين أكبر العملاء",
      "أفضل العملاء",
      "توب العملاء",
      "أكتر عميل بيشتري",
      "كبار العملاء",
      "العملاء المهمين",
      "مين بيشتري أكتر",
      "أعلى العملاء فواتير",
      "عملاء الVIP",
      "ترتيب العملاء",
      "أقوى العملاء",
      "مين عميل السنة",
      "العملاء الكبار",
      "إيه أكبر حساب عميل",
      "الكلام مع مين بيكسب",
    ],
  },
  {
    intent: "receivables",
    lines: [
      "مين عليه مديونية",
      "فلوس ليا عند مين",
      "مستحقات العملاء",
      "المتأخرين في الدفع",
      "إيه حالة التحصيل",
      "كام ليا عند العملاء",
      "مديونيات العملاء",
      "الناس اللي مدينالي",
      "فواتير لسه متحصّلتش",
      "المتأخرات",
      "تحصيل العملاء",
      "الرصيد المستحق على العملاء",
      "مين متأخر",
      "الذمم المدينة",
      "عايز فلوس العملاء",
    ],
  },
  {
    intent: "payables",
    lines: [
      "فلوس عليا للموردين",
      "المطلوب للموردين",
      "مستحقات الموردين",
      "كام مديون للمورد",
      "إيه اللي عليا",
      "فواتير شراء لسه متتسددتش",
      "الذمم الدائنة",
      "مطلوبات الموردين",
      "مين مستني فلوسه",
      "ديون الموردين",
      "عليا كام للموردين",
      "سداد الموردين",
      "المتبقي للمورد",
      "حسابات الموردين المستحقة",
      "إيه الالتزامات للموردين",
    ],
  },
  {
    intent: "inventory",
    lines: [
      "إيه حالة المخزون",
      "رصيد المخزن",
      "قيمة المخزون",
      "كام البضاعة",
      "تقرير المخزون",
      "المخزن فيه إيه",
      "كميات المخزون",
      "جرد المخزن",
      "إيه الموجود في المخازن",
      "ملخص المخزون",
      "وزن وقيمة المخزون",
      "رصيد الأصناف",
      "المخزون الحالي",
      "البضاعة الموجودة",
      "إيه اللي عندنا في المخزن",
    ],
  },
  {
    intent: "low_stock",
    lines: [
      "إيه الأصناف الناقصة",
      "قرب يخلص إيه",
      "حد إعادة الطلب",
      "ناقص مخزون",
      "أصناف تحت الحد",
      "هيفرغ إيه قريب",
      "محتاج أطلب إيه",
      "تنبيه المخزون",
      "الأصناف الحرجة",
      "مخزون واطي",
      "إيه اللي هيخلص",
      "نقص في الأصناف",
      "كميات قليلة",
      "إعادة الطلب",
      "الأصناف اللي محتاجة توريد",
    ],
  },
  {
    intent: "dead_stock",
    lines: [
      "المخزون الراكد",
      "إيه البايت في المخزن",
      "أصناف مش بتتحرك",
      "الركود",
      "بضاعة راكدة",
      "إيه اللي واقف",
      "مخزون ميت",
      "أصناف بدون حركة",
      "اللي مش بيتصرف",
      "تجميد رأس المال",
      "أصناف نائمة",
      "الراكد من البضاعة",
      "إيه اللي بايت علينا",
      "حركة صفر",
      "الأصناف الراكدة",
    ],
  },
  {
    intent: "purchases_summary",
    lines: [
      "كام المشتريات",
      "إيه حجم الشراء",
      "اشتريت بإجمالي كام",
      "فواتير الشراء",
      "تقرير المشتريات",
      "ملخص المشتريات",
      "الاستيراد كام",
      "حركة الشراء",
      "إجمالي المشتريات",
      "مصروف الشراء",
      "اللي اشتريته قد إيه",
      "أرقام المشتريات",
      "الشراء ماشي إزاي",
      "فواتير الاستيراد",
      "كم اشتريت",
    ],
  },
  {
    intent: "supplier_summary",
    lines: [
      "إيه وضع الموردين",
      "ملخص الموردين",
      "أكبر الموردين",
      "تقرير الموردين",
      "مين بنشتري منه أكتر",
      "حركة الموردين",
      "حسابات الموردين",
      "أفضل مورد",
      "ترتيب الموردين",
      "السبلايرز",
      "موردين الشركة",
      "إيه تعاملات الموردين",
      "المورد الأساسي",
      "موردين الاستيراد",
      "كام مورد شغال",
    ],
  },
  {
    intent: "returns",
    lines: [
      "إيه المرتجعات",
      "كام الرجيع",
      "مرتجعات البيع",
      "مرتجعات الشراء",
      "تقرير المرتجعات",
      "الناس رجّعت إيه",
      "حجم الإرجاع",
      "الريتيرنز",
      "فواتير المرتجع",
      "ليه في مرتجعات",
      "نسبة المرتجعات",
      "الرجيع قد إيه",
      "الأصناف المرجّعة",
      "ملخص المرتجعات",
      "حركة الإرجاع",
    ],
  },
  {
    intent: "anomalies",
    lines: [
      "إيه الشهور الشاذة",
      "ليه نزلت المبيعات",
      "ليه زادت المبيعات",
      "في طفرة ولا هبوط",
      "الحركة الغريبة",
      "شهور مش طبيعية",
      "انخفاض مفاجئ",
      "ارتفاع مفاجئ",
      "إيه اللي اتغير",
      "تحليل الشذوذ",
      "الشهر اللي طلع أو نزل",
      "ليه الربح وقع",
      "فيه حاجة غريبة",
      "أرقام خارجة عن الطبيعي",
      "قارن الشهور الشاذة",
    ],
  },
  {
    intent: "containers",
    lines: [
      "إيه وضع الحاويات",
      "شحنات التحميل",
      "تقرير الحاويات",
      "كام كونتينر",
      "تحميل الحاويات",
      "حالة الشحنات",
      "الحاويات الحالية",
      "خطط التحميل",
      "إيه الشحنة الجاية",
      "ملخص الكونتينر",
      "حاويات 20 و 40",
      "استغلال الحاوية",
      "شحنات الاستيراد",
      "تحميل البضاعة في الحاوية",
      "حالة خطط الشحن",
    ],
  },
  {
    intent: "overview",
    lines: [
      "إيه ملخص الشركة",
      "نظرة عامة",
      "الوضع عامل إيه",
      "الشركة ماشية إزاي",
      "إيه أحوال السيستم",
      "ملخص شامل",
      "الدashboard",
      "صورة عامة",
      "إيه الموقف",
      "حالة الشركة",
      "عرّفني على الوضع",
      "تقرير عام",
      "كل حاجة باختصار",
      "السيستم عامل إيه",
      "إيه أخبار الشغل",
    ],
  },
  {
    intent: "help",
    lines: [
      "تعرف تعمل إيه",
      "ازاي استخدمك",
      "مساعدة",
      "أمثلة أسئلة",
      "قدراتك إيه",
      "تقدر تحلل إيه",
      "help",
      "إيه اللي أسألك فيه",
      "وريني أمثلة",
      "ازاي تشتغل",
      "دليل الاستخدام",
      "ممكن تساعدني ازاي",
      "اسئلة مقترحة",
      "إيه تخصصك",
      "عرّفني بنفسك",
    ],
  },
];

const TARGET = 1050;

function buildCorpus(): TrainingQuestion[] {
  const seen = new Set<string>();
  const out: TrainingQuestion[] = [];

  const push = (raw: string, intent: AnswerIntent) => {
    if (out.length >= TARGET) return false;
    const q = raw.replace(/\s+/g, " ").trim();
    if (q.length < 5) return false;
    const n = normalizeAr(q);
    if (n.length < 5 || seen.has(n)) return false;
    seen.add(n);
    out.push({ q, intent });
    return true;
  };

  // الجذور أولاً عشان التغطية تفضل متوازنة
  for (const group of CORES) {
    for (const line of group.lines) push(line, group.intent);
  }

  const combos: Array<[string, string, string]> = [];
  for (const opener of OPENERS) {
    for (const time of TIMES) {
      for (const mark of ASK) {
        if (!opener && !time && !mark) continue;
        combos.push([opener, time, mark]);
      }
    }
  }

  let comboIdx = 0;
  while (out.length < TARGET && comboIdx < combos.length) {
    const [opener, time, mark] = combos[comboIdx];
    for (const group of CORES) {
      for (const line of group.lines) {
        if (out.length >= TARGET) break;
        push(`${opener}${line}${time}${mark}`, group.intent);
      }
    }
    comboIdx += 1;
  }

  return out;
}

export const TRAINING_QUESTIONS: TrainingQuestion[] = buildCorpus();

const exact = new Map<string, AnswerIntent>();
const fingerprints = new Map<string, AnswerIntent | "ambiguous">();

for (const row of TRAINING_QUESTIONS) {
  const n = normalizeAr(row.q);
  exact.set(n, row.intent);
  const fp = questionFingerprint(n);
  if (!fp) continue;
  const prev = fingerprints.get(fp);
  if (!prev) fingerprints.set(fp, row.intent);
  else if (prev !== row.intent) fingerprints.set(fp, "ambiguous");
}

export const TRAINING_COUNT = TRAINING_QUESTIONS.length;

export const TRAINING_INTENT_LABEL: Record<string, string> = {
  sales_summary: "المبيعات",
  profit_summary: "الأرباح",
  forecast_sales: "توقع المبيعات",
  forecast_profit: "توقع الأرباح",
  top_products: "أفضل المنتجات",
  worst_products: "أقل المنتجات",
  top_customers: "أكبر العملاء",
  receivables: "مديونيات العملاء",
  payables: "مستحقات الموردين",
  inventory: "المخزون",
  low_stock: "أصناف ناقصة",
  dead_stock: "مخزون راكد",
  purchases_summary: "المشتريات",
  supplier_summary: "الموردين",
  returns: "المرتجعات",
  anomalies: "شهور شاذة",
  containers: "الحاويات",
  overview: "نظرة عامة",
  help: "المساعدة",
};

/** مطابقة سؤال على بنك التدريب: نص مطابق أولاً، ثم بصمة فريدة */
export function matchTrainingQuestion(normalizedOrRaw: string): { intent: AnswerIntent; confidence: number } | null {
  const q = normalizeAr(normalizedOrRaw);
  const hit = exact.get(q);
  if (hit) return { intent: hit, confidence: 97 };
  const fp = questionFingerprint(q);
  const byFp = fp ? fingerprints.get(fp) : undefined;
  if (byFp && byFp !== "ambiguous") return { intent: byFp, confidence: 90 };
  return null;
}

export function trainingByIntent(intent?: AnswerIntent): TrainingQuestion[] {
  if (!intent) return TRAINING_QUESTIONS;
  return TRAINING_QUESTIONS.filter((x) => x.intent === intent);
}

export function sampleTrainingQuestions(count = 8): string[] {
  const pool = TRAINING_QUESTIONS.filter((x) => x.intent !== "help");
  const picked: string[] = [];
  const used = new Set<number>();
  while (picked.length < count && used.size < pool.length) {
    const i = Math.floor(Math.random() * pool.length);
    if (used.has(i)) continue;
    used.add(i);
    picked.push(pool[i].q);
  }
  return picked;
}

export const AI_ASK_EVENT = "erp-ai-ask-question";

export function askTrainingQuestion(question: string) {
  window.dispatchEvent(new CustomEvent(AI_ASK_EVENT, { detail: question }));
}
