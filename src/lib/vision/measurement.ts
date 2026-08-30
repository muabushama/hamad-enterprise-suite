/**
 * Computer Vision للقياس — طبقة مستقلة تماماً عن محرك التحميل.
 * وظيفتها: صورة/فيديو/موديل 3D → أبعاد بالمليمتر + ثقة + هامش خطأ.
 * القرار الهندسي (المكان والاتجاه) مسؤولية محرك التحسين وليس هذه الطبقة.
 */
import type { ProductMeasurementSource } from "@/lib/productCatalogStorage";

/** مراجع القياس المعروفة — الأبعاد بالمليمتر */
export type ScaleReferenceId = "a4_long" | "a4_short" | "a5_long" | "ruler_30" | "credit_card" | "aruco_100" | "custom";

export type ScaleReference = {
  id: ScaleReferenceId;
  label: string;
  /** الطول الحقيقي للمرجع بالمليمتر */
  realMm: number;
  /** دقة المرجع — تؤثر على هامش الخطأ */
  precision: "high" | "medium" | "low";
};

export const SCALE_REFERENCES: ScaleReference[] = [
  { id: "a4_long", label: "ورقة A4 — الضلع الطويل (297 mm)", realMm: 297, precision: "high" },
  { id: "a4_short", label: "ورقة A4 — الضلع القصير (210 mm)", realMm: 210, precision: "high" },
  { id: "a5_long", label: "ورقة A5 — الضلع الطويل (210 mm)", realMm: 210, precision: "high" },
  { id: "ruler_30", label: "مسطرة 30 سم (300 mm)", realMm: 300, precision: "high" },
  { id: "credit_card", label: "بطاقة بنكية — الطول (85.6 mm)", realMm: 85.6, precision: "high" },
  { id: "aruco_100", label: "ماركر ArUco 100 mm", realMm: 100, precision: "high" },
  { id: "custom", label: "مرجع مخصص — أدخل الطول بنفسك", realMm: 0, precision: "medium" },
];

export type Point = { x: number; y: number };

export type BoundingBox = { x: number; y: number; width: number; height: number };

export type DetectionResult = {
  box: BoundingBox;
  /** نسبة البكسلات المصنّفة كمنتج داخل الصورة */
  coverage: number;
  /** جودة العزل عن الخلفية 0-1 */
  separation: number;
  /** أبعاد الصورة */
  imageWidth: number;
  imageHeight: number;
  /** صورة القناع للعرض */
  maskDataUrl?: string;
};

/** عرض مقروء لمصدر القياس */
export const MEASUREMENT_SOURCE_LABEL: Record<ProductMeasurementSource, string> = {
  manual: "إدخال يدوي",
  supplier: "بيانات المورد",
  cad: "ملف CAD",
  ai_image: "قياس بالصورة",
  ai_video: "قياس بالفيديو",
  scan_3d: "مسح ثلاثي الأبعاد",
  estimated_cbm: "تقديري من CBM",
};

export type MeasurementView = "front" | "side" | "top";

export const VIEW_LABEL: Record<MeasurementView, string> = {
  front: "منظر أمامي (الطول × الارتفاع)",
  side: "منظر جانبي (العرض × الارتفاع)",
  top: "منظر أعلى (الطول × العرض)",
};

export type ViewMeasurement = {
  view: MeasurementView;
  /** البعد الأفقي في الصورة بالمليمتر */
  horizontalMm: number;
  /** البعد الرأسي في الصورة بالمليمتر */
  verticalMm: number;
  mmPerPixel: number;
  hasReference: boolean;
  separation: number;
  sourceName: string;
};

export type MeasurementResult = {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** 0-100 */
  confidence: number;
  errorMm: number;
  source: ProductMeasurementSource;
  /** شرح عربي لطريقة الوصول للنتيجة */
  notes: string[];
  estimated: boolean;
};

/* ============================ اكتشاف المنتج في الصورة ============================ */

/**
 * عزل المنتج عن الخلفية بتقدير لون الخلفية من الحدود ثم Bounding Box
 * للبكسلات المختلفة عنها. تقنية حتمية لا تحتاج موديل ولا سيرفر.
 */
