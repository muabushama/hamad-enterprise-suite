import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { ContainerLoad, LoadWarning, PackedBlock } from "@/lib/container/engineTypes";
import { boxesOverlap, overlapAreaXY } from "@/lib/container/geometry";
import { computeWeightDistribution } from "@/lib/container/weight";
import { fmtKg } from "@/lib/container/units";

export type ValidationStatus = "valid" | "warning" | "invalid";

export type ValidationCheck = {
  id: string;
  label: string;
  status: ValidationStatus;
  message: string;
};

export type ValidationReport = {
  status: ValidationStatus;
  checks: ValidationCheck[];
  warnings: LoadWarning[];
};

const MIN_SUPPORT_RATIO = 0.7;

/** المدقّقات العشرة على خطة تحميل حاوية واحدة */
export function validateContainerLoad(
  blocks: PackedBlock[],
  container: ContainerType,
  opts: { minSupportRatio?: number } = {}
): ValidationReport {
  const minSupport = opts.minSupportRatio ?? MIN_SUPPORT_RATIO;
  const checks: ValidationCheck[] = [];

  checks.push(checkDimensions(blocks, container));
  checks.push(checkBoundaries(blocks, container));
  checks.push(checkCollisions(blocks));
  checks.push(checkDoor(blocks, container));
  checks.push(checkWeight(blocks, container));
  checks.push(checkStacking(blocks));
  checks.push(checkSupportRatio(blocks, minSupport));
  checks.push(checkOrientation(blocks));
  checks.push(checkWeightDistribution(blocks, container));
  checks.push(checkCenterOfGravity(blocks, container));

  const status: ValidationStatus = checks.some((c) => c.status === "invalid")
    ? "invalid"
    : checks.some((c) => c.status === "warning")
      ? "warning"
      : "valid";

  const warnings: LoadWarning[] = checks
    .filter((c) => c.status !== "valid")
    .map((c) => ({
      level: c.status === "invalid" ? "error" : "warning",
      message: `${c.label}: ${c.message}`,
    }));

  return { status, checks, warnings };
}

function ok(id: string, label: string, message: string): ValidationCheck {
  return { id, label, status: "valid", message };
}

function checkDimensions(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const bad = blocks.filter(
    (b) => b.itemL > c.innerLengthMm || b.itemW > c.innerWidthMm || b.itemH > c.innerHeightMm
  );
  if (bad.length) {
    return {
      id: "dimension",
      label: "تدقيق الأبعاد",
      status: "invalid",
      message: `${bad.length} صنف أبعاده أكبر من الأبعاد الداخلية (${bad.map((b) => b.sku).join(", ")})`,
    };
  }
  return ok("dimension", "تدقيق الأبعاد", "كل الأصناف تناسب الأبعاد الداخلية");
}

function checkBoundaries(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const outside = blocks.filter(
    (b) =>
      b.x < 0 ||
      b.y < 0 ||
      b.z < 0 ||
      b.x + b.blockL > c.innerLengthMm + 1 ||
      b.y + b.blockW > c.innerWidthMm + 1 ||
      b.z + b.blockH > c.innerHeightMm + 1
  );
  if (outside.length) {
    return {
      id: "boundary",
      label: "تدقيق الحدود",
      status: "invalid",
      message: `${outside.length} كتلة خارج حدود الحاوية أو تخترق الجدار`,
    };
  }
  return ok("boundary", "تدقيق الحدود", "لا يوجد خروج عن حدود الحاوية");
}

function checkCollisions(blocks: PackedBlock[]): ValidationCheck {
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const a = blocks[i];
      const b = blocks[j];
      if (
        boxesOverlap(
          { x: a.x, y: a.y, z: a.z, l: a.blockL, w: a.blockW, h: a.blockH },
          { x: b.x, y: b.y, z: b.z, l: b.blockL, w: b.blockW, h: b.blockH }
        )
      ) {
        return {
          id: "collision",
          label: "تدقيق التصادم",
          status: "invalid",
          message: `تصادم بين ${a.name} و ${b.name}`,
        };
      }
    }
  }
  return ok("collision", "تدقيق التصادم", "لا يوجد تصادم بين الأصناف");
}

function checkDoor(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const needRotation: string[] = [];
  const blocked: string[] = [];
  for (const b of blocks) {
    const passesAsPlaced = b.itemW <= c.doorWidthMm && b.itemH <= c.doorHeightMm;
    if (passesAsPlaced) continue;
    const dims = [b.itemL, b.itemW, b.itemH].sort((x, y) => x - y);
    const canPass = dims[0] <= Math.min(c.doorWidthMm, c.doorHeightMm) && dims[1] <= Math.max(c.doorWidthMm, c.doorHeightMm);
    if (canPass) needRotation.push(b.sku);
    else blocked.push(b.sku);
  }
  if (blocked.length) {
    return {
      id: "door",
      label: "تدقيق فتحة الباب",
      status: "invalid",
      message: `${blocked.length} صنف لا يمر من فتحة الباب (${blocked.slice(0, 4).join(", ")})`,
    };
  }
  if (needRotation.length) {
    return {
      id: "door",
      label: "تدقيق فتحة الباب",
      status: "warning",
      message: `${needRotation.length} صنف يحتاج تدويراً عند الإدخال من الباب`,
    };
  }
  return ok("door", "تدقيق فتحة الباب", "كل الأصناف تمر من فتحة الباب");
}

