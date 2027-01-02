import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};

const WORKSPACE = Deno.env.get("ERP_WORKSPACE_ID") || "eltemna-group";
const OWNER_SALT = Deno.env.get("OWNER_PASSWORD_SALT") || "eltemna-erp-owner-v1";
const OWNER_HASH =
  Deno.env.get("OWNER_ADMIN_PASSWORD_HASH") ||
  "d79b603d14a8fa432596973dc57baf5a658ff7033e6511793731859cf507ab82";
const ACCOUNT_SALT = "eltemna-erp-account-v1";
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CHALLENGE_TTL_MS = 90_000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function adminClient() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip") ||
    "";
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashAccountPassword(password: string) {
  return sha256Hex(`${ACCOUNT_SALT}:${password}`);
}

async function hashOwnerPassword(password: string) {
  return sha256Hex(`${OWNER_SALT}:${password}`);
}

function supabaseUrl() {
  return String(Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
}

function serviceRoleKey() {
  return String(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "");
}

function anonKey() {
  return String(Deno.env.get("SUPABASE_ANON_KEY") || "");
}

function ownerAdminEmail() {
  return (Deno.env.get("OWNER_ADMIN_EMAIL") || "pixel01tech@gmail.com").toLowerCase();
}

function asAuthEmail(login: string, fallbackId?: string | null) {
  const s = String(login || "").trim().toLowerCase();
  if (s.includes("@")) return s;
  const id = String(fallbackId || "user").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "user";
  return `${id}@users.eltemna-group.local`;
}

async function authAdminJson(path: string, init: RequestInit = {}) {
  const res = await fetch(`${supabaseUrl()}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey(),
      Authorization: `Bearer ${serviceRoleKey()}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = new Error(String(json.msg || json.message || json.error_description || json.error || "auth admin failed"));
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  return json;
}

async function issueGoTrueAccess(email: string, meta: Record<string, unknown>) {
  try {
    await authAdminJson("/admin/users", {
      method: "POST",
      body: JSON.stringify({ email, email_confirm: true, app_metadata: meta }),
    });
  } catch (error) {
    const status = Number((error as { status?: number }).status || 0);
    if (status !== 422 && status !== 400) throw error;
  }
  const preview = await authAdminJson("/admin/generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "magiclink", email }),
  });
  const userId = String(preview.id || (preview.user as { id?: string } | undefined)?.id || "");
  if (userId) {
    await authAdminJson(`/admin/users/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ app_metadata: meta, email_confirm: true }),
    });
  }
  const link = await authAdminJson("/admin/generate_link", {
    method: "POST",
    body: JSON.stringify({ type: "magiclink", email }),
  });
  const hashed = String(
    link.hashed_token || (link.properties as { hashed_token?: string } | undefined)?.hashed_token || "",
  );
  if (!hashed) throw new Error("تعذر إنشاء جلسة الخادم");
  const verified = await fetch(`${supabaseUrl()}/auth/v1/verify`, {
    method: "POST",
    headers: {
      apikey: anonKey(),
      Authorization: `Bearer ${anonKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: "magiclink", token_hash: hashed }),
  });
  const session = (await verified.json().catch(() => ({}))) as {
    access_token?: string;
    session?: { access_token?: string };
    msg?: string;
    error_description?: string;
  };
  const accessToken = session.access_token || session.session?.access_token || "";
  if (!verified.ok || !accessToken) {
    throw new Error(session.msg || session.error_description || "تعذر تأكيد جلسة الخادم");
  }
  return accessToken;
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function asList(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value as Array<Record<string, unknown>>;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(obj.employees)) return obj.employees as Array<Record<string, unknown>>;
    if (Array.isArray(obj.items)) return obj.items as Array<Record<string, unknown>>;
    if (Array.isArray(obj.staff)) return obj.staff as Array<Record<string, unknown>>;
  }
  return [];
}

function norm(s: unknown) {
  return String(s || "").trim().toLowerCase();
}

async function lookupSecrets(sb: ReturnType<typeof adminClient>, login: string) {
  const { data, error } = await sb.rpc("erp_lookup_auth_secret", {
    p_workspace: WORKSPACE,
    p_login: login,
  });
  if (error) {
    console.error("lookup secret", error.message);
    return [] as Array<Record<string, unknown>>;
  }
  return asList(data);
}

