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

const MAX_COLUMNS = 52;
const DATA_START_ROW = 3;
const TOTALS_NAME = /^(الاجمالي|اجمالي|الإجمالي|إجمالي|المجموع|total)$/i;

type Rgb = { red?: number; green?: number; blue?: number };
type SheetTab = { title: string; sheetId: number; columnCount?: number; rowCount?: number };
type SheetGrid = SheetTab & {
  headers: string[];
  keyRow: string[];
  input: unknown[][];
  effective: unknown[][];
  headerBg: string[];
  rowBg: string[];
};

function colIndexFromLetter(letter: string): number {
  let n = 0;
  for (const ch of letter.toUpperCase()) {
    if (ch < "A" || ch > "Z") break;
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n;
}

function rangeExtents(data: Array<{ range: string }>): { cols: number; rows: number } {
  let cols = 0;
  let rows = 0;
  for (const item of data) {
    const body = String(item.range || "").includes("!") ? String(item.range).split("!").pop() || "" : String(item.range || "");
    for (const cell of body.match(/[A-Z]+\d+/g) || []) {
      const m = cell.match(/^([A-Z]+)(\d+)$/);
      if (!m) continue;
      cols = Math.max(cols, colIndexFromLetter(m[1]));
      rows = Math.max(rows, Number(m[2]));
    }
  }
  return { cols, rows };
}

async function ensureSheetGrid(
  workspace: string,
  spreadsheetId: string,
  grid: SheetGrid,
  minCols: number,
  minRows: number,
) {
  const haveCols = Math.max(1, Number(grid.columnCount || 0));
  const haveRows = Math.max(1, Number(grid.rowCount || 0));
  const columnCount = Math.min(MAX_COLUMNS, Math.max(haveCols, minCols));
  const rowCount = Math.max(haveRows, minRows);
  if (columnCount <= haveCols && rowCount <= haveRows) return;
  await batchUpdate(workspace, spreadsheetId, [
    {
      updateSheetProperties: {
        properties: { sheetId: grid.sheetId, gridProperties: { columnCount, rowCount } },
        fields: "gridProperties.columnCount,gridProperties.rowCount",
      },
    },
  ]);
  grid.columnCount = columnCount;
  grid.rowCount = rowCount;
}

function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function a1(title: string, range: string) {
  return `'${title.replace(/'/g, "''")}'!${range}`;
}

function compactText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, "").trim();
}