export function detectObject(
  image: HTMLImageElement | HTMLCanvasElement,
  opts: { threshold?: number; maxSide?: number } = {}
): DetectionResult | null {
  const maxSide = opts.maxSide ?? 900;
  const srcW = "naturalWidth" in image ? image.naturalWidth : image.width;
  const srcH = "naturalHeight" in image ? image.naturalHeight : image.height;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const at = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return [data[i], data[i + 1], data[i + 2]] as [number, number, number];
  };

  // لون الخلفية = متوسط إطار بعرض 3% من الصورة
  const border = Math.max(2, Math.round(Math.min(w, h) * 0.03));
  let br = 0;
  let bg = 0;
  let bb = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const onBorder = x < border || y < border || x >= w - border || y >= h - border;
      if (!onBorder) continue;
      const [r, g, b] = at(x, y);
      br += r;
      bg += g;
      bb += b;
      n++;
    }
  }
  if (!n) return null;
  br /= n;
  bg /= n;
  bb /= n;

  const threshold = opts.threshold ?? 42;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let fgCount = 0;
  let diffSum = 0;

  // إحصاء الصفوف والأعمدة لتصفية الضوضاء
  const rowCount = new Uint32Array(h);
  const colCount = new Uint32Array(w);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = at(x, y);
      const diff = Math.sqrt((r - br) ** 2 + (g - bg) ** 2 + (b - bb) ** 2);
      diffSum += diff;
      if (diff > threshold) {
        fgCount++;
        rowCount[y]++;
        colCount[x]++;
      }
    }
  }

  if (fgCount < w * h * 0.005) return null;

  // نتجاهل الصفوف/الأعمدة التي تحتوي أقل من 2% من البكسلات — ضوضاء وظلال
  const rowMin = Math.max(2, Math.round(w * 0.02));
  const colMin = Math.max(2, Math.round(h * 0.02));
  for (let y = 0; y < h; y++) {
    if (rowCount[y] >= rowMin) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  for (let x = 0; x < w; x++) {
    if (colCount[x] >= colMin) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
  }
  if (maxX < 0 || maxY < 0) return null;

  const avgDiff = diffSum / (w * h);
  const separation = Math.max(0, Math.min(1, avgDiff / 90));

  // نعيد الإحداثيات لمقياس الصورة الأصلي
  const inv = 1 / scale;
  return {
    box: {
      x: minX * inv,
      y: minY * inv,
      width: (maxX - minX + 1) * inv,
      height: (maxY - minY + 1) * inv,
    },
    coverage: fgCount / (w * h),
    separation,
    imageWidth: srcW,
    imageHeight: srcH,
  };
}

/** مقياس التحويل من مسافة مرجعية مرسومة على الصورة */
export function mmPerPixelFromReference(a: Point, b: Point, realMm: number): number {
  const px = Math.hypot(b.x - a.x, b.y - a.y);
  if (px <= 0 || realMm <= 0) return 0;
  return realMm / px;
}

/** قياس منظر واحد */
export function measureView(params: {
  view: MeasurementView;
  detection: DetectionResult;
  mmPerPixel: number;
  hasReference: boolean;
  sourceName: string;
}): ViewMeasurement {
  const { detection, mmPerPixel } = params;
  return {
    view: params.view,
    horizontalMm: Math.round(detection.box.width * mmPerPixel),
    verticalMm: Math.round(detection.box.height * mmPerPixel),
    mmPerPixel,
    hasReference: params.hasReference,
    separation: detection.separation,
    sourceName: params.sourceName,
  };
}

/**
 * دمج المناظر في أبعاد مجسم واحد.
 * منظر واحد → البعد الثالث مقدَّر بأقل الأبعاد المقيسة وبثقة منخفضة.
 */
