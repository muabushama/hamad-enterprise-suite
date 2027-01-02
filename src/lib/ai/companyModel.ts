/**
 * موديل الشركة: Naive Bayes + TF-IDF على بيانات السيستم الحية.
 * يتدرّب على بنك الأسئلة + أمثلة تتولد من المنتجات/العملاء/الموظفين الحاليين،
 * ويعيد التدريب تلقائياً كل ما تتغير بيانات النظام.
 */
import { normalizeAr } from "@/lib/ai/arabic";
import { TRAINING_QUESTIONS } from "@/lib/ai/trainingCorpus";
import { buildSystemSnapshot, invalidateSystemSnapshot, type SystemSnapshot } from "@/lib/ai/systemIndex";
import type { AnswerIntent } from "@/lib/ai/questionEngine";

export const COMPANY_MODEL_EVENT = "erp-company-model-updated";

export type CompanyModelStatus = {
  ready: boolean;
  trainedAt: number;
  examples: number;
  documents: number;
  classes: number;
  fingerprint: string;
};

type Example = { text: string; intent: AnswerIntent };
type Doc = { id: string; text: string; source: string };

type Fitted = {
  fingerprint: string;
  trainedAt: number;
  examples: number;
  vocab: Map<string, number>;
  idf: Float64Array;
  classLogPrior: Map<AnswerIntent, number>;
  classTokenLog: Map<AnswerIntent, Float64Array>;
  uniqueTokenClass: Map<string, AnswerIntent>;
  docs: Doc[];
  docVecs: Float64Array[];
};

let fitted: Fitted | null = null;
let watchStarted = false;
let retrainTimer: ReturnType<typeof setTimeout> | null = null;

const STOP = new Set([
  "في",
  "من",
  "علي",
  "الي",
  "عن",
  "هو",
  "هي",
  "ايه",
  "اي",
  "كام",
  "ازاي",
  "ليه",
  "هل",
  "و",
  "يا",
  "ده",
  "دي",
  "دا",
  "كل",
  "بقي",
  "بس",
  "مع",
  "لو",
]);

