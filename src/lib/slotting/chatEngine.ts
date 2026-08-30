import { allBins, findBin, type WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { optimizeSlotting, rankBinsForItem, emptyOccupancy } from "@/lib/slotting/optimizer";
import { validatePlacement } from "@/lib/slotting/validation";
import { calculatePickPath } from "@/lib/slotting/pickPath";
import { volumeMm3 } from "@/lib/slotting/geometry";
import type { ScoreItem } from "@/lib/slotting/scoring";
import type { SlottingMode } from "@/lib/slotting/layoutStorage";

export type SlottingChatAnswer = {
  text: string;
  bullets?: string[];
  toolsUsed: string[];
};

export type SlottingChatContext = {
  layout: WarehouseLayout | null;
  items: ScoreItem[];
  locations: { productId: string; binId: string }[];
};

function n(s: string) {
  return s
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

export function answerSlottingChat(question: string, ctx: SlottingChatContext): SlottingChatAnswer {
  const q = n(question);
  const tools: string[] = [];
  if (!ctx.layout) {
    return { text: "لا يوجد مخزن ثلاثي الأبعاد بعد. أنشئه من إعداد المخزن للذكاء الاصطناعي أولاً.", toolsUsed: [] };
  }
  const layout = ctx.layout;

  if (/ابعاد|بعد|مساحه المخزن|مساحة المخزن/.test(q)) {
    tools.push("getWarehouseDimensions");
    return {
      text: `أبعاد المخزن ${layout.lengthMm / 1000}×${layout.widthMm / 1000}×${layout.heightMm / 1000} م. أدنى ممر ${layout.aisleMinMm} مم.`,
      toolsUsed: tools,
    };
  }
  if (/رفوف|رacks|getRacks/.test(q) || /كام رف/.test(q)) {
    tools.push("getRacks");
    return {
      text: `عدد الرفوف ${layout.racks.length}.`,
      bullets: layout.racks.slice(0, 12).map((r) => `${r.code} — ${r.levels.length} مستويات`),
      toolsUsed: tools,
    };
  }
  if (/باك|بن|bins/.test(q)) {
    tools.push("getBins");
    const bins = allBins(layout);
    return { text: `عدد الباكيات ${bins.length}.`, toolsUsed: tools };
  }
  if (/افضل|مكان|سكن|slot/.test(q)) {
    tools.push("findBestSlot");
    const item = ctx.items[0];
    if (!item) return { text: "لا توجد منتجات بانتظار التسكين لحساب أفضل مكان.", toolsUsed: tools };
    const ranked = rankBinsForItem(layout, item, emptyOccupancy(), "balanced", 5);
    return {
      text: ranked.length
        ? `أفضل 5 أماكن لـ «${item.name}» من محرك التقييم:`
        : "لا يوجد باكية تستوعب هذا الصنف بالأبعاد والوزن.",
      bullets: ranked.map((r, i) => `${i + 1}) ${r.code} — درجة ${r.score.toFixed(1)} — ${r.reasons[0] || ""}`),
      toolsUsed: tools,
    };
  }
  if (/تحقق|validate|يصلح/.test(q)) {
    tools.push("validatePlacement");
    const loc = ctx.locations[0];
    const item = ctx.items[0];
    if (!loc || !item) return { text: "حدد صنفاً وموقعاً للتحقق.", toolsUsed: tools };
    const found = findBin(layout, loc.binId);
    if (!found) return { text: "الباكية غير موجودة في المخطط.", toolsUsed: tools };
    const r = validatePlacement(layout, item, found.bin, 0, 0);
    return {
      text: r.ok ? "الموقع صالح حسب محرك التحقق." : "الموقع غير صالح.",
      bullets: [...r.errors, ...r.warnings],
      toolsUsed: tools,
    };
  }
  if (/مسار|picking|التقاط/.test(q)) {
    tools.push("calculatePickPath");
    const bins = allBins(layout);
    if (bins.length < 2) return { text: "لا توجد باكيات كافية لحساب مسار.", toolsUsed: tools };
    const path = calculatePickPath(layout, bins[0].id, bins[Math.min(bins.length - 1, 3)].id);
    return { text: `أقصر مسار بين عيّنتين = ${(path.distanceMm / 1000).toFixed(1)} م (A* على شبكة الممرات).`, toolsUsed: tools };
  }
  if (/استغلال|util|امتلاء/.test(q)) {
    tools.push("analyzeWarehouseUtilization");
    const bins = allBins(layout);
    const cap = bins.reduce((s, b) => s + (b.maxVolumeMm3 || volumeMm3(b.lengthMm, b.widthMm, b.heightMm)), 0);
    return {
      text: `سعة الباكيات ${(cap / 1e9).toFixed(2)} م³ على ${bins.length} باكية و${layout.racks.length} رف.`,
      toolsUsed: tools,
    };
  }
  if (/فارغ|empty/.test(q)) {
    tools.push("findEmptySpaces");
    const bins = allBins(layout);
    return { text: `الباكيات المتاحة للتعبئة: ${bins.length} (حسب المخطط الحالي).`, toolsUsed: tools };
  }
  if (/تحسين|optimize|تسكين تلقائي/.test(q)) {
    tools.push("runSlottingOptimization");
    const mode: SlottingMode = /سريع/.test(q) ? "fast" : /مساح/.test(q) ? "space" : /التقاط/.test(q) ? "picking" : /اعاده|إعادة/.test(q) ? "reorg" : "balanced";
    const plan = optimizeSlotting({ layout, items: ctx.items, mode });
    return {
      text: `خطة التسكين (${mode}) سكّنت ${plan.placements.length} صنفاً بمتوسط درجة ${plan.score.toFixed(1)}.`,
      bullets: plan.placements.slice(0, 8).map((p) => `${p.name} → ${findBin(layout, p.binId)?.bin.code || p.binId}`),
      toolsUsed: tools,
    };
  }
  return {
    text: "اسأل عن الأبعاد، الرفوف، أفضل مكان، التحقق، المسار، الاستغلال، أو شغّل التسكين التلقائي. الأرقام تخرج من المحرك فقط.",
    toolsUsed: ["help"],
  };
}