export function combineViews(
  views: ViewMeasurement[],
  source: ProductMeasurementSource
): MeasurementResult | null {
  if (!views.length) return null;

  const notes: string[] = [];
  const lengths: number[] = [];
  const widths: number[] = [];
  const heights: number[] = [];

  for (const v of views) {
    if (v.view === "front") {
      lengths.push(v.horizontalMm);
      heights.push(v.verticalMm);
    } else if (v.view === "side") {
      widths.push(v.horizontalMm);
      heights.push(v.verticalMm);
    } else {
      lengths.push(v.horizontalMm);
      widths.push(v.verticalMm);
    }
    notes.push(
      `${VIEW_LABEL[v.view]}: ${v.horizontalMm} × ${v.verticalMm} mm من ${v.sourceName}${
        v.hasReference ? "" : " (بدون مرجع قياس)"
      }`
    );
  }

  const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);

  let lengthMm = avg(lengths);
  let widthMm = avg(widths);
  let heightMm = avg(heights);

  const measuredAxes = [lengthMm, widthMm, heightMm].filter((v) => v > 0).length;
  const knownDims = [lengthMm, widthMm, heightMm].filter((v) => v > 0);
  const fallback = knownDims.length ? Math.round(Math.min(...knownDims)) : 0;

  if (!lengthMm) {
    lengthMm = fallback;
    notes.push("الطول غير مقيس — قُدّر بأصغر بعد مقيس");
  }
  if (!widthMm) {
    widthMm = fallback;
    notes.push("العرض (العمق) غير مقيس — قُدّر بأصغر بعد مقيس؛ ارفع منظراً جانبياً لدقة أعلى");
  }
  if (!heightMm) {
    heightMm = fallback;
    notes.push("الارتفاع غير مقيس — قُدّر بأصغر بعد مقيس");
  }

  if (!lengthMm || !widthMm || !heightMm) return null;

  const withReference = views.filter((v) => v.hasReference).length;
  const avgSeparation = views.reduce((s, v) => s + v.separation, 0) / views.length;

  /* الثقة: مرجع القياس هو العامل الأساسي، ثم عدد المحاور المقيسة، ثم جودة العزل */
  let confidence = 30;
  if (withReference > 0) confidence += 34;
  if (withReference >= 2) confidence += 8;
  confidence += Math.min(18, measuredAxes * 6);
  confidence += Math.round(avgSeparation * 14);
  if (views.length >= 2) confidence += 5;
  if (views.length >= 3) confidence += 5;
  confidence = Math.max(25, Math.min(withReference ? 96 : 62, confidence));

  const maxDim = Math.max(lengthMm, widthMm, heightMm);
  const errorFactor = withReference ? (views.length >= 2 ? 0.025 : 0.045) : 0.16;
  const errorMm = Math.max(3, Math.round(maxDim * errorFactor));

  if (!withReference) {
    notes.unshift("لا يوجد مرجع قياس في الصور — الأبعاد تقديرية");
  }

  return {
    lengthMm,
    widthMm,
    heightMm,
    confidence,
    errorMm,
    source,
    notes,
    estimated: withReference === 0,
  };
}

/* ============================ استخراج إطارات الفيديو ============================ */

export async function extractVideoFrames(
  file: File,
  count = 6
): Promise<Array<{ time: number; dataUrl: string }>> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.src = url;
  video.muted = true;
  video.playsInline = true;

  const frames: Array<{ time: number; dataUrl: string }> = [];

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("تعذر قراءة الفيديو"));
    });

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0) throw new Error("مدة الفيديو غير معروفة");

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 900 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("تعذر تهيئة الرسم");

    for (let i = 0; i < count; i++) {
      const time = (duration * (i + 0.5)) / count;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          resolve();
        };
        video.addEventListener("seeked", onSeeked);
        video.currentTime = time;
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({ time, dataUrl: canvas.toDataURL("image/jpeg", 0.86) });
    }
  } finally {
    URL.revokeObjectURL(url);
  }

  return frames;
}

/* ============================ الموديلات ثلاثية الأبعاد ============================ */

export type Model3dMeasurement = {
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  /** وحدة الملف المفترضة */
  assumedUnit: "m" | "cm" | "mm";
  triangles?: number;
  notes: string[];
};