function tokenize(text: string): string[] {
  return normalizeAr(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

function fingerprintOf(snap: SystemSnapshot): string {
  return [
    snap.totals.salesCount,
    snap.totals.purchasesCount,
    snap.totals.productCount,
    snap.employees.length,
    snap.customers.length,
    snap.attendanceToday.length,
    snap.tasks.length,
    snap.leaves.length,
    snap.products[0]?.sku ?? "",
    snap.employees[0]?.id ?? "",
    snap.sales[0]?.id ?? "",
  ].join("|");
}

function syntheticExamples(snap: SystemSnapshot): Example[] {
  const out: Example[] = [];
  for (const p of snap.products.slice(0, 60)) {
    if (!p.name) continue;
    out.push(
      { text: `رصيد ${p.name}`, intent: "lookup_product" },
      { text: `كام بيعنا من ${p.name}`, intent: "lookup_product" },
      { text: `بيانات الصنف ${p.sku}`, intent: "lookup_product" },
    );
  }
  for (const c of snap.customers.slice(0, 40)) {
    if (!c.name) continue;
    out.push(
      { text: `العميل ${c.name}`, intent: "lookup_customer" },
      { text: `${c.name} عليه كام`, intent: "lookup_customer" },
    );
  }
  for (const s of snap.suppliers.slice(0, 30)) {
    if (!s.name) continue;
    out.push({ text: `المورد ${s.name}`, intent: "lookup_supplier" });
  }
  for (const e of snap.employees.slice(0, 80)) {
    if (!e.name) continue;
    out.push(
      { text: `بيانات ${e.name}`, intent: "lookup_employee" },
      { text: `الموظف ${e.id}`, intent: "lookup_employee" },
      { text: `مين ${e.name}`, intent: "lookup_employee" },
    );
  }
  for (const inv of snap.sales.slice(-20)) {
    out.push({ text: `فاتورة ${inv.id}`, intent: "lookup_invoice" });
  }
  return out;
}

function documentsFrom(snap: SystemSnapshot): Doc[] {
  const docs: Doc[] = [
    {
      id: "overview",
      source: "ملخص",
      text: `${snap.companyName} مبيعات ${snap.totals.salesTotal} ربح ${snap.totals.grossProfit} مخزون ${snap.totals.stockValue} موظفين ${snap.employees.length}`,
    },
  ];
  for (const p of snap.products.slice(0, 100)) {
    docs.push({
      id: `p-${p.sku}`,
      source: "منتجات",
      text: `منتج ${p.name} ${p.sku} مبيع ${p.qtySold} رصيد ${p.stockQty} إيراد ${p.revenue}`,
    });
  }
  for (const e of snap.employees) {
    docs.push({
      id: `e-${e.id}`,
      source: "موظفين",
      text: `موظف ${e.name} ${e.id} ${e.department} ${e.position} ${e.status}`,
    });
  }
  for (const c of snap.customers.slice(0, 50)) {
    docs.push({ id: `c-${c.id}`, source: "عملاء", text: `عميل ${c.name} فواتير ${c.invoices} متبقي ${c.due}` });
  }
  for (const a of snap.attendanceToday) {
    docs.push({
      id: `a-${a.employeeId}`,
      source: "حضور",
      text: `حضور ${a.name} دخول ${a.checkIn} خروج ${a.checkOut} ${a.location}`,
    });
  }
  for (const t of snap.tasks.slice(0, 40)) {
    docs.push({ id: `t-${t.id}`, source: "مهام", text: `مهمة ${t.title} ${t.assigneeName} ${t.status}` });
  }
  return docs;
}

function fitFromSnapshot(snap: SystemSnapshot): Fitted {
  const examples: Example[] = [
    ...TRAINING_QUESTIONS.map((row) => ({ text: row.q, intent: row.intent })),
    ...syntheticExamples(snap),
  ];
  const vocab = new Map<string, number>();
  const df = new Map<string, number>();
  const tokenized = examples.map((ex) => {
    const toks = tokenize(ex.text);
    const uniq = new Set(toks);
    for (const t of uniq) df.set(t, (df.get(t) ?? 0) + 1);
    for (const t of toks) if (!vocab.has(t)) vocab.set(t, vocab.size);
    return { ...ex, toks };
  });
  const V = Math.max(1, vocab.size);
  const idf = new Float64Array(V);
  const N = examples.length || 1;
  for (const [tok, i] of vocab) {
    idf[i] = Math.log((N + 1) / ((df.get(tok) ?? 0) + 1)) + 1;
  }

  const classCount = new Map<AnswerIntent, number>();
  const classTf = new Map<AnswerIntent, Float64Array>();
  for (const row of tokenized) {
    classCount.set(row.intent, (classCount.get(row.intent) ?? 0) + 1);
    let vec = classTf.get(row.intent);
    if (!vec) {
      vec = new Float64Array(V);
      classTf.set(row.intent, vec);
    }
    for (const t of row.toks) {
      const i = vocab.get(t);
      if (i != null) vec[i] += 1;
    }
  }

  const classLogPrior = new Map<AnswerIntent, number>();
  const classTokenLog = new Map<AnswerIntent, Float64Array>();
  for (const [intent, count] of classCount) {
    classLogPrior.set(intent, Math.log(count / N));
    const tf = classTf.get(intent)!;
    let sum = V;
    for (let i = 0; i < V; i++) sum += tf[i];
    const logs = new Float64Array(V);
    for (let i = 0; i < V; i++) logs[i] = Math.log((tf[i] + 1) / sum);
    classTokenLog.set(intent, logs);
  }

  const tokenClasses = new Map<string, Set<AnswerIntent>>();
  for (const row of tokenized) {
    for (const t of new Set(row.toks)) {
      const set = tokenClasses.get(t) ?? new Set<AnswerIntent>();
      set.add(row.intent);
      tokenClasses.set(t, set);
    }
  }
  const uniqueTokenClass = new Map<string, AnswerIntent>();
  for (const [tok, set] of tokenClasses) {
    if (set.size === 1) uniqueTokenClass.set(tok, [...set][0]);
  }

  const docs = documentsFrom(snap);
  const docVecs = docs.map((doc) => {
    const vec = new Float64Array(V);
    for (const t of tokenize(doc.text)) {
      const i = vocab.get(t);
      if (i != null) vec[i] += idf[i];
    }
    return vec;
  });

  return {
    fingerprint: fingerprintOf(snap),
    trainedAt: Date.now(),
    examples: examples.length,
    vocab,
    idf,
    classLogPrior,
    classTokenLog,
    uniqueTokenClass,
    docs,
    docVecs,
  };
}

export function trainCompanyModel(force = false): CompanyModelStatus {
  if (typeof localStorage === "undefined") {
    return { ready: false, trainedAt: 0, examples: 0, documents: 0, classes: 0, fingerprint: "" };
  }
  invalidateSystemSnapshot();
  const snap = buildSystemSnapshot(true);
  const fp = fingerprintOf(snap);
  if (!force && fitted && fitted.fingerprint === fp) return getCompanyModelStatus();
  fitted = fitFromSnapshot(snap);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(COMPANY_MODEL_EVENT));
  return getCompanyModelStatus();
}

export function getCompanyModelStatus(): CompanyModelStatus {
  if (!fitted) {
    return { ready: false, trainedAt: 0, examples: 0, documents: 0, classes: 0, fingerprint: "" };
  }
  return {
    ready: true,
    trainedAt: fitted.trainedAt,
    examples: fitted.examples,
    documents: fitted.docs.length,
    classes: fitted.classLogPrior.size,
    fingerprint: fitted.fingerprint,
  };
}

export function classifyCompanyIntent(question: string): { intent: AnswerIntent; confidence: number } | null {
  if (!fitted || fitted.classLogPrior.size === 0) return null;
  const toks = tokenize(question);
  if (!toks.length) return null;
  const uniqueVotes = new Map<AnswerIntent, number>();
  for (const t of toks) {
    const owner = fitted.uniqueTokenClass.get(t);
    if (!owner) continue;
    uniqueVotes.set(owner, (uniqueVotes.get(owner) ?? 0) + t.length);
  }
  if (uniqueVotes.size >= 1) {
    let top: AnswerIntent | null = null;
    let topScore = 0;
    for (const [intent, score] of uniqueVotes) {
      if (score > topScore) {
        top = intent;
        topScore = score;
      }
    }
    if (top && top !== "unknown" && topScore >= 4) return { intent: top, confidence: 90 };
  }
  let bestIntent: AnswerIntent = "unknown";
  let best = -Infinity;
  let second = -Infinity;
  for (const [intent, prior] of fitted.classLogPrior) {
    const logs = fitted.classTokenLog.get(intent);
    if (!logs) continue;
    let score = prior;
    for (const t of toks) {
      const i = fitted.vocab.get(t);
      if (i != null) score += logs[i];
    }
    if (score > best) {
      second = best;
      best = score;
      bestIntent = intent;
    } else if (score > second) {
      second = score;
    }
  }
  if (bestIntent === "unknown") return null;
  const margin = Number.isFinite(second) ? best - second : 2;
  const confidence = Math.max(55, Math.min(96, 62 + margin * 8));
  if (confidence < 70) return null;
  return { intent: bestIntent, confidence: Math.round(confidence) };
}

export function retrieveCompanyDocs(question: string, limit = 6): Array<{ text: string; source: string }> {
  if (!fitted) return [];
  const qv = new Float64Array(fitted.vocab.size);
  for (const t of tokenize(question)) {
    const i = fitted.vocab.get(t);
    if (i != null) qv[i] += fitted.idf[i];
  }
  let qn = 0;
  for (let i = 0; i < qv.length; i++) qn += qv[i] * qv[i];
  qn = Math.sqrt(qn) || 1;
  const scored = fitted.docs.map((doc, idx) => {
    const dv = fitted!.docVecs[idx];
    let dot = 0;
    let dn = 0;
    for (let i = 0; i < dv.length; i++) {
      dot += qv[i] * dv[i];
      dn += dv[i] * dv[i];
    }
    return { text: doc.text, source: doc.source, score: dot / (qn * (Math.sqrt(dn) || 1)) };
  });
  return scored
    .filter((s) => s.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ text, source }) => ({ text, source }));
}

function scheduleRetrain() {
  if (retrainTimer) clearTimeout(retrainTimer);
  retrainTimer = setTimeout(() => {
    try {
      trainCompanyModel();
    } catch {
      /* تجاهل أثناء الإقلاع */
    }
  }, 700);
}

export function startCompanyModelWatcher() {
  if (watchStarted || typeof window === "undefined") return;
  watchStarted = true;
  scheduleRetrain();
  const events = [
    "storage",
    "erp-catalog-updated",
    "erp-employees-changed",
    "erp-attendance-changed",
    "erp-leaves-changed",
    "erp-hr-tasks-updated",
    "erp-cloud-data-updated",
    "erp-payroll-changed",
    "erp-receipts-updated",
  ];
  for (const ev of events) window.addEventListener(ev, scheduleRetrain);
}
