import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { ProductMeasurementSource } from "@/lib/productCatalogStorage";

/** صنف مطلوب تحميله بكمية — مدخل المحرك */
export type ShipmentLine = {
  productId: string;
  sku: string;
  name: string;
  qty: number;
  /** أبعاد العبوة بالمليمتر */
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** وزن العبوة الواحدة بالكيلوجرام */
  weightKg: number;
  stackable: boolean;
  fragile: boolean;
  keepUpright: boolean;
  rotationAllowed: boolean;
  allowedOrientations: string[];
  maxStackHeightMm?: number;
  maxWeightAboveKg?: number;
  color?: string;
  imageUrl?: string;
  categoryPath?: string;
  supplierId?: string;
  measurementSource?: ProductMeasurementSource;
  measurementConfidence?: number;
  /** الأبعاد مستنتجة من CBM */
  estimated?: boolean;
};

/** اتجاه = تبديل محاور بأبعاد صريحة بالمليمتر */
export type Orientation = {
  code: string;
  l: number;
  w: number;
  h: number;
  /** دوران تقريبي للعرض فقط (درجات) */
  rotation: { x: number; y: number; z: number };
};

/** كتلة موضوعة = شبكة من نسخ نفس المنتج بنفس الاتجاه */
export type PackedBlock = {
  id: string;
  productId: string;
  sku: string;
  name: string;
  color?: string;
  imageUrl?: string;
  orientation: string;
  rotation: { x: number; y: number; z: number };
  /** أبعاد القطعة الواحدة بعد التدوير */
  itemL: number;
  itemW: number;
  itemH: number;
  /** عدد القطع على كل محور */
  nx: number;
  ny: number;
  nz: number;
  /** أصل الكتلة بالمليمتر (x طول الحاوية، y العرض، z الارتفاع) */
  x: number;
  y: number;
  z: number;
  blockL: number;
  blockW: number;
  blockH: number;
  count: number;
  unitWeightKg: number;
  totalWeightKg: number;
  stackable: boolean;
  fragile: boolean;
  keepUpright: boolean;
  maxStackHeightMm?: number;
  maxWeightAboveKg?: number;
  /** الوزن الواقع فوق هذه الكتلة */
  weightAboveKg: number;
  /** ترتيب التحميل */
  sequence: number;
};

/** قطعة مفردة للعرض في 3D والتقارير */
export type PlacedItem = {
  key: string;
  blockId: string;
  productId: string;
  sku: string;
  name: string;
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
  orientation: string;
  rotation: { x: number; y: number; z: number };
  weightKg: number;
  color?: string;
  sequence: number;
};

/** مساحة فارغة مكعبة */
export type FreeSpace = {
  x: number;
  y: number;
  z: number;
  l: number;
  w: number;
  h: number;
};

export type WeightDistribution = {
  frontKg: number;
  middleKg: number;
  rearKg: number;
  leftKg: number;
  rightKg: number;
  /** مركز الثقل بالمليمتر */
  cog: { x: number; y: number; z: number };
  /** انحراف مركز الثقل الطولي عن المنتصف % */
  lengthwiseOffsetPct: number;
  /** انحراف مركز الثقل العرضي عن المنتصف % */
  widthwiseOffsetPct: number;
  status: "balanced" | "review" | "bad";
  message: string;
};

export type LoadWarning = {
  level: "info" | "warning" | "error";
  message: string;
};

/** حاوية محمّلة */
export type ContainerLoad = {
  index: number;
  containerTypeId: string;
  containerName: string;
  container: ContainerType;
  blocks: PackedBlock[];
  freeSpaces: FreeSpace[];
  totalWeightKg: number;
  cargoCbm: number;
  containerCbm: number;
  volumeUtilization: number;
  weightUtilization: number;
  pieces: number;
  productCount: number;
  weightDistribution: WeightDistribution;
  warnings: LoadWarning[];
};

/** أسباب تعذر عدد حاويات معين */
export type InfeasibilityReason = {
  kind: "weight" | "volume" | "geometry" | "oversize";
  message: string;
  excessKg?: number;
  excessCbm?: number;
  blockingSkus?: string[];
};

export type OptimizationStrategy = "fast" | "balanced" | "accurate" | "deep";

export const STRATEGY_LABEL: Record<OptimizationStrategy, string> = {
  fast: "سريع",
  balanced: "متوازن",
  accurate: "دقيق",
  deep: "تحسين عميق",
};

export type OptimizationRequest = {
  lines: ShipmentLine[];
  containerTypes: ContainerType[];
  strategy: OptimizationStrategy;
  /** قصر الحل على نوع حاوية واحد */
  forceContainerTypeId?: string;
  /** محاولة الوصول لعدد حاويات محدد */
  targetContainers?: number;
  /** السماح بخلط أنواع الحاويات */
  allowMixedTypes?: boolean;
  /** نسبة الإسناد الأدنى أسفل القطعة 0-1 */
  minSupportRatio?: number;
};

export type OptimizationResult = {
  containers: ContainerLoad[];
  /** أصناف لم يتم تحميلها */
  unloaded: Array<{ sku: string; name: string; qty: number; reason: string }>;
  totalPieces: number;
  loadedPieces: number;
  totalWeightKg: number;
  totalCbm: number;
  volumeUtilization: number;
  weightUtilization: number;
  strategy: OptimizationStrategy;
  elapsedMs: number;
  /** مقارنة السيناريوهات المدروسة */
  scenarios: ScenarioSummary[];
  /** سبب عدم إمكانية عدد أقل */
  reductionReason?: InfeasibilityReason;
  /** أقل عدد نظري ممكن */
  theoreticalMin: number;
};

export type ScenarioSummary = {
  label: string;
  containerCount: number;
  typeIds: string[];
  volumeUtilization: number;
  weightUtilization: number;
  unusedCbm: number;
  loadedPieces: number;
  feasible: boolean;
  reason?: string;
  score: number;
};
