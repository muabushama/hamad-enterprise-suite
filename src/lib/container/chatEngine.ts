/**
 * مساعد تحميل الحاويات — مفسّر نوايا عربي/عامية مصرية.
 * لا يخترع أرقاماً: كل رد يُبنى من نتيجة أدوات المحرك الحقيقية.
 */
import type { ContainerType } from "@/lib/container/containerTypesStorage";
import { containerCbm } from "@/lib/container/containerTypesStorage";
import { compareContainerTypes, optimizeShipment, theoreticalMinContainers } from "@/lib/container/allocation";
import type {
  ContainerLoad,
  OptimizationResult,
  OptimizationStrategy,
  ShipmentLine,
} from "@/lib/container/engineTypes";
import { computeShipmentStats, remainingCapacity, unitCbm } from "@/lib/container/shipmentMath";
import { validateContainerLoad } from "@/lib/container/validation";
import { buildLoadingSequence } from "@/lib/container/sequence";
import { analyzeEmptySpaces, findProductsForSpace } from "@/lib/container/emptySpace";
import { fmtCbm, fmtKg, fmtNum, fmtPct } from "@/lib/container/units";

export type ChatIntent =
  | "shipment_summary"
  | "cbm"
  | "weight"
  | "compare_containers"
  | "reduce_containers"
  | "can_fit_n"
  | "why_n_containers"
  | "best_container"
  | "swap_container_type"
  | "bottom_items"
  | "heavy_items"
  | "fragile_items"
  | "fill_space"
  | "remaining_capacity"
  | "weight_distribution"
  | "loading_sequence"
  | "validate_plan"
  | "remove_to_fit"
  | "run_optimization"
  | "help"
  | "unknown";

export type ChatAction =
  | { kind: "show_plan_3d" }
  | { kind: "apply_result"; result: OptimizationResult }
  | { kind: "focus_container"; index: number }
  | { kind: "open_route"; route: string; label: string };

export type ChatAnswer = {
  intent: ChatIntent;
  text: string;
  /** بنود مرتبة تُعرض كقائمة */
  bullets?: string[];
  actions?: ChatAction[];
  /** الأدوات التي نُفّذت فعلياً */
  toolsUsed: string[];
};

export type ChatContext = {
  lines: ShipmentLine[];
  containerTypes: ContainerType[];
  result?: OptimizationResult | null;
  strategy?: OptimizationStrategy;
  /** الحاوية المعروضة حالياً */
  activeContainerIndex?: number;
  /** مساحة فارغة محددة في العارض */
  selectedSpaceId?: string | null;
};

const AR_DIGITS = /[٠-٩]/g;