async function passwordMatchesHash(input: string, hash: string) {
  if (!hash) return false;
  return timingSafeEqual(await hashAccountPassword(input), hash);
}

async function verifyEmployeePassword(sb: ReturnType<typeof adminClient>, login: string, password: string) {
  const needle = norm(login);
  const secrets = await lookupSecrets(sb, login);
  const secret = secrets.find((row) =>
    row.subject_type === "employee" || row.subject_type === "portal",
  ) || secrets[0];
  if (!secret) return null;
  if (!(await passwordMatchesHash(password, String(secret.password_hash || "")))) return null;
  const subjectId = String(secret.subject_id || "");
  const { data: emp } = await sb
    .from("erp_employees")
    .select("id,name,login_email,status")
    .eq("workspace_id", WORKSPACE)
    .eq("id", subjectId)
    .maybeSingle();
  if (!emp && secret.subject_type === "portal") {
    const { data: byEmail } = await sb
      .from("erp_employees")
      .select("id,name,login_email,status")
      .eq("workspace_id", WORKSPACE)
      .ilike("login_email", needle)
      .maybeSingle();
    if (!byEmail) return null;
    return { id: String(byEmail.id), name: String(byEmail.name || ""), loginEmail: String(byEmail.login_email || login) };
  }
  if (!emp) return null;
  return {
    id: String(emp.id),
    name: String(emp.name || ""),
    loginEmail: String(emp.login_email || secret.login_email || login),
  };
}

async function verifyHr(sb: ReturnType<typeof adminClient>, login: string, password: string) {
  const secrets = await lookupSecrets(sb, login);
  const secret = secrets.find((row) => row.subject_type === "staff") || secrets[0];
  if (!secret) return null;
  if (!(await passwordMatchesHash(password, String(secret.password_hash || "")))) return null;
  const { data: row } = await sb
    .from("erp_hr_staff_accounts")
    .select("id,name,login_email,permissions,access_scope")
    .eq("workspace_id", WORKSPACE)
    .eq("id", String(secret.subject_id || ""))
    .maybeSingle();
  if (!row) return null;
  return {
    id: String(row.id || ""),
    name: String(row.name || ""),
    loginEmail: String(row.login_email || login),
    permissions: row.permissions || {},
    accessScope: row.access_scope || {},
  };
}

function sessionMeta(args: {
  role: string;
  employeeId?: string | null;
  deviceId?: string | null;
  permissions?: Record<string, unknown>;
  accessScope?: Record<string, unknown>;
}) {
  return {
    workspace_id: WORKSPACE,
    workspace: WORKSPACE,
    app_role: args.role,
    employee_id: args.employeeId || "",
    staff_id: args.role === "hr" ? args.employeeId || "" : "",
    device_id: args.deviceId || "",
    permissions: args.permissions || {},
    access_scope: args.accessScope || {},
  };
}

async function mintSession(
  sb: ReturnType<typeof adminClient>,
  args: {
    role: "admin" | "hr" | "employee";
    employeeId?: string | null;
    deviceId?: string | null;
    subEmail: string;
    permissions?: Record<string, unknown>;
    accessScope?: Record<string, unknown>;
  },
) {
  const refreshToken = randomToken();
  const refreshHash = await sha256Hex(refreshToken);
  const sessionId = crypto.randomUUID();
  const { error } = await sb.from("erp_access_sessions").insert({
    id: sessionId,
    employee_id: args.employeeId || null,
    role: args.role,
    device_id: args.deviceId || null,
    refresh_token_hash: refreshHash,
    expires_at: new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
  });
  if (error) console.error("mintSession insert", error.message);
  const accessToken = await issueGoTrueAccess(
    asAuthEmail(args.subEmail, args.employeeId || args.role),
    sessionMeta(args),
  );
  return { accessToken, refreshToken, sessionId };
}

