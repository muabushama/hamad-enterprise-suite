/** ألوان واجهة هادئة بطابع لوحة حديثة — بدون تلوين أعمدة مختلف */

export const COL_HEAD = [
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-sky-50 text-slate-600 dark:bg-sky-950/40 dark:text-sky-100",
] as const;

export const COL_CELL = [
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
  "bg-transparent",
] as const;

export const TAB_TONES = [
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
  {
    idle: "border-transparent bg-white text-slate-500 shadow-sm",
    active: "border-transparent bg-primary text-primary-foreground shadow-sm",
  },
] as const;

export const CARD_TONES = [
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
  "border-border/70 bg-card shadow-[0_8px_30px_rgba(15,40,80,0.05)]",
] as const;

export const STAT_TONES = [
  {
    wrap: "border-sky-100 bg-sky-50/90 dark:border-sky-900/40 dark:bg-sky-950/30",
    icon: "bg-sky-100 text-sky-600 dark:bg-sky-900/60 dark:text-sky-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-sky-600 dark:text-sky-300",
  },
  {
    wrap: "border-orange-100 bg-orange-50/90 dark:border-orange-900/40 dark:bg-orange-950/30",
    icon: "bg-orange-100 text-orange-500 dark:bg-orange-900/60 dark:text-orange-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-orange-500 dark:text-orange-300",
  },
  {
    wrap: "border-emerald-100 bg-emerald-50/90 dark:border-emerald-900/40 dark:bg-emerald-950/30",
    icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/60 dark:text-emerald-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-emerald-600 dark:text-emerald-300",
  },
  {
    wrap: "border-violet-100 bg-violet-50/90 dark:border-violet-900/40 dark:bg-violet-950/30",
    icon: "bg-violet-100 text-violet-600 dark:bg-violet-900/60 dark:text-violet-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-violet-600 dark:text-violet-300",
  },
  {
    wrap: "border-rose-100 bg-rose-50/90 dark:border-rose-900/40 dark:bg-rose-950/30",
    icon: "bg-rose-100 text-rose-500 dark:bg-rose-900/60 dark:text-rose-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-rose-500 dark:text-rose-300",
  },
  {
    wrap: "border-indigo-100 bg-indigo-50/90 dark:border-indigo-900/40 dark:bg-indigo-950/30",
    icon: "bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-indigo-600 dark:text-indigo-300",
  },
  {
    wrap: "border-teal-100 bg-teal-50/90 dark:border-teal-900/40 dark:bg-teal-950/30",
    icon: "bg-teal-100 text-teal-600 dark:bg-teal-900/60 dark:text-teal-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-teal-600 dark:text-teal-300",
  },
  {
    wrap: "border-cyan-100 bg-cyan-50/90 dark:border-cyan-900/40 dark:bg-cyan-950/30",
    icon: "bg-cyan-100 text-cyan-600 dark:bg-cyan-900/60 dark:text-cyan-300",
    title: "text-slate-500 dark:text-slate-300",
    value: "text-cyan-600 dark:text-cyan-300",
  },
] as const;

export const NAV_GROUP_TONE: Record<string, string> = {
  الرئيسية: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-sky-800",
  المبيعات: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-teal-800",
  "عملاء و موردين": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-cyan-900",
  المنتجات: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-slate-500",
  "المشتريات والاستيراد": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-amber-800",
  "تحسين تحميل الحاويات": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-stone-500",
  "الذكاء الاصطناعي": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-indigo-800",
  المخازن: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-blue-900",
  الجرد: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-teal-900",
  "الحسابات والخزينة": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-emerald-900",
  "الموارد البشرية": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-rose-900",
  "الأقسام والهياكل": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-violet-900",
  "رفع شيت المرتبات": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-emerald-800",
  "الصيانة والدعم": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-orange-900",
  "إدارة أخرى": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-slate-600",
  الأدوات: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-sky-900",
  "الإدارة والنظام": "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-zinc-500",
  حسابي: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-sky-800",
  عام: "border-sidebar-border bg-sidebar-accent/30 text-sidebar-foreground border-l-[3px] border-l-slate-600",
};

export function colHead(i: number) {
  return COL_HEAD[i % COL_HEAD.length];
}

export function colCell(i: number) {
  return COL_CELL[i % COL_CELL.length];
}

export function tabTone(i: number) {
  return TAB_TONES[i % TAB_TONES.length];
}

export function cardTone(i: number) {
  return CARD_TONES[i % CARD_TONES.length];
}

export function hashToneIndex(value: string, modulo = CARD_TONES.length) {
  let n = 0;
  for (let i = 0; i < value.length; i += 1) n = (n + value.charCodeAt(i) * (i + 1)) % 997;
  return n % modulo;
}

export function statToneFor(title: string) {
  return STAT_TONES[hashToneIndex(title, STAT_TONES.length)];
}

export function formToneFor(title: string) {
  return CARD_TONES[hashToneIndex(title, CARD_TONES.length)];
}

/** أقسام القائمة — تدرج الأزرار الغامق يختلف حسب القسم */
export type NavSection =
  | "home"
  | "sales"
  | "parties"
  | "products"
  | "purchases"
  | "containers"
  | "ai"
  | "warehouse"
  | "stocktake"
  | "finance"
  | "hr"
  | "org"
  | "payroll"
  | "maintenance"
  | "other"
  | "tools"
  | "admin"
  | "account";

const NAV_SECTION_PREFIXES: { prefix: string; section: NavSection }[] = [
  { prefix: "/sales", section: "sales" },
  { prefix: "/parties", section: "parties" },
  { prefix: "/products", section: "products" },
  { prefix: "/purchases", section: "purchases" },
  { prefix: "/containers", section: "containers" },
  { prefix: "/ai", section: "ai" },
  { prefix: "/warehouse", section: "warehouse" },
  { prefix: "/stocktake", section: "stocktake" },
  { prefix: "/finance", section: "finance" },
  { prefix: "/hr/payroll", section: "payroll" },
  { prefix: "/hr/google-sheets", section: "payroll" },
  { prefix: "/hr/employees/departments", section: "org" },
  { prefix: "/hr/locations", section: "org" },
  { prefix: "/hr/task-categories", section: "org" },
  { prefix: "/hr", section: "hr" },
  { prefix: "/maintenance", section: "maintenance" },
  { prefix: "/support", section: "maintenance" },
  { prefix: "/legal", section: "other" },
  { prefix: "/realestate", section: "other" },
  { prefix: "/assets", section: "other" },
  { prefix: "/messages", section: "other" },
  { prefix: "/tools", section: "tools" },
  { prefix: "/admin", section: "admin" },
  { prefix: "/home", section: "home" },
];

export function navSectionFromPath(pathname: string): NavSection {
  const path = pathname || "/";
  const hit = NAV_SECTION_PREFIXES.filter(
    (row) => path === row.prefix || path.startsWith(`${row.prefix}/`),
  ).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return hit?.section || "home";
}