function checkWeight(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const total = blocks.reduce((s, b) => s + b.totalWeightKg, 0);
  if (total > c.maxPayloadKg) {
    return {
      id: "weight",
      label: "تدقيق الوزن",
      status: "invalid",
      message: `تجاوز الحمولة المسموحة بمقدار ${fmtKg(total - c.maxPayloadKg)}`,
    };
  }
  const util = c.maxPayloadKg > 0 ? (total / c.maxPayloadKg) * 100 : 0;
  if (util > 97) {
    return {
      id: "weight",
      label: "تدقيق الوزن",
      status: "warning",
      message: `الوزن على الحد الأقصى تقريباً (${util.toFixed(1)}%)`,
    };
  }
  return ok("weight", "تدقيق الوزن", `الوزن ${fmtKg(total)} من ${fmtKg(c.maxPayloadKg)}`);
}

function checkStacking(blocks: PackedBlock[]): ValidationCheck {
  for (const below of blocks) {
    const top = below.z + below.blockH;
    for (const above of blocks) {
      if (above === below) continue;
      if (above.z !== top) continue;
      const area = overlapAreaXY(
        { x: above.x, y: above.y, l: above.blockL, w: above.blockW },
        { x: below.x, y: below.y, l: below.blockL, w: below.blockW }
      );
      if (area <= 0) continue;
      if (!below.stackable) {
        return {
          id: "stacking",
          label: "تدقيق التكديس",
          status: "invalid",
          message: `${above.name} موضوع فوق ${below.name} وهو غير قابل للتكديس`,
        };
      }
      if (below.fragile) {
        return {
          id: "stacking",
          label: "تدقيق التكديس",
          status: "invalid",
          message: `${above.name} موضوع فوق صنف قابل للكسر (${below.name})`,
        };
      }
    }
    if (below.maxWeightAboveKg) {
      const limit = below.maxWeightAboveKg * below.nx * below.ny;
      if (below.weightAboveKg > limit + 0.5) {
        return {
          id: "stacking",
          label: "تدقيق التكديس",
          status: "invalid",
          message: `الوزن فوق ${below.name} يتجاوز المسموح بمقدار ${fmtKg(below.weightAboveKg - limit)}`,
        };
      }
    }
  }
  return ok("stacking", "تدقيق التكديس", "التكديس مطابق لقيود الأصناف");
}

function checkSupportRatio(blocks: PackedBlock[], minSupport: number): ValidationCheck {
  const floating: string[] = [];
  for (const b of blocks) {
    if (b.z <= 0) continue;
    const footprint = b.blockL * b.blockW;
    let supported = 0;
    for (const other of blocks) {
      if (other === b) continue;
      if (other.z + other.blockH !== b.z) continue;
      supported += overlapAreaXY(
        { x: b.x, y: b.y, l: b.blockL, w: b.blockW },
        { x: other.x, y: other.y, l: other.blockL, w: other.blockW }
      );
    }
    if (supported / footprint < minSupport) floating.push(b.sku);
  }
  if (floating.length) {
    return {
      id: "support",
      label: "تدقيق الإسناد",
      status: "invalid",
      message: `${floating.length} كتلة إسنادها غير كافٍ (${floating.slice(0, 4).join(", ")})`,
    };
  }
  return ok("support", "تدقيق الإسناد", "كل الكتل مسنودة بشكل كافٍ");
}

function checkOrientation(blocks: PackedBlock[]): ValidationCheck {
  const bad = blocks.filter((b) => b.keepUpright && b.orientation !== "LWH" && b.orientation !== "WLH");
  if (bad.length) {
    return {
      id: "orientation",
      label: "تدقيق الاتجاه",
      status: "invalid",
      message: `${bad.length} صنف يجب أن يبقى رأسياً وتم تدويره (${bad.map((b) => b.sku).join(", ")})`,
    };
  }
  return ok("orientation", "تدقيق الاتجاه", "اتجاهات الأصناف مطابقة للقيود");
}

function checkWeightDistribution(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const dist = computeWeightDistribution(blocks, c);
  if (dist.status === "bad") {
    return { id: "distribution", label: "تدقيق توزيع الوزن", status: "invalid", message: dist.message };
  }
  if (dist.status === "review") {
    return { id: "distribution", label: "تدقيق توزيع الوزن", status: "warning", message: dist.message };
  }
  return ok("distribution", "تدقيق توزيع الوزن", dist.message);
}