function hexFromRgb(c?: Rgb | null): string {
  if (!c) return "";
  const parts = [c.red ?? 0, c.green ?? 0, c.blue ?? 0].map((v) => Math.max(0, Math.min(255, Math.round(v * 255))));
  if (parts.every((v) => v >= 250)) return "";
  return `#${parts.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** نفس تصنيف src/lib/sheetColors.ts — الأحمر حوالين 0° والأصفر 40°–70° */
function colorClass(hex: string): "red" | "yellow" | "" {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || "").trim());
  if (!m) return "";
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (max <= 0 || delta <= 0) return "";
  const sat = delta / max;
  let hue = 0;
  if (max === r) hue = 60 * (((g - b) / delta) % 6);
  else if (max === g) hue = 60 * ((b - r) / delta + 2);
  else hue = 60 * ((r - g) / delta + 4);
  if (hue < 0) hue += 360;
  if (sat < 0.15) return "";
  if ((hue >= 345 || hue <= 15) && max >= 0.4) return "red";
  if (hue >= 40 && hue <= 70 && max >= 0.6) return "yellow";
  return "";
}

/** لون الصف = اللون اللي مغطي نص الأعمدة الظاهرة على الأقل */
function dominantRowColor(cells: string[], from: number, to: number): string {
  const span = Math.max(1, to - from);
  const byClass = new Map<string, Map<string, number>>();
  for (let c = from; c < to; c += 1) {
    const hex = cells[c] || "";
    if (!hex) continue;
    const cls = colorClass(hex) || hex;
    const bucket = byClass.get(cls) || new Map<string, number>();
    bucket.set(hex, (bucket.get(hex) || 0) + 1);
    byClass.set(cls, bucket);
  }
  let best = "";
  let bestCount = 0;
  for (const bucket of byClass.values()) {
    const total = [...bucket.values()].reduce((a, b) => a + b, 0);
    if (total <= bestCount) continue;
    bestCount = total;
    best = [...bucket.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  return bestCount * 2 >= span ? best : "";
}

function isFilledLine(line: unknown[] | undefined, cols: number[]) {
  return cols.some((c) => c >= 0 && String(line?.[c] ?? "").trim());
}

function findColumn(grid: { headers: string[]; keyRow: string[] }, key: string, headerAliases: string[] = []) {
  const byKey = grid.keyRow.findIndex((k) => String(k ?? "").trim() === key);
  if (byKey >= 0) return byKey;
  const aliases = headerAliases.map(compactText).filter(Boolean);
  return grid.headers.findIndex((h) => aliases.includes(compactText(h)));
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

class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

function isInvalidGoogleGrant(data: { error?: string; error_description?: string }) {
  const text = `${data.error || ""} ${data.error_description || ""}`.toLowerCase();
  return /invalid_grant|expired|revoked|invalid_token|unauthorized/.test(text);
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
  if (!res.ok || !data.access_token) {
    if (isInvalidGoogleGrant(data)) {
      await saveToken(workspace, { access_token: null, access_expires_at: null });
      throw new GoogleAuthError("توكن Google منتهي أو ملغي — اضغط إعادة الاتصال بحساب Google");
    }
    throw new Error(data.error_description || "تعذر تجديد توكن Google");
  }
  const expires = new Date(Date.now() + Number(data.expires_in || 3500) * 1000).toISOString();
  await saveToken(workspace, { access_token: data.access_token, access_expires_at: expires, refresh_token: refreshToken });
  return String(data.access_token);
}

async function accessToken(workspace: string, forceRefresh = false) {
  const row = await loadToken(workspace);
  if (!row?.refresh_token) throw new GoogleAuthError("حساب Google غير مربوط");
  if (
    !forceRefresh &&
    row.access_token &&
    row.access_expires_at &&
    new Date(row.access_expires_at).getTime() > Date.now() + 30_000
  ) {
    return String(row.access_token);
  }
  return refreshAccess(workspace, String(row.refresh_token));
}

async function googleFetch(workspace: string, url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const token = await accessToken(workspace, attempt > 0);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    ...((init.headers || {}) as Record<string, string>),
  };
  if (init.body != null) headers["Content-Type"] = headers["Content-Type"] || "application/json";
  const res = await fetch(url, {
    ...init,
    headers,
  });
  if (res.status === 401 && attempt < 1) {
    return googleFetch(workspace, url, init, attempt + 1);
  }
  if (res.status === 401 || res.status === 403) {
    const body = await res.clone().text();
    if (isInvalidGoogleGrant({ error: body, error_description: body })) {
      await saveToken(workspace, { access_token: null, access_expires_at: null });
      throw new GoogleAuthError("توكن Google منتهي أو ملغي — اضغط إعادة الاتصال بحساب Google");
    }
  }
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

async function spreadsheetTabs(workspace: string, spreadsheetId: string) {
  const meta = await googleFetch(
    workspace,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties(columnCount,rowCount))`,
  );
  const info = await meta.json();
  if (!meta.ok) throw new Error(info.error?.message || "تعذر قراءة الملف");
  const tabs: SheetTab[] = (info.sheets || [])
    .map((s: { properties?: { title?: string; sheetId?: number; gridProperties?: { columnCount?: number; rowCount?: number } } }) => ({
      title: String(s.properties?.title || ""),
      sheetId: Number(s.properties?.sheetId ?? 0),
      columnCount: Number(s.properties?.gridProperties?.columnCount || 0) || undefined,
      rowCount: Number(s.properties?.gridProperties?.rowCount || 0) || undefined,
    }))
    .filter((t: SheetTab) => t.title);
  return { info, tabs };
}

