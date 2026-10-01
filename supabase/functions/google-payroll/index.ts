import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
};

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/** ar_EG بيعتبر "12187.48" نص في USER_ENTERED — نكتب JSON number عشان DIVIDE يشتغل */
function cellForSheetsValues(cell: unknown): string | number {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  const text = String(cell ?? "");
  if (text.startsWith("=")) return text;
  const trimmed = text.trim();
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return text;
}

function gridForSheetsValues(values: unknown): Array<Array<string | number>> {
  if (!Array.isArray(values)) return [];
  return values.map((row) => (Array.isArray(row) ? row.map(cellForSheetsValues) : []));
}

function cellDataForCreate(cell: unknown) {
  const normalized = cellForSheetsValues(cell);
  if (typeof normalized === "number") return { userEnteredValue: { numberValue: normalized } };
  if (normalized.startsWith("=")) return { userEnteredValue: { formulaValue: normalized } };
  return { userEnteredValue: { stringValue: normalized } };
}

function env(name: string) {
  return Deno.env.get(name) || "";
}

function configured() {
  return Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
}

function supabaseAdmin() {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });
}

async function readBody(req: Request) {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function loadToken(workspace: string) {
  const { data } = await supabaseAdmin()
    .from("google_oauth_tokens")
    .select("email,account_name,refresh_token,access_token,access_expires_at,connected_at")
    .eq("workspace_id", workspace)
    .maybeSingle();
  return data;
}

async function saveToken(workspace: string, row: Record<string, unknown>) {
  await supabaseAdmin().from("google_oauth_tokens").upsert({
    workspace_id: workspace,
    ...row,
    updated_at: new Date().toISOString(),
  });
}

async function refreshAccess(workspace: string, refreshToken: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error(data.error_description || "تعذر تجديد توكن Google");
  const expires = new Date(Date.now() + Number(data.expires_in || 3500) * 1000).toISOString();
  await saveToken(workspace, { access_token: data.access_token, access_expires_at: expires, refresh_token: refreshToken });
  return String(data.access_token);
}

async function accessToken(workspace: string) {
  const row = await loadToken(workspace);
  if (!row?.refresh_token) throw new Error("حساب Google غير مربوط");
  if (row.access_token && row.access_expires_at && new Date(row.access_expires_at).getTime() > Date.now() + 30_000) {
    return String(row.access_token);
  }
  return refreshAccess(workspace, String(row.refresh_token));
}

async function googleFetch(workspace: string, url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const token = await accessToken(workspace);
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (res.status === 429 && attempt < 4) {
    await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
    return googleFetch(workspace, url, init, attempt + 1);
  }
  return res;
}

function callbackUrl(req: Request) {
  const configuredUrl = env("GOOGLE_OAUTH_REDIRECT");
  if (configuredUrl) return configuredUrl;
  const url = new URL(req.url);
  return `${url.origin}/functions/v1/google-payroll?action=oauth_callback`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "status";
  const body = req.method === "GET" ? Object.fromEntries(url.searchParams) : await readBody(req);
  const workspace = String(body.workspace || env("ERP_WORKSPACE_ID") || "eltemna-group");

  try {
    if (action === "status") {
      if (!configured()) return json({ ok: true, configured: false, connected: false });
      const row = await loadToken(workspace);
      return json({
        ok: true,
        configured: true,
        connected: Boolean(row?.refresh_token),
        email: row?.email,
        accountName: row?.account_name,
        connectedAt: row?.connected_at,
      });
    }

    if (action === "oauth_start") {
      if (!configured()) return json({ ok: false, configured: false, error: "أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في أسرار الـ backend" }, 400);
      const returnTo = String(body.returnTo || env("APP_URL") || "https://temna.online/admin/settings");
      const state = btoa(JSON.stringify({ workspace, returnTo }));
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.searchParams.set("client_id", env("GOOGLE_CLIENT_ID"));
      auth.searchParams.set("redirect_uri", callbackUrl(req));
      auth.searchParams.set("response_type", "code");
      auth.searchParams.set("access_type", "offline");
      auth.searchParams.set("prompt", "consent");
      auth.searchParams.set("scope", SCOPES);
      auth.searchParams.set("state", state);
      return json({ ok: true, url: auth.toString() });
    }

    if (action === "oauth_callback") {
      const code = String(body.code || url.searchParams.get("code") || "");
      const stateRaw = String(body.state || url.searchParams.get("state") || "");
      let returnTo = env("APP_URL") || "https://temna.online/admin/settings";
      let ws = workspace;
      try {
        const parsed = JSON.parse(atob(stateRaw));
        returnTo = parsed.returnTo || returnTo;
        ws = parsed.workspace || ws;
      } catch {
        /* ignore */
      }
      if (!code) return Response.redirect(`${returnTo}?google=error`, 302);
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env("GOOGLE_CLIENT_ID"),
          client_secret: env("GOOGLE_CLIENT_SECRET"),
          redirect_uri: callbackUrl(req),
          grant_type: "authorization_code",
        }),
      });
      const token = await tokenRes.json();
      if (!token.refresh_token && !token.access_token) return Response.redirect(`${returnTo}?google=error`, 302);
      const infoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      const info = await infoRes.json();
      await saveToken(ws, {
        email: info.email,
        account_name: info.name,
        refresh_token: token.refresh_token || (await loadToken(ws))?.refresh_token,
        access_token: token.access_token,
        access_expires_at: new Date(Date.now() + Number(token.expires_in || 3500) * 1000).toISOString(),
        connected_at: new Date().toISOString(),
      });
      return Response.redirect(`${returnTo.split("?")[0]}?google=ok`, 302);
    }

    if (action === "disconnect") {
      await supabaseAdmin().from("google_oauth_tokens").delete().eq("workspace_id", workspace);
      return json({ ok: true });
    }

    if (action === "sheets_create") {
      const title = String(body.title || "مرتبات");
      const values = Array.isArray(body.values) ? body.values : [];
      const res = await googleFetch(workspace, "https://sheets.googleapis.com/v4/spreadsheets", {
        method: "POST",
        body: JSON.stringify({
          properties: { title, locale: body.locale || "ar_EG", autoRecalc: "ON_CHANGE" },
          sheets: [
            {
              properties: {
                title: "المرتبات",
                rightToLeft: true,
                gridProperties: { frozenRowCount: 2, frozenColumnCount: 4 },
              },
              data: [
                {
                  startRow: 0,
                  startColumn: 0,
                  rowData: values.map((row: unknown[]) => ({
                    values: (row || []).map(cellDataForCreate),
                  })),
                },
              ],
            },
            { properties: { title: "تفاصيل الحسابات", rightToLeft: true } },
            { properties: { title: "الحضور", rightToLeft: true } },
            { properties: { title: "ملخص المرتبات", rightToLeft: true } },
          ],
        }),
      });
      const created = await res.json();
      if (!res.ok) return json({ ok: false, error: created.error?.message || "تعذر إنشاء الشيت" }, 400);
      const spreadsheetId = created.spreadsheetId as string;
      const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
      await googleFetch(workspace, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`, {
        method: "POST",
        body: JSON.stringify({
          requests: [
            { addFilter: { range: { sheetId, startRowIndex: 0, endRowIndex: 1 } } },
            {
              updateDimensionProperties: {
                range: { sheetId, dimension: "COLUMNS", startIndex: 0, endIndex: 2 },
                properties: { hiddenByUser: true },
                fields: "hiddenByUser",
              },
            },
            {
              addProtectedRange: {
                protectedRange: {
                  range: { sheetId, startRowIndex: 1, endRowIndex: 2 },
                  description: "column_key",
                  warningOnly: false,
                },
              },
            },
          ],
        }),
      });
      return json({
        ok: true,
        spreadsheetId,
        spreadsheetUrl: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
      });
    }

    if (action === "sheets_meta") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const drive = await googleFetch(workspace, `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?fields=modifiedTime,name`);
      const file = await drive.json();
      if (!drive.ok) return json({ ok: false, error: file.error?.message || "تعذر قراءة وقت التعديل" }, 400);
      return json({ ok: true, spreadsheetId, modifiedTime: file.modifiedTime, title: file.name });
    }

    if (action === "sheets_get") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const wantedTab = String(body.tab || "");
      const meta = await googleFetch(workspace, `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`);
      const info = await meta.json();
      if (!meta.ok) return json({ ok: false, error: info.error?.message || "تعذر قراءة الملف" }, 400);
      const allTitles = (info.sheets || []).map((s: { properties?: { title?: string } }) => s.properties?.title).filter(Boolean);
      const titles = wantedTab && allTitles.includes(wantedTab) ? [wantedTab] : allTitles;
      const ranges = titles.flatMap((title: string) => [
        `'${title}'!A1:AZ2`,
        `'${title}'!A3:AZ1000`,
      ]);
      const batch = await googleFetch(
        workspace,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${new URLSearchParams([
          ...ranges.map((range: string) => ["ranges", range]),
          ["valueRenderOption", "FORMULA"],
        ])}`,
      );
      const formulas = await batch.json();
      const effective = await googleFetch(
        workspace,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?${new URLSearchParams([
          ...ranges.map((range: string) => ["ranges", range]),
          ["valueRenderOption", "UNFORMATTED_VALUE"],
        ])}`,
      );
      const values = await effective.json();
      const drive = await googleFetch(workspace, `https://www.googleapis.com/drive/v3/files/${spreadsheetId}?fields=modifiedTime,name`);
      const file = await drive.json();
      const sheets = titles.map((title: string, i: number) => {
        const headerPack = formulas.valueRanges?.[i * 2]?.values || [];
        const dataFormulas = formulas.valueRanges?.[i * 2 + 1]?.values || [];
        const dataEffective = values.valueRanges?.[i * 2 + 1]?.values || [];
        return {
          title,
          headers: headerPack[0] || [],
          keyRow: headerPack[1] || [],
          rows: dataFormulas.map((row: string[], r: number) =>
            (row || []).map((input: string, c: number) => ({
              input: String(input ?? ""),
              formula: String(input ?? "").startsWith("=") ? String(input) : undefined,
              effective: String(dataEffective[r]?.[c] ?? input ?? ""),
            })),
          ),
        };
      });
      return json({
        ok: true,
        spreadsheetId,
        spreadsheetUrl: info.spreadsheetUrl,
        title: info.properties?.title || file.name,
        modifiedTime: file.modifiedTime,
        sheets,
      });
    }

    if (action === "sheets_update") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const tab = String(body.tab || "المرتبات");
      const values = gridForSheetsValues(body.values);
      const res = await googleFetch(
        workspace,
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
        {
          method: "POST",
          body: JSON.stringify({
            valueInputOption: "USER_ENTERED",
            data: [{ range: `'${tab}'!A1`, values }],
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) return json({ ok: false, error: data.error?.message || "تعذر تحديث الشيت" }, 400);
      const writtenRows = values.length;
      if (writtenRows > 0 && writtenRows < 1000) {
        const clearRange = `'${tab}'!A${writtenRows + 1}:AZ1000`;
        await googleFetch(
          workspace,
          `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(clearRange)}:clear`,
          { method: "POST", body: "{}" },
        );
      }
      return json({ ok: true });
    }

    if (action === "sheets_duplicate") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const title = String(body.title || "مرتبات");
      const res = await googleFetch(workspace, `https://www.googleapis.com/drive/v3/files/${spreadsheetId}/copy`, {
        method: "POST",
        body: JSON.stringify({ name: title }),
      });
      const copied = await res.json();
      if (!res.ok) return json({ ok: false, error: copied.error?.message || "تعذر نسخ الشيت" }, 400);
      return json({
        ok: true,
        spreadsheetId: copied.id,
        spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${copied.id}/edit`,
      });
    }

    return json({ ok: false, error: "unknown action" }, 400);
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "google payroll failed" }, 500);
  }
});