function checkCenterOfGravity(blocks: PackedBlock[], c: ContainerType): ValidationCheck {
  const dist = computeWeightDistribution(blocks, c);
  const heightRatio = c.innerHeightMm > 0 ? dist.cog.z / c.innerHeightMm : 0;
  if (heightRatio > 0.6) {
    return {
      id: "cog",
      label: "تدقيق مركز الثقل",
      status: "invalid",
      message: `مركز الثقل مرتفع جداً (${(heightRatio * 100).toFixed(1)}% من ارتفاع الحاوية) — انقل الثقيل للأسفل`,
    };
  }
  if (heightRatio > 0.48) {
    return {
      id: "cog",
      label: "تدقيق مركز الثقل",
      status: "warning",
      message: `مركز الثقل مرتفع (${(heightRatio * 100).toFixed(1)}%) — يفضل إنزال الأصناف الثقيلة`,
    };
  }
  return ok(
    "cog",
    "تدقيق مركز الثقل",
    `مركز الثقل عند ${(heightRatio * 100).toFixed(1)}% من الارتفاع`
  );
}

/** تدقيق نقلة يدوية واحدة داخل العارض */
export function validateManualPlacement(params: {
  blocks: PackedBlock[];
  moving: PackedBlock;
  container: ContainerType;
  minSupportRatio?: number;
}): { status: ValidationStatus; messages: string[] } {
  const { blocks, moving, container } = params;
  const others = blocks.filter((b) => b.id !== moving.id);
  const messages: string[] = [];
  let status: ValidationStatus = "valid";

  const box = { x: moving.x, y: moving.y, z: moving.z, l: moving.blockL, w: moving.blockW, h: moving.blockH };

  if (box.x < 0 || box.y < 0 || box.z < 0) {
    messages.push("المنتج خارج الحاوية");
    status = "invalid";
  }
  if (box.x + box.l > container.innerLengthMm + 1 || box.y + box.w > container.innerWidthMm + 1) {
    messages.push("المنتج يخترق جدار الحاوية");
    status = "invalid";
  }
  if (box.z + box.h > container.innerHeightMm + 1) {
    messages.push("تجاوز الارتفاع الداخلي للحاوية");
    status = "invalid";
  }
  for (const b of others) {
    if (boxesOverlap(box, { x: b.x, y: b.y, z: b.z, l: b.blockL, w: b.blockW, h: b.blockH })) {
      messages.push(`اصطدام بـ ${b.name}`);
      status = "invalid";
      break;
    }
  }
  if (moving.itemW > container.doorWidthMm || moving.itemH > container.doorHeightMm) {
    const dims = [moving.itemL, moving.itemW, moving.itemH].sort((a, b) => a - b);
    if (dims[0] > Math.min(container.doorWidthMm, container.doorHeightMm)) {
      messages.push("المنتج لا يمر من فتحة الباب");
      status = "invalid";
    } else if (status !== "invalid") {
      messages.push("يحتاج تدويراً عند الإدخال من الباب");
      status = "warning";
    }
  }

  const totalWeight = others.reduce((s, b) => s + b.totalWeightKg, 0) + moving.totalWeightKg;
  if (totalWeight > container.maxPayloadKg) {
    messages.push(
      `هذا التعديل أدى إلى تجاوز الوزن المسموح للحاوية بـ ${fmtKg(totalWeight - container.maxPayloadKg)}`
    );
    status = "invalid";
  }

  if (box.z > 0) {
    const footprint = box.l * box.w;
    let supported = 0;
    for (const b of others) {
      if (b.z + b.blockH !== box.z) continue;
      const area = overlapAreaXY(
        { x: box.x, y: box.y, l: box.l, w: box.w },
        { x: b.x, y: b.y, l: b.blockL, w: b.blockW }
      );
      if (area <= 0) continue;
      if (!b.stackable) {
        messages.push(`${b.name} غير قابل للتكديس — لا يمكن وضع منتج فوقه`);
        status = "invalid";
      } else if (b.fragile) {
        messages.push(`${b.name} قابل للكسر — لا يمكن وضع منتج فوقه`);
        status = "invalid";
      }
      supported += area;
    }
    const ratio = supported / footprint;
    if (ratio < (params.minSupportRatio ?? MIN_SUPPORT_RATIO)) {
      messages.push(`الإسناد غير كافٍ (${(ratio * 100).toFixed(0)}%)`);
      if (status !== "invalid") status = ratio < 0.35 ? "invalid" : "warning";
    }
  }

  if (moving.keepUpright && moving.orientation !== "LWH" && moving.orientation !== "WLH") {
    messages.push("هذا المنتج يجب أن يبقى رأسياً");
    status = "invalid";
  }

  if (!messages.length) messages.push("الوضع صالح");
  return { status, messages };
}

/** تحذيرات مجمّعة لحاوية محمّلة */
export function collectLoadWarnings(load: ContainerLoad): LoadWarning[] {
  return validateContainerLoad(load.blocks, load.container).warnings;
}