function pickTab(tabs: SheetTab[], body: Record<string, unknown>): SheetTab | undefined {
  const rawId = body.sheetId;
  if (rawId !== undefined && rawId !== null && String(rawId).trim() !== "") {
    const byId = tabs.find((t) => String(t.sheetId) === String(rawId).trim());
    if (byId) return byId;
  }
  const wanted = String(body.tab || "");
  if (wanted) {
    const byTitle = tabs.find((t) => t.title === wanted);
    if (byTitle) return byTitle;
  }
  return undefined;
}

async function readGrids(workspace: string, spreadsheetId: string, tabs: SheetTab[], withColors: boolean): Promise<SheetGrid[]> {
  if (!tabs.length) return [];
  const ranges = tabs.flatMap((t) => [a1(t.title, "A1:AZ2"), a1(t.title, `A${DATA_START_ROW}:AZ1000`)]);
  const fetchValues = async (render: string) => {
    const res = await googleFetch(
      workspace,
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${new URLSearchParams([
        ...ranges.map((range) => ["ranges", range]),
        ["valueRenderOption", render],
      ])}`,
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "تعذر قراءة قيم الشيت");
    return data;
  };
  const formulas = await fetchValues("FORMULA");
  const values = await fetchValues("UNFORMATTED_VALUE");
  const grids: SheetGrid[] = tabs.map((tab, i) => {
    const headerPack = formulas.valueRanges?.[i * 2]?.values || [];
    return {
      ...tab,
      headers: (headerPack[0] || []).map((v: unknown) => String(v ?? "")),
      keyRow: (headerPack[1] || []).map((v: unknown) => String(v ?? "")),
      input: formulas.valueRanges?.[i * 2 + 1]?.values || [],
      effective: values.valueRanges?.[i * 2 + 1]?.values || [],
      headerBg: [],
      rowBg: [],
    };
  });
  if (!withColors) return grids;
  const colorRanges = grids.map((g) => {
    const width = Math.min(MAX_COLUMNS, Math.max(g.headers.length, g.keyRow.length, 1));
    const lastRow = DATA_START_ROW - 1 + Math.max(g.input.length, 0);
    return a1(g.title, `A1:${colLetter(width - 1)}${Math.max(lastRow, 2)}`);
  });
  const fmt = await googleFetch(
    workspace,
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${new URLSearchParams([
      ...colorRanges.map((range) => ["ranges", range]),
      ["fields", "sheets(properties(sheetId,title),data(startRow,rowData(values(effectiveFormat(backgroundColor)))))"],
    ])}`,
  );
  const formatted = await fmt.json();
  if (!fmt.ok) throw new Error(formatted.error?.message || "تعذر قراءة ألوان الشيت");
  for (const grid of grids) {
    const sheet = (formatted.sheets || []).find(
      (s: { properties?: { title?: string } }) => s.properties?.title === grid.title,
    );
    const width = Math.min(MAX_COLUMNS, Math.max(grid.headers.length, grid.keyRow.length, 1));
    const matrix: string[][] = [];
    for (const block of sheet?.data || []) {
      const start = Number(block.startRow || 0);
      (block.rowData || []).forEach((row: { values?: Array<{ effectiveFormat?: { backgroundColor?: Rgb } }> }, r: number) => {
        matrix[start + r] = (row.values || []).map((cell) => hexFromRgb(cell?.effectiveFormat?.backgroundColor));
      });
    }
    grid.headerBg = Array.from({ length: width }, (_, c) => matrix[0]?.[c] || "");
    const from = width > 2 ? 2 : 0;
    grid.rowBg = grid.input.map((_, r) => dominantRowColor(matrix[DATA_START_ROW - 1 + r] || [], from, width));
  }
  return grids;
}

async function readOneGrid(workspace: string, body: Record<string, unknown>, withColors: boolean) {
  const spreadsheetId = String(body.spreadsheetId || "");
  if (!spreadsheetId) throw new Error("spreadsheetId مطلوب");
  const { tabs } = await spreadsheetTabs(workspace, spreadsheetId);
  const tab = pickTab(tabs, body) || tabs.find((t) => t.title === "المرتبات") || tabs[0];
  if (!tab) throw new Error("ورقة المرتبات غير موجودة في الملف");
  const [grid] = await readGrids(workspace, spreadsheetId, [tab], withColors);
  return { spreadsheetId, grid };
}

async function writeValues(workspace: string, spreadsheetId: string, data: Array<{ range: string; values: unknown[][] }>) {
  if (!data.length) return;
  const res = await googleFetch(workspace, `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      valueInputOption: "USER_ENTERED",
      data: data.map((d) => ({ range: d.range, values: d.values.map((row) => row.map(cellForSheetsValues)) })),
    }),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error?.message || "تعذر الكتابة في الشيت");
}

async function batchUpdate(workspace: string, spreadsheetId: string, requests: unknown[]) {
  if (!requests.length) return;
  const res = await googleFetch(workspace, `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests }),
  });
  const out = await res.json();
  if (!res.ok) throw new Error(out.error?.message || "تعذر تعديل الشيت");
}

