import type { VercelRequest, VercelResponse } from "@vercel/node";
import { put } from "@vercel/blob";

function cors(res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const dataUrl = String(body.dataUrl || "");
    const workspace = String(body.workspace || "eltemna-group").replace(/[^a-z0-9-_]/gi, "") || "eltemna-group";
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return res.status(400).json({ error: "dataUrl image is required" });

    const contentType = match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (!buffer.length) return res.status(400).json({ error: "empty image" });
    if (buffer.length > 3 * 1024 * 1024) return res.status(413).json({ error: "image too large" });

    const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
    const stored = await put(`erp-media/${workspace}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`, buffer, {
      access: "public",
      addRandomSuffix: false,
      contentType,
      cacheControlMaxAge: 60 * 60 * 24 * 30,
    });

    return res.status(200).json({ ok: true, url: stored.url });
  } catch (error) {
    return res.status(200).json({
      ok: false,
      error: error instanceof Error ? error.message : "upload failed",
    });
  }
}
