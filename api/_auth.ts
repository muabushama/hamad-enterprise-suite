import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * مصادقة مشتركة لنقاط الـ API.
 *
 * كانت كل النقاط مفتوحة: أي شخص يعرف اسم مساحة العمل يقرأ ويكتب كل بيانات
 * المؤسسة. التحقق يعتمد على رمز مشترك يُضبط في متغيّرات البيئة.
 *
 * ERP_API_TOKEN   — للنقاط التي يستدعيها التطبيق (المزامنة، الرفع، الدردشة)
 * ERP_ADMIN_TOKEN — للعمليات الإدارية (ترحيل قاعدة البيانات)
 *
 * إذا لم يُضبط الرمز تعمل النقطة مفتوحة كما كانت مع تحذير في السجل، حتى لا
 * ينقطع نشر قائم قبل ضبط المتغيّر. اضبطه في أقرب فرصة.
 */

function readToken(req: VercelRequest): string {
  const header = req.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  const custom = req.headers["x-erp-token"];
  if (typeof custom === "string") return custom.trim();
  return "";
}

/** مقارنة بزمن ثابت — المقارنة المباشرة تسرّب طول البادئة الصحيحة. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * يتحقق من الرمز ويردّ 401 عند الفشل.
 * @returns true إذا سُمح بمتابعة الطلب
 */
export function requireApiToken(
  req: VercelRequest,
  res: VercelResponse,
  variable: "ERP_API_TOKEN" | "ERP_ADMIN_TOKEN" = "ERP_API_TOKEN",
): boolean {
  const expected = process.env[variable];
  if (!expected) {
    console.warn(`[auth] ${variable} غير مضبوط — النقطة مفتوحة للجميع. اضبطه في متغيّرات البيئة.`);
    return true;
  }
  if (!timingSafeEqual(readToken(req), expected)) {
    res.status(401).json({ error: "unauthorized" });
    return false;
  }
  return true;
}

/** نافذة معدّل بسيطة في الذاكرة تحدّ من إساءة الاستخدام بين استدعاءات نفس النسخة. */
const hits = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(req: VercelRequest, res: VercelResponse, max = 60, windowMs = 60_000): boolean {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded || "unknown").split(",")[0].trim();
  const now = Date.now();
  const entry = hits.get(ip);

  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  if (entry.count > max) {
    res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
    res.status(429).json({ error: "too many requests" });
    return false;
  }
  return true;
}

/** نطاقات مسموح لها بالوصول — البديل عن Access-Control-Allow-Origin: * */
export function applyCors(req: VercelRequest, res: VercelResponse, methods = "GET,POST,OPTIONS") {
  const allowed = (process.env.ERP_ALLOWED_ORIGINS || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";

  if (allowed.length === 0) res.setHeader("Access-Control-Allow-Origin", "*");
  else if (allowed.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }

  res.setHeader("Access-Control-Allow-Methods", methods);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Erp-Token");
}
