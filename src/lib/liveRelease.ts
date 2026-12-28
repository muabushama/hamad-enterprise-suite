/** يمسح كاش HTTP/Service Worker من غير ما يمسح بيانات النظام في localStorage */
export async function bustStaleHttpCache() {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.unregister()));
    }
  } catch {
    /* ignore */
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    /* ignore */
  }
}

async function currentIndexScript(): Promise<string> {
  const html = await fetch(`/?nocache=${Date.now()}`, { cache: "no-store" }).then((r) => r.text());
  return html.match(/\/assets\/index-[^"']+\.js/)?.[0] || "";
}

/** التطبيق (ويب فيو) يحمّل النسخة الجديدة من الموقع بدون إعادة تثبيت */
export function installLiveReleaseWatch() {
  if (typeof document === "undefined") return;
  const current = document.querySelector('script[src*="/assets/index-"]')?.getAttribute("src") || "";
  if (!current) return;
  let checking = false;
  const tick = async () => {
    if (checking || document.visibilityState === "hidden") return;
    checking = true;
    try {
      const next = await currentIndexScript();
      if (next && next !== current) {
        await bustStaleHttpCache();
        window.location.reload();
      }
    } catch {
      /* offline */
    } finally {
      checking = false;
    }
  };
  const intervalMs = /TemnaAndroid/i.test(navigator.userAgent) ? 420_000 : 180_000;
  window.setInterval(() => {
    void tick();
  }, intervalMs);
  window.addEventListener("focus", () => {
    void tick();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void tick();
  });
}