function employeeRowMap(grid: SheetGrid, idCol: number) {
  const rows = new Map<string, number>();
  grid.input.forEach((line, r) => {
    const id = String(line?.[idCol] ?? "").trim();
    if (id && !rows.has(id)) rows.set(id, DATA_START_ROW + r);
  });
  return rows;
}

function normSheetCode(value: unknown) {
  const raw = compactText(value).toLowerCase();
  if (!raw) return "";
  const emp = raw.match(/^emp-?0*(\d+)$/);
  if (emp) return `emp-${emp[1]}`;
  return raw.replace(/^0+/, "") || raw;
}

function isTotalsLine(grid: SheetGrid, r: number) {
  const nameCol = findColumn(grid, "name", ["الاسم"]);
  return TOTALS_NAME.test(compactText((grid.input[r] as unknown[] | undefined)?.[nameCol]));
}

function findExistingEmployeeRow(
  grid: SheetGrid,
  emp: { employeeId?: string; code?: string; name?: string },
) {
  const idCol = grid.keyRow.indexOf("employee_id");
  const codeCol = findColumn(grid, "code", ["الكود"]);
  const nameCol = findColumn(grid, "name", ["الاسم"]);
  const wantId = String(emp.employeeId || "").trim();
  const wantCode = normSheetCode(emp.code || wantId);
  const wantName = compactText(emp.name);
  for (let r = 0; r < grid.input.length; r += 1) {
    if (isTotalsLine(grid, r)) continue;
    const line = (grid.input[r] as unknown[]) || [];
    const id = String(line[idCol] ?? "").trim();
    const code = normSheetCode(line[codeCol]);
    const name = compactText(line[nameCol]);
    if (wantId && id && id === wantId) return DATA_START_ROW + r;
    if (wantCode && code && code === wantCode) return DATA_START_ROW + r;
    if (wantName && name && name === wantName) return DATA_START_ROW + r;
  }
  return 0;
}