function normalize(text: string): string {
  return text
    .replace(AR_DIGITS, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function firstNumber(text: string): number | undefined {
  const m = text.match(/-?\d+(\.\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : undefined;
}

/** أرقام مكتوبة بالحروف العربية */
const WORD_NUMBERS: Array<[RegExp, number]> = [
  [/\bحاويه واحده\b|\bحاويه وحده\b|\bواحده\b/, 1],
  [/\bحاويتين\b|\bاتنين\b|\bحاويتان\b/, 2],
  [/\bتلات\b|\bثلاث\b|\bتلاته\b|\bثلاثه\b/, 3],
  [/\bاربع\b|\bاربعه\b/, 4],
  [/\bخمس\b|\bخمسه\b/, 5],
];

function targetCount(text: string): number | undefined {
  for (const [re, n] of WORD_NUMBERS) if (re.test(text)) return n;
  const n = firstNumber(text);
  if (n && n >= 1 && n <= 12) return Math.round(n);
  return undefined;
}

type Rule = { intent: ChatIntent; patterns: RegExp[] };

const RULES: Rule[] = [
  { intent: "reduce_containers", patterns: [/قلل|تقليل|اقلل|نقص|انقص|اقل عدد|أقل عدد|توفير حاوي/] },
  {
    intent: "can_fit_n",
    patterns: [/(اقدر|ينفع|هل يمكن|امكن|ممكن).*(حاويتين|حاويه|حاويات|\d)/, /تدخل في .*حاوي/],
  },
  { intent: "why_n_containers", patterns: [/ليه|لماذا|ايه السبب|سبب/] },
  { intent: "swap_container_type", patterns: [/بدل|استخدم .*بدل|hc|high cube|هاي كيوب|40 قدم|20 قدم|45/] },
  { intent: "best_container", patterns: [/افضل حاوي|احسن حاوي|انسب حاوي|اي حاوي/] },
  { intent: "compare_containers", patterns: [/قارن|مقارنه|الفرق بين/] },
  { intent: "bottom_items", patterns: [/تحت|اسفل|في الارضيه|الطبقه السفليه/] },
  { intent: "heavy_items", patterns: [/تقيل|ثقيل|اتقل|اثقل|وزن اكبر/] },
  { intent: "fragile_items", patterns: [/هش|قابل للكسر|يتكسر|قزاز|زجاج/] },
  { intent: "fill_space", patterns: [/املا|املأ|اضيف .*مكان|احط .*هنا|المكان ده|الفراغ|مساحه فاضيه|منتجات مناسبه/] },
  { intent: "remaining_capacity", patterns: [/باقي|متبقي|فاضل|سعه متبقيه|كام لسه/] },
  { intent: "weight_distribution", patterns: [/توزيع الوزن|مركز الثقل|متوازن|توازن/] },
  { intent: "loading_sequence", patterns: [/ترتيب التحميل|ترتيب|احمل ايه الاول|اول حاجه/] },
  { intent: "validate_plan", patterns: [/صحيح|صالح|تحقق|فيها مشكله|مشاكل|تحذير/] },
  { intent: "remove_to_fit", patterns: [/اطلع|اشيل|احذف .*عشان|افضل استغلال/] },
  { intent: "cbm", patterns: [/cbm|الحجم|حجم الشحنه|متر مكعب/] },
  { intent: "weight", patterns: [/الوزن|كام كيلو|وزن الشحنه/] },
  { intent: "run_optimization", patterns: [/اعمل افضل تحميل|حسن التحميل|شغل التحسين|رتب الشحنه|حمل الشحنه/] },
  { intent: "shipment_summary", patterns: [/ملخص|الشحنه دي|عندي ايه|بيانات الشحنه/] },
  { intent: "help", patterns: [/مساعده|تعمل ايه|ازاي استخدم|اوامر/] },
];

export function detectIntent(raw: string): ChatIntent {
  const text = normalize(raw);
  for (const rule of RULES) {
    if (rule.patterns.some((p) => p.test(text))) return rule.intent;
  }
  return "unknown";
}

/* ============================ الأدوات ============================ */

export const chatTools = {
  calculateShipment(ctx: ChatContext) {
    return computeShipmentStats(ctx.lines, ctx.containerTypes);
  },
  calculateCBM(ctx: ChatContext) {
    return computeShipmentStats(ctx.lines, ctx.containerTypes).totalCbm;
  },
  calculateWeight(ctx: ChatContext) {
    return computeShipmentStats(ctx.lines, ctx.containerTypes).totalWeightKg;
  },
  compareContainers(ctx: ChatContext) {
    return compareContainerTypes(ctx.lines, ctx.containerTypes, ctx.strategy ?? "balanced");
  },
  runOptimization(ctx: ChatContext, opts: { targetContainers?: number; forceContainerTypeId?: string } = {}) {
    return optimizeShipment({
      lines: ctx.lines,
      containerTypes: ctx.containerTypes,
      strategy: ctx.strategy ?? "balanced",
      ...opts,
    });
  },
  validateLoadingPlan(load: ContainerLoad) {
    return validateContainerLoad(load.blocks, load.container);
  },
  findProductsForSpace(ctx: ChatContext, load: ContainerLoad, spaceId?: string | null) {
    const analysis = analyzeEmptySpaces(load);
    const space = spaceId ? analysis.spaces.find((s) => s.id === spaceId) : analysis.spaces[0];
    if (!space) return null;
    return {
      space,
      suggestions: findProductsForSpace({
        space,
        candidates: ctx.lines,
        container: load.container,
        currentWeightKg: load.totalWeightKg,
        currentCargoCbm: load.cargoCbm,
        supported: space.supported,
      }),
    };
  },
  getRemainingCapacity(load: ContainerLoad) {
    return remainingCapacity({
      container: load.container,
      currentWeightKg: load.totalWeightKg,
      currentCargoCbm: load.cargoCbm,
    });
  },
  getWeightDistribution(load: ContainerLoad) {
    return load.weightDistribution;
  },
  getLoadingSequence(load: ContainerLoad) {
    return buildLoadingSequence(load);
  },
  theoreticalMin(ctx: ChatContext) {
    return theoreticalMinContainers(ctx.lines, ctx.containerTypes);
  },
};

/* ============================ الردود ============================ */

function containerBullets(result: OptimizationResult): string[] {
  return result.containers.map(
    (c) =>
      `الحاوية ${c.index} (${c.containerName}): الوزن ${fmtKg(c.totalWeightKg)} · الحجم ${fmtCbm(
        c.cargoCbm
      )} · استغلال المساحة ${fmtPct(c.volumeUtilization)} · استغلال الوزن ${fmtPct(c.weightUtilization)}`
  );
}

function activeLoad(ctx: ChatContext): ContainerLoad | null {
  const result = ctx.result;
  if (!result?.containers.length) return null;
  const idx = ctx.activeContainerIndex ?? 1;
  return result.containers.find((c) => c.index === idx) ?? result.containers[0];
}

function noPlan(intent: ChatIntent): ChatAnswer {
  return {
    intent,
    text: "لسه مفيش خطة تحميل محسوبة. اضغط «تحميل تلقائي بالذكاء الاصطناعي» أو قول لي «اعمل أفضل تحميل» وأنا أشغّل المحرك.",
    toolsUsed: [],
    actions: [{ kind: "open_route", route: "/containers/new", label: "تحسين تحميل جديد" }],
  };
}

function noLines(intent: ChatIntent): ChatAnswer {
  return {
    intent,
    text: "مفيش أصناف في الشحنة. اختار فاتورة شراء أو مورد أو أصناف يدوي من صفحة «تحسين تحميل جديد».",
    toolsUsed: [],
    actions: [{ kind: "open_route", route: "/containers/new", label: "تحسين تحميل جديد" }],
  };
}

export function answerQuestion(raw: string, ctx: ChatContext): ChatAnswer {
  const intent = detectIntent(raw);
  const text = normalize(raw);

  if (intent === "help") {
    return {
      intent,
      text: "أنا مساعد تحميل الحاويات. اسألني بالعامية عادي:",
      bullets: [
        "«أقدر أحط الشحنة دي في حاويتين؟»",
        "«إيه أفضل حاوية للشحنة؟»",
        "«ليه الشحنة محتاجة 3 حاويات؟»",
        "«إيه اللي أحطه تحت؟» / «إيه المنتجات التقيلة؟»",
        "«إيه المنتجات اللي أحطها في الفراغ ده؟»",
        "«ينفع أستخدم 40 HC بدل 40 Standard؟»",
        "«إيه توزيع الوزن؟» / «إيه ترتيب التحميل؟»",
        "«إيه اللي أطلعه عشان أوصل لأفضل استغلال؟»",
      ],
      toolsUsed: [],
    };
  }

  if (!ctx.lines.length) return noLines(intent);

  switch (intent) {
    case "shipment_summary":
    case "cbm":
    case "weight": {
      const s = chatTools.calculateShipment(ctx);
      const bullets = [
        `عدد الأصناف: ${fmtNum(s.productCount)}`,
        `إجمالي القطع: ${fmtNum(s.pieces)}`,
        `إجمالي الوزن: ${fmtKg(s.totalWeightKg)}`,
        `إجمالي الحجم: ${fmtCbm(s.totalCbm)}`,
      ];
      if (s.largest) bullets.push(`أكبر صنف: ${s.largest.name} — ${fmtCbm(s.largest.cbm)} (${s.largest.dims})`);
      if (s.heaviest) bullets.push(`أتقل صنف: ${s.heaviest.name} — ${fmtKg(s.heaviest.weightKg)}`);
      bullets.push(`العدد المتوقع مبدئياً: ${fmtNum(s.expectedContainers)} حاوية ${s.expectedContainerType?.name ?? ""}`);
      return {
        intent,
        text:
          intent === "cbm"
            ? `إجمالي حجم الشحنة ${fmtCbm(s.totalCbm)}.`
            : intent === "weight"
              ? `إجمالي وزن الشحنة ${fmtKg(s.totalWeightKg)}.`
              : "ملخص الشحنة من بيانات المنتجات الحالية:",
        bullets,
        toolsUsed: ["calculateShipment", "calculateCBM", "calculateWeight"],
      };
    }

    case "best_container":
    case "compare_containers": {
      const rows = chatTools.compareContainers(ctx);
      if (!rows.length) {
        return { intent, text: "مفيش أنواع حاويات مفعّلة — فعّلها من صفحة «الحاويات».", toolsUsed: ["compareContainers"] };
      }
      const best = rows[0];
      return {
        intent,
        text: `أفضل نوع للشحنة دي: ${best.type.name} — بعدد ${fmtNum(best.containersNeeded)} حاوية واستغلال مساحة ${fmtPct(
          best.volumeUtilization
        )}.`,
        bullets: rows.map(
          (r) =>
            `${r.type.name}: ${r.feasible ? `${fmtNum(r.containersNeeded)} حاوية` : "غير مناسب"} · مساحة ${fmtPct(
              r.volumeUtilization
            )} · وزن ${fmtPct(r.weightUtilization)} · فراغ ${fmtCbm(r.unusedCbm)}${r.note ? ` · ${r.note}` : ""}`
        ),
        toolsUsed: ["compareContainers"],
      };
    }

    case "swap_container_type": {
      const wanted = ctx.containerTypes.find((t) => {
        const n = normalize(`${t.name} ${t.nameEn ?? ""}`);
        if (/45/.test(text) && /45/.test(n)) return true;
        if (/(hc|high cube|هاي كيوب)/.test(text) && /(hc|high cube)/.test(n)) return true;
        if (/40/.test(text) && /40/.test(n)) return true;
        if (/20/.test(text) && /20/.test(n)) return true;
        return false;
      });
      if (!wanted) {
        const rows = chatTools.compareContainers(ctx);
        return {
          intent,
          text: "محددتش النوع بالظبط. دي مقارنة كل الأنواع المتاحة:",
          bullets: rows.map((r) => `${r.type.name}: ${fmtNum(r.containersNeeded)} حاوية · مساحة ${fmtPct(r.volumeUtilization)}`),
          toolsUsed: ["compareContainers"],
        };
      }
      const result = chatTools.runOptimization(ctx, { forceContainerTypeId: wanted.id });
      return {
        intent,
        text: `بـ${wanted.name} الشحنة تحتاج ${fmtNum(result.containers.length)} حاوية، استغلال المساحة ${fmtPct(
          result.volumeUtilization
        )} والوزن ${fmtPct(result.weightUtilization)}.`,
        bullets: containerBullets(result),
        actions: [{ kind: "apply_result", result }, { kind: "show_plan_3d" }],
        toolsUsed: ["runOptimization", "compareContainers"],
      };
    }

    case "reduce_containers":
    case "can_fit_n": {
      const target = targetCount(text) ?? Math.max(1, chatTools.theoreticalMin(ctx));
      const result = chatTools.runOptimization(ctx, { targetContainers: target });
      const achieved = result.containers.length;
      const fullyLoaded = result.loadedPieces >= result.totalPieces;

      if (fullyLoaded && achieved <= target) {
        return {
          intent,
          text: `أيوه — ينفع تحميل الشحنة في ${fmtNum(achieved)} حاوية${
            result.containers[0] ? ` من نوع ${result.containers[0].containerName}` : ""
          }.`,
          bullets: containerBullets(result),
          actions: [{ kind: "apply_result", result }, { kind: "show_plan_3d" }],
          toolsUsed: ["runOptimization", "validateLoadingPlan"],
        };
      }

      const reason = result.reductionReason;
      const bullets: string[] = [];
      if (reason?.excessKg) bullets.push(`تجاوز الوزن الإجمالي بـ ${fmtKg(reason.excessKg)}`);
      if (reason?.excessCbm) bullets.push(`تجاوز الحجم بـ ${fmtCbm(reason.excessCbm)}`);
      if (reason?.blockingSkus?.length) bullets.push(`أصناف مانعة هندسياً: ${reason.blockingSkus.join("، ")}`);
      bullets.push(`أقل عدد قابل للتنفيذ فعلياً: ${fmtNum(Math.max(achieved, result.theoreticalMin))} حاوية`);

      return {
        intent,
        text:
          reason?.message ||
          `مش ممكن تحميل الشحنة في ${fmtNum(target)} حاوية — أقل عدد قابل للتنفيذ ${fmtNum(achieved)}.`,
        bullets,
        actions: [{ kind: "apply_result", result }, { kind: "show_plan_3d" }],
        toolsUsed: ["runOptimization"],
      };
    }

    case "why_n_containers": {
      const result = ctx.result ?? chatTools.runOptimization(ctx);
      const min = chatTools.theoreticalMin(ctx);
      const s = chatTools.calculateShipment(ctx);
      const bullets = [
        `إجمالي الحجم ${fmtCbm(s.totalCbm)} وإجمالي الوزن ${fmtKg(s.totalWeightKg)}`,
        `أقل عدد نظري من الحجم والوزن: ${fmtNum(min)} حاوية`,
        ...containerBullets(result),
      ];
      if (result.reductionReason) bullets.push(`سبب تعذر التقليل: ${result.reductionReason.message}`);
      return {
        intent,
        text: `الشحنة محتاجة ${fmtNum(result.containers.length)} حاوية للأسباب دي:`,
        bullets,
        actions: [{ kind: "show_plan_3d" }],
        toolsUsed: ["runOptimization", "calculateShipment"],
      };
    }

    case "heavy_items": {
      const sorted = [...ctx.lines].sort((a, b) => b.weightKg - a.weightKg).slice(0, 6);
      return {
        intent,
        text: "أتقل الأصناف في الشحنة (وزن القطعة الواحدة):",
        bullets: sorted.map((l) => `${l.name} — ${fmtKg(l.weightKg)} للقطعة · إجمالي ${fmtKg(l.weightKg * l.qty)}`),
        toolsUsed: ["calculateShipment"],
      };
    }

    case "fragile_items": {
      const fragile = ctx.lines.filter((l) => l.fragile || !l.stackable);
      if (!fragile.length) {
        return { intent, text: "مفيش أصناف معلّمة هشة أو ممنوع التكديس فوقها في الشحنة دي.", toolsUsed: [] };
      }
      return {
        intent,
        text: "الأصناف اللي محتاجة معاملة خاصة:",
        bullets: fragile.map(
          (l) =>
            `${l.name} — ${l.fragile ? "هش" : ""}${l.fragile && !l.stackable ? " و" : ""}${
              !l.stackable ? "ممنوع التكديس فوقه" : ""
            }${l.maxWeightAboveKg ? ` · أقصى وزن فوقه ${fmtKg(l.maxWeightAboveKg)}` : ""}`
        ),
        toolsUsed: [],
      };
    }

    case "bottom_items": {
      const load = activeLoad(ctx);
      if (!load) {
        const heavy = [...ctx.lines]
          .filter((l) => l.stackable && !l.fragile)
          .sort((a, b) => b.weightKg - a.weightKg)
          .slice(0, 5);
        return {
          intent,
          text: "من غير خطة محسوبة، القاعدة إن التقيل والقابل للتكديس يبقى تحت. المرشحين للأرضية:",
          bullets: heavy.map((l) => `${l.name} — ${fmtKg(l.weightKg)} للقطعة`),
          toolsUsed: [],
        };
      }
      const floor = load.blocks.filter((b) => b.z <= 1).sort((a, b) => b.totalWeightKg - a.totalWeightKg);
      return {
        intent,
        text: `في الحاوية ${load.index}، الأصناف الموضوعة على الأرضية:`,
        bullets: floor
          .slice(0, 10)
          .map((b) => `${b.name} — ${fmtNum(b.count)} قطعة · ${fmtKg(b.totalWeightKg)} · اتجاه ${b.orientation}`),
        actions: [{ kind: "focus_container", index: load.index }],
        toolsUsed: ["getLoadingSequence"],
      };
    }

    case "fill_space": {
      const load = activeLoad(ctx);
      if (!load) return noPlan(intent);
      const found = chatTools.findProductsForSpace(ctx, load, ctx.selectedSpaceId);
      if (!found || !found.suggestions.length) {
        return {
          intent,
          text: "الفراغ المتاح مش كفاية لأي صنف من أصناف الشحنة الحالية بالاتجاهات المسموح بها.",
          toolsUsed: ["findProductsForSpace"],
        };
      }
      const top = found.suggestions[0];
      return {
        intent,
        text: `يمكن إضافة ${fmtNum(top.count)} وحدة من «${top.line.name}» في المساحة الحالية (${found.space.label}) باتجاه ${top.orientation} دون التأثير على استقرار التحميل.`,
        bullets: found.suggestions
          .slice(0, 5)
          .map(
            (s) =>
              `${s.line.name}: ${fmtNum(s.count)} قطعة · اتجاه ${s.orientation} · وزن مضاف ${fmtKg(
                s.totalWeightKg
              )} · تحسين الاستغلال +${fmtPct(s.utilizationGainPct)}${
                s.fitsThroughDoor ? "" : " · تحذير: لا يمر من فتحة الباب"
              }`
          ),
        actions: [{ kind: "focus_container", index: load.index }, { kind: "show_plan_3d" }],
        toolsUsed: ["findProductsForSpace", "analyzeEmptySpaces"],
      };
    }

    case "remaining_capacity": {
      const result = ctx.result;
      if (!result?.containers.length) return noPlan(intent);
      return {
        intent,
        text: "السعة المتبقية في كل حاوية:",
        bullets: result.containers.map((c) => {
          const r = chatTools.getRemainingCapacity(c);
          return `الحاوية ${c.index} (${c.containerName}): وزن متاح ${fmtKg(r.weightKg)} · حجم متاح ${fmtCbm(r.cbm)}`;
        }),
        toolsUsed: ["getRemainingCapacity"],
      };
    }

    case "weight_distribution": {
      const result = ctx.result;
      if (!result?.containers.length) return noPlan(intent);
      return {
        intent,
        text: "توزيع الوزن ومركز الثقل:",
        bullets: result.containers.map((c) => {
          const d = chatTools.getWeightDistribution(c);
          return `الحاوية ${c.index}: أمام ${fmtKg(d.frontKg)} · وسط ${fmtKg(d.middleKg)} · خلف ${fmtKg(
            d.rearKg
          )} · يمين ${fmtKg(d.rightKg)} · يسار ${fmtKg(d.leftKg)} — ${d.message}`;
        }),
        toolsUsed: ["getWeightDistribution"],
      };
    }

    case "loading_sequence": {
      const load = activeLoad(ctx);
      if (!load) return noPlan(intent);
      const steps = chatTools.getLoadingSequence(load);
      return {
        intent,
        text: `ترتيب تحميل الحاوية ${load.index} — ${fmtNum(steps.length)} خطوة:`,
        bullets: steps
          .slice(0, 12)
          .map((s) => `${s.order}. ${s.name} — ${fmtNum(s.count)} قطعة — ${s.zone}`),
        actions: [{ kind: "focus_container", index: load.index }, { kind: "show_plan_3d" }],
        toolsUsed: ["getLoadingSequence"],
      };
    }

    case "validate_plan": {
      const result = ctx.result;
      if (!result?.containers.length) return noPlan(intent);
      const bullets: string[] = [];
      for (const c of result.containers) {
        const report = chatTools.validateLoadingPlan(c);
        const bad = report.checks.filter((x) => x.status !== "valid");
        bullets.push(
          `الحاوية ${c.index}: ${
            report.status === "valid" ? "صالحة بالكامل" : bad.map((b) => `${b.label} — ${b.message}`).join(" · ")
          }`
        );
      }
      return { intent, text: "نتيجة التحقق الهندسي للخطة:", bullets, toolsUsed: ["validateLoadingPlan"] };
    }

    case "remove_to_fit": {
      const result = ctx.result ?? chatTools.runOptimization(ctx);
      if (result.unloaded.length) {
        return {
          intent,
          text: "الأصناف اللي مش داخلة في الخطة الحالية — دي أول حاجة تراجعها:",
          bullets: result.unloaded.map((u) => `${u.name} — ${fmtNum(u.qty)} قطعة · ${u.reason}`),
          toolsUsed: ["runOptimization"],
        };
      }
      const last = result.containers[result.containers.length - 1];
      if (!last) return noPlan(intent);
      const light = [...last.blocks].sort((a, b) => a.totalWeightKg / a.count - b.totalWeightKg / b.count);
      return {
        intent,
        text: `كل الأصناف محمّلة. لو عايز تقلل حاوية، الحاوية ${last.index} فيها استغلال ${fmtPct(
          last.volumeUtilization
        )} — دي أقل الأصناف كثافة اللي إخراجها بيوفر مساحة بأقل خسارة:`,
        bullets: light
          .slice(0, 5)
          .map(
            (b) =>
              `${b.name} — ${fmtNum(b.count)} قطعة · ${fmtKg(b.totalWeightKg)} · حجم ${fmtCbm(
                (b.blockL / 1000) * (b.blockW / 1000) * (b.blockH / 1000)
              )}`
          ),
        actions: [{ kind: "focus_container", index: last.index }],
        toolsUsed: ["runOptimization", "getRemainingCapacity"],
      };
    }

    case "run_optimization": {
      const result = chatTools.runOptimization(ctx);
      return {
        intent,
        text: `خلصت — الخطة المثلى ${fmtNum(result.containers.length)} حاوية باستغلال مساحة ${fmtPct(
          result.volumeUtilization
        )}.`,
        bullets: containerBullets(result),
        actions: [{ kind: "apply_result", result }, { kind: "show_plan_3d" }],
        toolsUsed: ["runOptimization"],
      };
    }

    default: {
      const s = chatTools.calculateShipment(ctx);
      return {
        intent: "unknown",
        text: "مفهمتش السؤال بالظبط، بس دي حالة الشحنة الحالية — اسألني عن تقليل الحاويات أو أفضل حاوية أو الفراغات أو توزيع الوزن.",
        bullets: [
          `${fmtNum(s.productCount)} صنف · ${fmtNum(s.pieces)} قطعة`,
          `${fmtKg(s.totalWeightKg)} · ${fmtCbm(s.totalCbm)}`,
          ctx.result
            ? `الخطة الحالية: ${fmtNum(ctx.result.containers.length)} حاوية باستغلال ${fmtPct(ctx.result.volumeUtilization)}`
            : "مفيش خطة محسوبة لسه",
        ],
        toolsUsed: ["calculateShipment"],
      };
    }
  }
}

/** أمثلة سريعة تُعرض كأزرار */
export const CHAT_SUGGESTIONS = [
  "أقدر أحط الشحنة دي في حاويتين؟",
  "إيه أفضل حاوية للشحنة؟",
  "ليه الشحنة محتاجة العدد ده؟",
  "إيه اللي أحطه تحت؟",
  "إيه المنتجات المناسبة للفراغ ده؟",
  "إيه توزيع الوزن؟",
  "إيه ترتيب التحميل؟",
  "الخطة صالحة؟",
];

export function containerCapacityLine(t: ContainerType): string {
  return `${t.name}: ${fmtCbm(containerCbm(t))} · حمولة ${fmtKg(t.maxPayloadKg)}`;
}

export function shipmentLineSummary(l: ShipmentLine): string {
  return `${l.name} — ${fmtNum(l.qty)} قطعة · ${fmtCbm(unitCbm(l) * l.qty)} · ${fmtKg(l.weightKg * l.qty)}`;
}
