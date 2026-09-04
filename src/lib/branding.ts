/** يتغيّر مع تحديث الشعار حتى المتصفحات والأجهزة التانية ما تستخدمش نسخة كاش قديمة */
export const APP_LOGO_VERSION = "etg-20260830b";
export const APP_LOGO_SRC = `/app_logo.png?v=${APP_LOGO_VERSION}`;
export const APP_FAVICON_SRC = `/favicon.png?v=${APP_LOGO_VERSION}`;

export function freshLogoUrl(url?: string | null) {
  const src = (url || "").trim();
  if (!src || src.startsWith("/app_logo.png") || src.endsWith("app_logo.png")) return APP_LOGO_SRC;
  return src;
}