function duplicateRowNumbers(grid: SheetGrid) {
  const idCol = grid.keyRow.indexOf("employee_id");
  const codeCol = findColumn(grid, "code", ["الكود"]);
  const nameCol = findColumn(grid, "name", ["الاسم"]);
  const seen = new Set<string>();
  const extra: number[] = [];
  grid.input.forEach((line, r) => {
    if (isTotalsLine(grid, r)) return;
    const id = String((line as unknown[])?.[idCol] ?? "").trim();
    const code = normSheetCode((line as unknown[])?.[codeCol]);
    const name = compactText((line as unknown[])?.[nameCol]);
    const key = id ? `id:${id}` : code ? `code:${code}` : name ? `name:${name}` : "";
    if (!key) return;
    if (seen.has(key)) extra.push(DATA_START_ROW + r);
    else seen.add(key);
  });
  return extra;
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
      await googleFetch(workspace, `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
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
      const drive = await googleFetch(
        workspace,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=modifiedTime,name&supportsAllDrives=true`,
      );
      const file = await drive.json();
      if (!drive.ok) return json({ ok: false, error: file.error?.message || "تعذر قراءة وقت التعديل" }, 400);
      return json({ ok: true, spreadsheetId, modifiedTime: file.modifiedTime, title: file.name });
    }

    if (action === "sheets_get") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const { info, tabs } = await spreadsheetTabs(workspace, spreadsheetId);
      const picked = pickTab(tabs, body) || tabs.find((t) => t.title === "المرتبات") || tabs[0];
      const selected = picked ? [picked] : [];
      const grids = await readGrids(workspace, spreadsheetId, selected, body.colors !== false);
      const drive = await googleFetch(workspace, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=modifiedTime,name&supportsAllDrives=true`);
      const file = await drive.json();
      const sheets = grids.map((grid) => ({
        title: grid.title,
        sheetId: grid.sheetId,
        headers: grid.headers,
        keyRow: grid.keyRow,
        headerBg: grid.headerBg,
        rowBg: grid.rowBg,
        rows: grid.input.map((row, r) =>
          ((row as unknown[]) || []).map((input, c) => ({
            input: String(input ?? ""),
            formula: String(input ?? "").startsWith("=") ? String(input) : undefined,
            effective: String((grid.effective[r] as unknown[] | undefined)?.[c] ?? input ?? ""),
          })),
        ),
      }));
      return json({
        ok: true,
        spreadsheetId,
        spreadsheetUrl: info.spreadsheetUrl,
        title: info.properties?.title || file.name,
        modifiedTime: file.modifiedTime,
        sheets,
      });
    }

    if (action === "sheets_write_cells") {
      const { spreadsheetId, grid } = await readOneGrid(workspace, body, false);
      const headers = [...grid.headers];
      const keyRow = [...grid.keyRow];
      const data: Array<{ range: string; values: unknown[][] }> = [];
      const rejected: string[] = [];
      const missing: string[] = [];
      let nextCol = Math.max(headers.length, keyRow.length);
      for (const col of Array.isArray(body.ensureColumns) ? body.ensureColumns : []) {
        const key = String((col as { key?: string })?.key || "").trim();
        const label = String((col as { label?: string })?.label || key);
        if (!key.startsWith("sys_")) {
          rejected.push(key);
          continue;
        }
        if (keyRow.includes(key)) continue;
        if (nextCol >= MAX_COLUMNS) return json({ ok: false, error: "الشيت وصل لآخر عمود (AZ) — مفيش مكان لعواميد السيستم" }, 400);
        headers[nextCol] = label;
        keyRow[nextCol] = key;
        const letter = colLetter(nextCol);
        data.push({ range: a1(grid.title, `${letter}1:${letter}2`), values: [[label], [key]] });
        nextCol += 1;
      }
      const idCol = keyRow.indexOf("employee_id");
      if (idCol < 0) return json({ ok: false, error: "عمود employee_id مش موجود في الشيت" }, 400);
      const rowOf = employeeRowMap(grid, idCol);
      const touchedRows = new Set<number>();
      for (const cell of Array.isArray(body.cells) ? body.cells : []) {
        const { employeeId, key, value } = (cell || {}) as { employeeId?: string; key?: string; value?: unknown };
        const k = String(key || "").trim();
        if (!k.startsWith("sys_") || k === "sys_final_net") {
          rejected.push(k);
          continue;
        }
        const col = keyRow.indexOf(k);
        const row = rowOf.get(String(employeeId || "").trim());
        if (col < 0 || !row) {
          missing.push(`${employeeId}:${k}`);
          continue;
        }
        const num = typeof value === "number" ? value : Number(String(value ?? "").trim());
        const safe = value === "" || value === null || value === undefined ? "" : Number.isFinite(num) ? num : "";
        data.push({ range: a1(grid.title, `${colLetter(col)}${row}`), values: [[safe]] });
        touchedRows.add(row);
      }
      const finalCol = keyRow.indexOf("sys_final_net");
      const advCol = keyRow.indexOf("sys_advances");
      const kpiCol = keyRow.indexOf("sys_kpi");
      const netHeader = String(body.netHeader || "");
      const netCol = findColumn({ headers, keyRow }, "net", netHeader ? [netHeader] : []);
      if (finalCol >= 0 && advCol >= 0 && kpiCol >= 0 && netCol >= 0) {
        const rows = body.refreshFinal === true ? [...rowOf.values()] : [...touchedRows];
        for (const row of rows) {
          const formula = `=${colLetter(netCol)}${row}-${colLetter(advCol)}${row}+${colLetter(kpiCol)}${row}`;
          const current = String((grid.input[row - DATA_START_ROW] as unknown[] | undefined)?.[finalCol] ?? "");
          if (compactText(current) === compactText(formula)) continue;
          data.push({ range: a1(grid.title, `${colLetter(finalCol)}${row}`), values: [[formula]] });
        }
      }
      const payrollCol = keyRow.indexOf("payroll_row_id");
      const codeCol = findColumn({ headers, keyRow }, "code", ["الكود"]);
      const nameCol = findColumn({ headers, keyRow }, "name", ["الاسم"]);
      for (const item of Array.isArray(body.identity) ? body.identity : []) {
        const { row, code, name, employeeId, payrollRowId } = (item || {}) as Record<string, unknown>;
        const r = Number(row);
        const line = (grid.input[r - DATA_START_ROW] as unknown[] | undefined) || [];
        if (!Number.isInteger(r) || r < DATA_START_ROW || !String(employeeId || "").trim()) {
          rejected.push(`identity:${row}`);
          continue;
        }
        if (String(line[idCol] ?? "").trim()) {
          rejected.push(`identity:${row}:has_id`);
          continue;
        }
        const sameCode = codeCol >= 0 && String(code || "").trim() && String(line[codeCol] ?? "").trim() === String(code).trim();
        const sameName = nameCol >= 0 && String(name || "").trim() && compactText(line[nameCol]) === compactText(name);
        if (!sameCode && !sameName) {
          rejected.push(`identity:${row}:mismatch`);
          continue;
        }
        data.push({ range: a1(grid.title, `${colLetter(idCol)}${r}`), values: [[String(employeeId)]] });
        if (payrollCol >= 0 && String(payrollRowId || "").trim()) {
          data.push({ range: a1(grid.title, `${colLetter(payrollCol)}${r}`), values: [[String(payrollRowId)]] });
        }
      }
      const need = rangeExtents(data);
      await ensureSheetGrid(workspace, spreadsheetId, grid, need.cols, need.rows);
      await writeValues(workspace, spreadsheetId, data);
      const columns = Object.fromEntries(
        keyRow.map((k, i) => [k, i]).filter(([k]) => String(k).startsWith("sys_")),
      );
      return json({ ok: true, written: data.length, rejected, missing, columns, sheetId: grid.sheetId });
    }

    if (action === "sheets_delete_rows") {
      const { spreadsheetId, grid } = await readOneGrid(workspace, body, true);
      const idCol = grid.keyRow.indexOf("employee_id");
      if (idCol < 0) return json({ ok: false, error: "عمود employee_id مش موجود في الشيت" }, 400);
      const codeCol = findColumn(grid, "code", ["الكود"]);
      const deleted: string[] = [];
      const skipped: string[] = [];
      const targets: number[] = [];
      for (const item of Array.isArray(body.rows) ? body.rows : []) {
        const { row, employeeId, code } = (item || {}) as { row?: number; employeeId?: string; code?: string };
        const r = Number(row);
        const idx = r - DATA_START_ROW;
        const line = (grid.input[idx] as unknown[] | undefined) || [];
        const cellId = String(line[idCol] ?? "").trim();
        const wantCode = String(code || "").trim();
        const byCode = !cellId && Boolean(wantCode) && codeCol >= 0 && String(line[codeCol] ?? "").trim() === wantCode;
        const id = String(employeeId || "").trim() || (byCode ? wantCode : "");
        if (!Number.isInteger(r) || idx < 0 || !id || (cellId !== id && !byCode)) {
          skipped.push(`${id || "?"}:moved`);
          continue;
        }
        if (colorClass(grid.rowBg[idx] || "") !== "red") {
          skipped.push(`${id}:not_red`);
          continue;
        }
        if (!targets.includes(r)) {
          targets.push(r);
          deleted.push(id);
        }
      }
      targets.sort((a, b) => b - a);
      await batchUpdate(
        workspace,
        spreadsheetId,
        targets.map((r) => ({
          deleteDimension: { range: { sheetId: grid.sheetId, dimension: "ROWS", startIndex: r - 1, endIndex: r } },
        })),
      );
      return json({ ok: true, deleted, skipped });
    }

    if (action === "sheets_append_employee") {
      const { spreadsheetId, grid } = await readOneGrid(workspace, body, true);
      const emp = (body.employee || {}) as Record<string, unknown>;
      const employeeId = String(emp.employeeId || "").trim();
      if (!employeeId) return json({ ok: false, error: "employeeId مطلوب" }, 400);
      const idCol = grid.keyRow.indexOf("employee_id");
      if (idCol < 0) return json({ ok: false, error: "عمود employee_id مش موجود في الشيت" }, 400);
      const existingRow =
        employeeRowMap(grid, idCol).get(employeeId) ||
        findExistingEmployeeRow(grid, { employeeId, code: String(emp.code || ""), name: String(emp.name || "") });
      if (existingRow) return json({ ok: true, existing: true, row: existingRow });
      const width = Math.min(MAX_COLUMNS, Math.max(grid.headers.length, grid.keyRow.length));
      const codeCol = findColumn(grid, "code", ["الكود"]);
      const nameCol = findColumn(grid, "name", ["الاسم"]);
      const keyCols = [idCol, codeCol, nameCol];
      const isTotals = (r: number) => TOTALS_NAME.test(compactText((grid.input[r] as unknown[] | undefined)?.[nameCol]));
      let lastIdx = -1;
      grid.input.forEach((line, r) => {
        if (isFilledLine(line as unknown[], keyCols)) lastIdx = r;
      });
      let target = lastIdx + 1;
      if (lastIdx >= 0 && isTotals(lastIdx)) target = lastIdx;
      let src = -1;
      for (let r = target - 1; r >= 0; r -= 1) {
        if (!isFilledLine(grid.input[r] as unknown[], keyCols) || isTotals(r)) continue;
        if (colorClass(grid.rowBg[r] || "") === "red") continue;
        src = r;
        break;
      }
      const targetIndex = DATA_START_ROW - 1 + target;
      const requests: unknown[] = [
        {
          insertDimension: {
            range: { sheetId: grid.sheetId, dimension: "ROWS", startIndex: targetIndex, endIndex: targetIndex + 1 },
            inheritFromBefore: false,
          },
        },
      ];
      const rowRange = (index: number) => ({
        sheetId: grid.sheetId,
        startRowIndex: index,
        endRowIndex: index + 1,
        startColumnIndex: 0,
        endColumnIndex: width,
      });
      if (src >= 0) {
        const srcIndex = DATA_START_ROW - 1 + src;
        requests.push(
          { copyPaste: { source: rowRange(srcIndex), destination: rowRange(targetIndex), pasteType: "PASTE_FORMAT" } },
          { copyPaste: { source: rowRange(srcIndex), destination: rowRange(targetIndex), pasteType: "PASTE_FORMULA" } },
        );
      } else {
        requests.push({
          repeatCell: {
            range: rowRange(targetIndex),
            cell: { userEnteredFormat: { backgroundColor: { red: 1, green: 1, blue: 1 } } },
            fields: "userEnteredFormat.backgroundColor",
          },
        });
      }
      await batchUpdate(workspace, spreadsheetId, requests);
      const row = targetIndex + 1;
      const fields: Record<string, unknown> = {
        employee_id: employeeId,
        payroll_row_id: String(emp.payrollRowId || ""),
        code: String(emp.code || employeeId),
        name: String(emp.name || ""),
        jobTitle: String(emp.jobTitle || ""),
        baseSalary: emp.baseSalary === undefined || emp.baseSalary === "" ? "" : Number(emp.baseSalary) || 0,
      };
      const fieldCols = new Map<number, unknown>();
      for (const [key, value] of Object.entries(fields)) {
        const aliases = key === "code" ? ["الكود"] : key === "name" ? ["الاسم"] : key === "jobTitle" ? ["الوظيفة"] : key === "baseSalary" ? ["الراتب الأساسي للعامل (صافي)"] : [];
        const col = findColumn(grid, key, aliases);
        if (col >= 0) fieldCols.set(col, value);
      }
      const dataRows = grid.input
        .map((line, r) => ({ line: (line as unknown[]) || [], r }))
        .filter(({ line, r }) => isFilledLine(line, keyCols) && !isTotals(r) && colorClass(grid.rowBg[r] || "") !== "red");
      const srcLine = src >= 0 ? ((grid.input[src] as unknown[]) || []) : [];
      const data: Array<{ range: string; values: unknown[][] }> = [];
      for (let c = 0; c < width; c += 1) {
        let value: unknown;
        if (fieldCols.has(c)) value = fieldCols.get(c);
        else if (String(srcLine[c] ?? "").startsWith("=")) continue;
        else {
          const first = dataRows[0]?.line[c];
          const uniform =
            dataRows.length > 1 &&
            String(first ?? "").trim() !== "" &&
            dataRows.every(({ line }) => String(line[c] ?? "") === String(first ?? ""));
          value = uniform ? first : "";
        }
        data.push({ range: a1(grid.title, `${colLetter(c)}${row}`), values: [[value ?? ""]] });
      }
      await writeValues(workspace, spreadsheetId, data);
      return json({ ok: true, existing: false, row });
    }

    if (action === "sheets_dedupe_employees") {
      const { spreadsheetId, grid } = await readOneGrid(workspace, body, false);
      const extra = duplicateRowNumbers(grid);
      extra.sort((a, b) => b - a);
      await batchUpdate(
        workspace,
        spreadsheetId,
        extra.map((r) => ({
          deleteDimension: { range: { sheetId: grid.sheetId, dimension: "ROWS", startIndex: r - 1, endIndex: r } },
        })),
      );
      return json({ ok: true, deleted: extra.length, rows: extra });
    }

    if (action === "sheets_update") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const tab = String(body.tab || "المرتبات");
      const values = gridForSheetsValues(body.values);
      const current = await googleFetch(
        workspace,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(a1(tab, `A${DATA_START_ROW}:AZ1000`))}`,
      );
      const existing = await current.json();
      if (!current.ok) return json({ ok: false, error: existing.error?.message || "تعذر قراءة الشيت قبل الكتابة" }, 400);
      const filled = (existing.values || []).filter((line: unknown[]) => (line || []).some((c) => String(c ?? "").trim()));
      if (filled.length) {
        return json(
          { ok: false, blocked: true, error: "الشيت فيه بيانات ومعادلات العميل — الكتابة على الشيت كله ممنوعة. السيستم بيكتب في عواميده بس." },
          409,
        );
      }
      const res = await googleFetch(
        workspace,
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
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
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
          { method: "POST", body: "{}" },
        );
      }
      return json({ ok: true });
    }

    if (action === "sheets_duplicate") {
      const spreadsheetId = String(body.spreadsheetId || "");
      const title = String(body.title || "مرتبات");
      const res = await googleFetch(workspace, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}/copy?supportsAllDrives=true`, {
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
    const message = error instanceof Error ? error.message : "google payroll failed";
    const auth = error instanceof GoogleAuthError || /منتهي أو ملغي|غير مربوط|invalid_grant|expired|revoked/i.test(message);
    return json({ ok: false, error: message, auth }, auth ? 401 : 500);
  }
});