function derToJose(der: Uint8Array) {
  let i = 0;
  if (der[i++] !== 0x30) throw new Error("der");
  let seqLen = der[i++];
  if (seqLen & 0x80) {
    const n = seqLen & 0x7f;
    seqLen = 0;
    for (let j = 0; j < n; j += 1) seqLen = (seqLen << 8) | der[i++];
  }
  if (der[i++] !== 0x02) throw new Error("der r");
  const rLen = der[i++];
  let r = der.slice(i, i + rLen);
  i += rLen;
  if (der[i++] !== 0x02) throw new Error("der s");
  const sLen = der[i++];
  let s = der.slice(i, i + sLen);
  while (r.length > 32 && r[0] === 0) r = r.slice(1);
  while (s.length > 32 && s[0] === 0) s = s.slice(1);
  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}

function spkiFromPemOrB64(input: string) {
  const cleaned = input.replace(/-----BEGIN PUBLIC KEY-----/g, "").replace(/-----END PUBLIC KEY-----/g, "").replace(/\s+/g, "");
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyEcdsa(publicKeyPem: string, payloadJson: string, signatureB64: string) {
  const key = await crypto.subtle.importKey(
    "spki",
    spkiFromPemOrB64(publicKeyPem),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const sigBin = Uint8Array.from(atob(signatureB64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const jose = sigBin.length === 64 ? sigBin : derToJose(sigBin);
  return crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    jose,
    new TextEncoder().encode(payloadJson),
  );
}

async function requireAdmin(req: Request) {
  const header = req.headers.get("authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "");
  if (!token || token === anonKey()) return null;
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: { apikey: anonKey(), Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = (await res.json().catch(() => ({}))) as {
    id?: string;
    email?: string;
    app_metadata?: Record<string, unknown>;
  };
  const meta = user.app_metadata || {};
  if (String(meta.app_role || "") !== "admin") return null;
  return { ...meta, email: user.email, sub: user.id };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const sb = adminClient();
  const ip = clientIp(req);
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_json", message: "طلب غير صالح" }, 400);
  }
  const op = String(body.op || "");
  try {
    if (op === "adminLogin" || op === "hrLogin" || op === "staffLogin") {
      const login = String(body.login || body.email || "");
      const password = String(body.password || "");
      if (op !== "hrLogin") {
        const ownerHash = await hashOwnerPassword(password);
        const ownerEmail = ownerAdminEmail();
        if (norm(login) === ownerEmail && timingSafeEqual(ownerHash, OWNER_HASH)) {
          const minted = await mintSession(sb, { role: "admin", subEmail: ownerEmail });
          return json({ ...minted, role: "admin" });
        }
        if (op === "adminLogin") return json({ error: "invalid", message: "بيانات الدخول غير صحيحة" }, 401);
      }
      const hr = await verifyHr(sb, login, password);
      if (!hr) return json({ error: "invalid", message: "بيانات الدخول غير صحيحة" }, 401);
      const minted = await mintSession(sb, {
        role: "hr",
        employeeId: hr.id,
        subEmail: hr.loginEmail,
        permissions: hr.permissions as Record<string, unknown>,
        accessScope: hr.accessScope as Record<string, unknown>,
      });
      return json({ ...minted, role: "hr", employeeId: hr.id });
    }

    if (op === "employeePasswordLogin") {
      if (Deno.env.get("ERP_ENFORCE_DEVICE_BIND") === "true") {
        return json({ error: "device_required", message: "يلزم جهاز معتمد" }, 403);
      }
      const login = String(body.login || body.email || "");
      const password = String(body.password || "");
      const emp = await verifyEmployeePassword(sb, login, password);
      if (!emp) return json({ error: "invalid", message: "بيانات الدخول غير صحيحة" }, 401);
      const minted = await mintSession(sb, { role: "employee", employeeId: emp.id, subEmail: emp.loginEmail });
      return json({ ...minted, role: "employee", employeeId: emp.id });
    }

    if (op === "employeeChallenge") {
      const login = String(body.login || body.email || "");
      const password = String(body.password || "");
      const emp = await verifyEmployeePassword(sb, login, password);
      if (!emp) return json({ error: "invalid", message: "بيانات الدخول غير صحيحة" }, 401);
      const { data: device } = await sb
        .from("erp_employee_devices")
        .select("id, key_id, public_key, status")
        .eq("employee_id", emp.id)
        .eq("status", "active")
        .maybeSingle();
      const action = device ? "login" : "register";
      const nonce = randomToken();
      const exp = Math.floor((Date.now() + CHALLENGE_TTL_MS) / 1000);
      const { data: challenge, error } = await sb
        .from("erp_device_challenges")
        .insert({
          employee_id: emp.id,
          action,
          nonce,
          expires_at: new Date(exp * 1000).toISOString(),
          public_key_thumbprint: device?.key_id || null,
        })
        .select("id")
        .single();
      if (error || !challenge) return json({ error: "challenge", message: "تعذر إنشاء التحدي" }, 500);
      return json({
        challengeId: challenge.id,
        nonce,
        exp,
        action,
        employeeId: emp.id,
        keyId: device?.key_id || "",
      });
    }

    if (op === "employeeFinish") {
      const challengeId = String(body.challengeId || "");
      const publicKey = String(body.publicKey || "");
      const keyId = String(body.keyId || "");
      const signature = String(body.signature || "");
      const payloadJson = String(body.payloadJson || "");
      const { data: challenge } = await sb
        .from("erp_device_challenges")
        .select("*")
        .eq("id", challengeId)
        .maybeSingle();
      if (!challenge || challenge.consumed_at) return json({ error: "replay", message: "التحدي غير صالح" }, 401);
      if (new Date(challenge.expires_at).getTime() < Date.now()) {
        return json({ error: "expired", message: "انتهت صلاحية التحدي" }, 401);
      }
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(payloadJson) as Record<string, unknown>;
      } catch {
        return json({ error: "payload", message: "حمولة غير صالحة" }, 400);
      }
      if (
        String(parsed.employeeId) !== String(challenge.employee_id) ||
        String(parsed.action) !== String(challenge.action) ||
        String(parsed.challengeId) !== String(challenge.id) ||
        String(parsed.nonce) !== String(challenge.nonce) ||
        Number(parsed.exp) !== Math.floor(new Date(challenge.expires_at).getTime() / 1000)
      ) {
        return json({ error: "bound", message: "التحدي غير مطابق" }, 401);
      }
      const ok = await verifyEcdsa(publicKey, payloadJson, signature);
      if (!ok) return json({ error: "sig", message: "توقيع الجهاز مرفوض" }, 401);

      await sb.from("erp_device_challenges").update({ consumed_at: new Date().toISOString() }).eq("id", challengeId);

      let deviceId = "";
      if (challenge.action === "register") {
        const { data: inserted, error } = await sb
          .from("erp_employee_devices")
          .insert({
            employee_id: challenge.employee_id,
            public_key: publicKey,
            key_id: keyId,
            device_model: String(body.deviceModel || ""),
            android_version: String(body.androidVersion || ""),
            first_ip: ip,
            last_ip: ip,
            last_login_at: new Date().toISOString(),
            status: "active",
          })
          .select("id")
          .single();
        if (error) {
          if (String(error.code) === "23505") {
            return json({ error: "device_bound", message: "هذا الحساب مربوط بجهاز آخر. اطلب من الإدارة إعادة التعيين." }, 409);
          }
          return json({ error: "register", message: "تعذر تسجيل الجهاز" }, 500);
        }
        deviceId = inserted.id;
      } else {
        const { data: device } = await sb
          .from("erp_employee_devices")
          .select("*")
          .eq("employee_id", challenge.employee_id)
          .eq("status", "active")
          .maybeSingle();
        if (!device) return json({ error: "no_device", message: "لا يوجد جهاز مسجل" }, 401);
        if (device.key_id !== keyId && device.public_key !== publicKey) {
          return json({ error: "device_bound", message: "هذا الحساب مربوط بجهاز آخر. اطلب من الإدارة إعادة التعيين." }, 409);
        }
        if (device.public_key !== publicKey) {
          return json({ error: "device_bound", message: "هذا الحساب مربوط بجهاز آخر. اطلب من الإدارة إعادة التعيين." }, 409);
        }
        deviceId = device.id;
        await sb
          .from("erp_employee_devices")
          .update({ last_ip: ip, last_login_at: new Date().toISOString() })
          .eq("id", device.id);
      }

      const minted = await mintSession(sb, {
        role: "employee",
        employeeId: challenge.employee_id,
        deviceId,
        subEmail: String(challenge.employee_id),
      });
      return json({ ...minted, role: "employee", employeeId: challenge.employee_id, deviceId });
    }

    if (op === "refresh") {
      const refreshToken = String(body.refreshToken || "");
      const refreshHash = await sha256Hex(refreshToken);
      const { data: session } = await sb
        .from("erp_access_sessions")
        .select("*")
        .eq("refresh_token_hash", refreshHash)
        .maybeSingle();
      if (!session || session.revoked_at) return json({ error: "revoked", message: "الجلسة منتهية" }, 401);
      if (new Date(session.expires_at).getTime() < Date.now()) return json({ error: "expired", message: "الجلسة منتهية" }, 401);
      if (session.role === "employee") {
        const { data: device } = await sb
          .from("erp_employee_devices")
          .select("status")
          .eq("id", session.device_id)
          .maybeSingle();
        if (!device || device.status !== "active") return json({ error: "device", message: "الجهاز ملغى" }, 401);
      }
      const nextRefresh = randomToken();
      const nextHash = await sha256Hex(nextRefresh);
      await sb
        .from("erp_access_sessions")
        .update({ refresh_token_hash: nextHash, expires_at: new Date(Date.now() + REFRESH_TTL_MS).toISOString() })
        .eq("id", session.id);
      let permissions: Record<string, unknown> = {};
      let accessScope: Record<string, unknown> = {};
      let subEmail = ownerAdminEmail();
      if (session.role === "hr" && session.employee_id) {
        const { data: staff } = await sb
          .from("erp_hr_staff_accounts")
          .select("login_email,permissions,access_scope")
          .eq("workspace_id", WORKSPACE)
          .eq("id", session.employee_id)
          .maybeSingle();
        permissions = (staff?.permissions as Record<string, unknown>) || {};
        accessScope = (staff?.access_scope as Record<string, unknown>) || {};
        subEmail = String(staff?.login_email || session.employee_id);
      } else if (session.role === "employee" && session.employee_id) {
        const { data: emp } = await sb
          .from("erp_employees")
          .select("login_email")
          .eq("workspace_id", WORKSPACE)
          .eq("id", session.employee_id)
          .maybeSingle();
        subEmail = String(emp?.login_email || session.employee_id);
      } else if (session.role !== "admin") {
        subEmail = String(session.employee_id || session.role);
      }
      const accessToken = await issueGoTrueAccess(
        asAuthEmail(subEmail, session.employee_id || session.role),
        sessionMeta({
          role: session.role,
          employeeId: session.employee_id,
          deviceId: session.device_id,
          permissions,
          accessScope,
        }),
      );
      return json({
        accessToken,
        refreshToken: nextRefresh,
        role: session.role,
        employeeId: session.employee_id,
        deviceId: session.device_id,
      });
    }

    if (op === "logout") {
      const refreshToken = String(body.refreshToken || "");
      if (refreshToken) {
        const refreshHash = await sha256Hex(refreshToken);
        await sb
          .from("erp_access_sessions")
          .update({ revoked_at: new Date().toISOString() })
          .eq("refresh_token_hash", refreshHash);
      }
      return json({ ok: true });
    }

    if (op === "adminResetDevice") {
      const admin = await requireAdmin(req);
      if (!admin) return json({ error: "forbidden", message: "غير مصرح" }, 403);
      const employeeId = String(body.employeeId || "");
      if (!employeeId) return json({ error: "employee", message: "معرف الموظف مطلوب" }, 400);
      await sb.from("erp_employee_devices").update({ status: "revoked" }).eq("employee_id", employeeId).eq("status", "active");
      await sb.from("erp_access_sessions").update({ revoked_at: new Date().toISOString() }).eq("employee_id", employeeId).is("revoked_at", null);
      return json({ ok: true });
    }

    if (op === "deviceStatus") {
      const admin = await requireAdmin(req);
      if (!admin) return json({ error: "forbidden", message: "غير مصرح" }, 403);
      const employeeId = String(body.employeeId || "");
      const { data: device } = await sb
        .from("erp_employee_devices")
        .select("id, employee_id, device_model, android_version, registered_at, last_login_at, last_ip, status")
        .eq("employee_id", employeeId)
        .eq("status", "active")
        .maybeSingle();
      return json({ device: device || null });
    }

    return json({ error: "unknown_op", message: "عملية غير معروفة" }, 400);
  } catch (error) {
    return json({ error: "server", message: error instanceof Error ? error.message : "خطأ في الخادم" }, 500);
  }
});
