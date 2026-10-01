import { ERP_CLOUD_ORIGIN, ERP_UPLOAD_API_URL } from "@/lib/cloudEndpoints";

const WORKSPACE_ID = import.meta.env.VITE_ERP_WORKSPACE_ID || "eltemna-group";

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("تعذر قراءة الصورة"));
    reader.readAsDataURL(blob);
  });
}

function compressImage(file: File, maxEdge = 960, quality = 0.72): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        URL.revokeObjectURL(src);
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(src);
          resolve(blob || file);
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(src);
      reject(new Error("تعذر ضغط الصورة"));
    };
    img.src = src;
  });
}

export async function persistProductImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("الملف يجب أن يكون صورة");
  if (file.size > 8 * 1024 * 1024) throw new Error("حجم الملف كبير — الحد الأقصى 8 ميجا");

  const compressed = await compressImage(file);
  const dataUrl = await blobToDataUrl(compressed);

  try {
    if (!ERP_CLOUD_ORIGIN) {
      return dataUrl;
    }
    const response = await fetch(ERP_UPLOAD_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl, workspace: WORKSPACE_ID }),
    });
    const body = (await response.json()) as { ok?: boolean; url?: string };
    if (body?.url) return body.url;
  } catch {
    /* fallback to compressed data URL */
  }

  return dataUrl;
}