const MODEL_EXTENSIONS = ["glb", "gltf", "obj", "stl", "ply"] as const;
export type Model3dExtension = (typeof MODEL_EXTENSIONS)[number];

export function model3dExtension(fileName: string): Model3dExtension | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return (MODEL_EXTENSIONS as readonly string[]).includes(ext) ? (ext as Model3dExtension) : null;
}

/**
 * يقرأ أبعاد الـBounding Box من ملف 3D.
 * الملفات لا تحمل الوحدة دائماً، فنستنتجها من حجم المجسم:
 * أبعاد أقل من 10 → أمتار، أقل من 1000 → سنتيمترات، غير ذلك → مليمترات.
 */
export async function measureModel3d(file: File): Promise<Model3dMeasurement> {
  const ext = model3dExtension(file.name);
  if (!ext) throw new Error("امتداد غير مدعوم — المدعوم: GLB, GLTF, OBJ, STL, PLY");

  const THREE = await import("three");
  const buffer = await file.arrayBuffer();
  let object: import("three").Object3D | null = null;

  if (ext === "glb" || ext === "gltf") {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buffer, "");
    object = gltf.scene;
  } else if (ext === "obj") {
    const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
    const loader = new OBJLoader();
    object = loader.parse(new TextDecoder().decode(buffer));
  } else if (ext === "stl") {
    const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
    const geometry = new STLLoader().parse(buffer);
    object = new THREE.Mesh(geometry);
  } else {
    const { PLYLoader } = await import("three/examples/jsm/loaders/PLYLoader.js");
    const geometry = new PLYLoader().parse(buffer);
    object = new THREE.Mesh(geometry);
  }

  if (!object) throw new Error("تعذر قراءة الموديل");

  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  box.getSize(size);

  let triangles = 0;
  object.traverse((child) => {
    const mesh = child as import("three").Mesh;
    const geo = mesh.geometry as import("three").BufferGeometry | undefined;
    if (geo?.attributes?.position) {
      triangles += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
    }
  });

  const maxDim = Math.max(size.x, size.y, size.z);
  let factor = 1;
  let assumedUnit: Model3dMeasurement["assumedUnit"] = "mm";
  if (maxDim > 0 && maxDim < 10) {
    factor = 1000;
    assumedUnit = "m";
  } else if (maxDim < 1000) {
    factor = 10;
    assumedUnit = "cm";
  }

  const dims = [size.x * factor, size.y * factor, size.z * factor].map((v) => Math.max(1, Math.round(v)));
  // في three المحور Y هو الرأسي — نحوّله لارتفاع ونستخدم X/Z للطول والعرض
  const lengthMm = Math.max(dims[0], dims[2]);
  const widthMm = Math.min(dims[0], dims[2]);
  const heightMm = dims[1];

  return {
    lengthMm,
    widthMm,
    heightMm,
    assumedUnit,
    triangles: Math.round(triangles),
    notes: [
      `Bounding Box الفعلي للموديل: ${dims[0]} × ${dims[1]} × ${dims[2]} mm`,
      `الوحدة المستنتجة من الملف: ${assumedUnit === "m" ? "متر" : assumedUnit === "cm" ? "سنتيمتر" : "مليمتر"}`,
      triangles ? `عدد المثلثات: ${Math.round(triangles).toLocaleString("ar-EG")}` : "",
    ].filter(Boolean),
  };
}

export function model3dToResult(m: Model3dMeasurement): MeasurementResult {
  return {
    lengthMm: m.lengthMm,
    widthMm: m.widthMm,
    heightMm: m.heightMm,
    confidence: m.assumedUnit === "mm" ? 92 : 97,
    errorMm: Math.max(1, Math.round(Math.max(m.lengthMm, m.widthMm, m.heightMm) * 0.005)),
    source: "cad",
    notes: m.notes,
    estimated: false,
  };
}

/** وصف مقروء للنتيجة */
export function describeMeasurement(r: MeasurementResult): string {
  return `${r.lengthMm} × ${r.widthMm} × ${r.heightMm} mm ± ${r.errorMm} mm — ثقة ${r.confidence}%`;
}
