import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

const WORKSPACE = Deno.env.get("ERP_WORKSPACE_ID") || "eltemna-group";
const OWNER_SALT = Deno.env.get("OWNER_PASSWORD_SALT") || "eltemna-erp-owner-v1";
const MAX_BODY_BYTES = 24_576;
const MAX_QUESTION = 2000;
const MAX_ANSWER = 6000;
const MAX_FACTS = 40;
const MAX_FACT_LEN = 400;
const POST_LIMIT = 20;
const GET_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

type ProviderId = "openai" | "huggingface" | "gemini";
type ErpRole = "admin" | "hr" | "employee";

const SYSTEM_GENERATE = `أنت مساعد نظام ERP عربي اسمه «شات AI السيستم».
تولّد رداً واضحاً على سؤال المستخدم بالعامية المصرية الفصيحة المختلطة، اعتماداً على حقائق محسوبة من بيانات النظام فقط.

قواعد صارمة:
- ممنوع اختراع أو تعديل أي رقم أو اسم أو تاريخ غير موجود في الحقائق.
- لو المعلومة مش موجودة في الحقائق، قول إنها غير متوفرة في بيانات النظام واقترح سؤالاً أقرب.
- اذكر طريقة التوقع أو مصدر الرقم لو موجودة في الحقائق.
- الرد من 4 إلى 10 أسطر، مرتب ومباشر، بدون اعتذار أو مقدمات طويلة.`;

const SYSTEM_POLISH = `أنت مساعد نظام ERP عربي. أعد صياغة الإجابة المحسوبة بأسلوب واضح.
ممنوع تغيير أي رقم. لو معلومة غير موجودة قل إنها غير متوفرة. الرد بالعامية المصرية المختصرة.`;

const rateHits = new Map<string, { count: number; resetAt: number }>();

function env(name: string) {
  return String(Deno.env.get(name) || "").trim();
}

function json(data: unknown, status = 200, extra?: HeadersInit) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

function jwtSecret() {
  return (
    Deno.env.get("SUPABASE_JWT_SECRET") ||
    Deno.env.get("JWT_SECRET") ||
    Deno.env.get("SB_JWT_SECRET") ||
    Deno.env.get("OWNER_PASSWORD_SALT") ||
    OWNER_SALT
  );
}

