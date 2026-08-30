/** يحوّل لينك أو إحداثيات أو نص إلى رابط يفتح على Google Maps */
export function toGoogleMapsUrl(raw: string | undefined | null): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const u = new URL(value);
      if (/google\.[^/]*\/maps/i.test(u.href) || /maps\.app\.goo\.gl/i.test(u.host) || /goo\.gl/i.test(u.host)) {
        return value;
      }
      // أي رابط آخر يفتح كما هو (مثل مشاركة موقع)
      return value;
    } catch {
      return value;
    }
  }

  // إحداثيات: 30.0444, 31.2357
  const coords = value.match(/^(-?\d+(?:\.\d+)?)\s*[,،]\s*(-?\d+(?:\.\d+)?)$/);
  if (coords) {
    return `https://www.google.com/maps?q=${coords[1]},${coords[2]}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`;
}

export function parseLatLng(raw: string | undefined | null): { lat: number; lng: number } | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const coords = value.match(/(-?\d+(?:\.\d+)?)\s*[,،]\s*(-?\d+(?:\.\d+)?)/);
  if (coords) {
    const lat = Number(coords[1]);
    const lng = Number(coords[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }
  try {
    const u = new URL(value);
    const q = u.searchParams.get("q") || u.searchParams.get("query");
    if (q) {
      const m = q.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
      if (m) return { lat: Number(m[1]), lng: Number(m[2]) };
    }
    const at = value.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  } catch {
    /* ignore */
  }
  return null;
}

export function buildMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export function openGoogleMaps(raw: string | undefined | null): boolean {
  const url = toGoogleMapsUrl(raw);
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}
