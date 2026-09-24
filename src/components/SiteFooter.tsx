import { cn } from "@/lib/utils";

export const SITE_FOOTER_TEXT = "Created by PIXEL 01 Company 01034029665 ... 01044802022";

export function SiteFooter({ variant = "app" }: { variant?: "app" | "login" }) {
  return (
    <footer
      dir="ltr"
      className={cn(
        "no-print shrink-0 px-3 py-2 text-center text-[11px] leading-relaxed tracking-wide",
        variant === "login"
          ? "text-white/75"
          : "border-t border-border bg-card text-muted-foreground"
      )}
    >
      {SITE_FOOTER_TEXT}
    </footer>
  );
}