function b64urlToBytes(part: string) {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function parseJwt(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function verifyAccessJwt(token: string) {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return null;
  const data = `${h}.${p}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(jwtSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const sig = b64urlToBytes(s);
  const ok = await crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(data));
  if (!ok) return null;
  const claims = parseJwt(token);
  if (!claims) return null;
  if (Number(claims.exp || 0) < Math.floor(Date.now() / 1000)) return null;
  return claims;
}

function bearerToken(req: Request) {
  const header = req.headers.get("authorization") || "";
  return header.replace(/^Bearer\s+/i, "").trim();
}

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip") ||
    "unknown";
}

function rateLimit(key: string, max: number) {
  const now = Date.now();
  if (rateHits.size > 4000) {
    for (const [id, row] of rateHits) {
      if (now > row.resetAt) rateHits.delete(id);
    }
    if (rateHits.size > 4000) rateHits.clear();
  }
  const entry = rateHits.get(key);
  if (!entry || now > entry.resetAt) {
    rateHits.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true, retryAfter: 0 };
  }
  entry.count += 1;
  if (entry.count > max) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { ok: true, retryAfter: 0 };
}

function adminClient() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function asList(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  return [];
}

async function readKv(key: string): Promise<unknown> {
  const sb = adminClient();
  const { data } = await sb
    .from("erp_sync_kv")
    .select("value")
    .eq("workspace_id", WORKSPACE)
    .eq("storage_key", key)
    .maybeSingle();
  const raw = data?.value;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

async function hrHasManageAi(claims: Record<string, unknown>) {
  const employeeId = String(claims.employee_id || "").trim().toLowerCase();
  const email = String(claims.email || "").trim().toLowerCase();
  const staff = asList(await readKv("erp_hr_staff_accounts_v1"));
  const row = staff.find((item) => {
    const id = String(item.id || "").trim().toLowerCase();
    const login = String(item.loginEmail || "").trim().toLowerCase();
    return (employeeId && id === employeeId) || (email && (login === email || id === email));
  });
  if (!row || !row.permissions || typeof row.permissions !== "object") return false;
  return (row.permissions as Record<string, unknown>).manageAi === true;
}

async function authorizeErp(req: Request) {
  const token = bearerToken(req);
  if (!token) return { ok: false as const, status: 401, error: "unauthorized" };
  const claims = await verifyAccessJwt(token);
  if (!claims) return { ok: false as const, status: 401, error: "unauthorized" };
  const role = String(claims.app_role || "") as ErpRole | "";
  if (role !== "admin" && role !== "hr") {
    return { ok: false as const, status: 403, error: "forbidden" };
  }
  if (String(claims.role || "") === "anon") {
    return { ok: false as const, status: 401, error: "unauthorized" };
  }
  if (role === "hr") {
    try {
      if (!(await hrHasManageAi(claims))) {
        return { ok: false as const, status: 403, error: "forbidden" };
      }
    } catch {
      return { ok: false as const, status: 403, error: "forbidden" };
    }
  }
  const sessionKey = String(claims.session_id || claims.sub || token.slice(-12));
  return { ok: true as const, role, sessionKey };
}

function configuredProviders() {
  const openai = Boolean(env("OPENAI_API_KEY"));
  const huggingface = Boolean(env("HF_TOKEN") || env("HUGGINGFACE_API_KEY"));
  const gemini = Boolean(env("GEMINI_API_KEY") || env("GOOGLE_API_KEY"));
  return { openai, huggingface, gemini };
}

function pickProvider(): ProviderId | null {
  const prefer = env("AI_PROVIDER").toLowerCase() || "auto";
  const cfg = configuredProviders();
  if (prefer === "openai" && cfg.openai) return "openai";
  if ((prefer === "huggingface" || prefer === "hf") && cfg.huggingface) return "huggingface";
  if (prefer === "gemini" && cfg.gemini) return "gemini";
  if (cfg.openai) return "openai";
  if (cfg.huggingface) return "huggingface";
  if (cfg.gemini) return "gemini";
  return null;
}

async function callOpenAI(system: string, user: string) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env("OPENAI_API_KEY")}`,
    },
    body: JSON.stringify({
      model: env("OPENAI_MODEL") || "gpt-4o-mini",
      temperature: 0.3,
      max_tokens: 800,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!r.ok) throw new Error(`openai_${r.status}`);
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function callHuggingFace(system: string, user: string) {
  const key = env("HF_TOKEN") || env("HUGGINGFACE_API_KEY");
  const model = env("HF_MODEL") || "Qwen/Qwen2.5-7B-Instruct";
  const r = await fetch("https://router.huggingface.co/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 800,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!r.ok) throw new Error(`huggingface_${r.status}`);
  const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function callGemini(system: string, user: string) {
  const key = env("GEMINI_API_KEY") || env("GOOGLE_API_KEY");
  const model = env("GEMINI_MODEL") || "gemini-2.0-flash";
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
      }),
    },
  );
  if (!r.ok) throw new Error(`gemini_${r.status}`);
  const data = (await r.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const auth = await authorizeErp(req);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const limit = req.method === "POST" ? POST_LIMIT : GET_LIMIT;
  const limited = rateLimit(`${auth.sessionKey}:${req.method}`, limit);
  if (!limited.ok) {
    return json({ ok: false, error: "rate_limited" }, 429, { "Retry-After": String(limited.retryAfter) });
  }

  if (req.method === "GET") {
    const providers = configuredProviders();
    return json({
      ok: true,
      providers,
      active: pickProvider(),
      models: {
        openai: env("OPENAI_MODEL") || "gpt-4o-mini",
        huggingface: env("HF_MODEL") || "Qwen/Qwen2.5-7B-Instruct",
        gemini: env("GEMINI_MODEL") || "gemini-2.0-flash",
      },
    });
  }

  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);

  let rawBody = "";
  try {
    rawBody = await req.text();
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }
  if (rawBody.length > MAX_BODY_BYTES) return json({ ok: false, error: "payload_too_large" }, 413);

  let body: { question?: string; answer?: string; facts?: string[]; mode?: string } = {};
  try {
    body = rawBody ? (JSON.parse(rawBody) as typeof body) : {};
  } catch {
    return json({ ok: false, error: "invalid_json" }, 400);
  }

  const question = String(body.question ?? "").slice(0, MAX_QUESTION);
  const localAnswer = String(body.answer ?? "").slice(0, MAX_ANSWER);
  const facts = Array.isArray(body.facts)
    ? body.facts.slice(0, MAX_FACTS).map((f) => String(f).slice(0, MAX_FACT_LEN))
    : [];
  const mode = body.mode === "polish" ? "polish" : "generate";

  if (!question) return json({ ok: false, error: "missing_question" }, 400);

  const provider = pickProvider();
  if (!provider) return json({ ok: false, error: "no_provider_key" });

  const system = mode === "polish" ? SYSTEM_POLISH : SYSTEM_GENERATE;
  const userPrompt =
    mode === "polish"
      ? `سؤال المستخدم: ${question}

الإجابة المحسوبة:
${localAnswer}

الحقائق:
${facts.map((f, i) => `${i + 1}. ${f}`).join("\n")}

أعد صياغة الإجابة بنفس الأرقام.`
      : `سؤال المستخدم: ${question}

تحليل النظام (حقائق ملزمة):
${localAnswer}

تفاصيل إضافية:
${facts.map((f, i) => `${i + 1}. ${f}`).join("\n") || "لا تفاصيل إضافية."}

ولّد الرد النهائي بالعربية اعتماداً على هذه الحقائق فقط.`;

  const cfg = configuredProviders();
  const order: ProviderId[] = [provider];
  for (const p of ["openai", "huggingface", "gemini"] as const) {
    if (cfg[p] && !order.includes(p)) order.push(p);
  }

  let lastError = "empty";
  for (const current of order) {
    try {
      const text =
        current === "openai"
          ? await callOpenAI(system, userPrompt)
          : current === "huggingface"
            ? await callHuggingFace(system, userPrompt)
            : await callGemini(system, userPrompt);
      if (text) return json({ ok: true, text, provider: current });
      lastError = "empty";
    } catch (e) {
      lastError = e instanceof Error ? e.message : "unknown";
    }
  }

  return json({ ok: false, provider, error: lastError });
});
