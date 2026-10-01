/** ألوان واجهة هادئة — تمييز لوني خفيف بدون ألوان فاقعة */

export const COL_HEAD = [
  "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-100",
  "bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-100",
  "bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100",
  "bg-indigo-50 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-100",
  "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-100",
  "bg-teal-50 text-teal-900 dark:bg-teal-950/40 dark:text-teal-100",
  "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100",
  "bg-slate-50 text-slate-700 dark:bg-slate-800/80 dark:text-slate-100",
] as const;

export const COL_CELL = [
  "bg-slate-500/[0.04]",
  "bg-sky-500/[0.05]",
  "bg-rose-500/[0.04]",
  "bg-indigo-500/[0.05]",
  "bg-stone-500/[0.04]",
  "bg-teal-500/[0.05]",
  "bg-amber-500/[0.05]",
  "bg-slate-500/[0.03]",
] as const;

export const TAB_TONES = [
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
  {
    idle: "border-border bg-card text-foreground",
    active: "border-primary bg-primary text-primary-foreground",
  },
] as const;

export const CARD_TONES = [
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
  "border-border bg-card",
] as const;

export const STAT_TONES = [
  { wrap: "border-border bg-card", icon: "bg-teal-500/10 text-teal-800 dark:text-teal-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-sky-500/10 text-sky-800 dark:text-sky-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-amber-500/10 text-amber-800 dark:text-amber-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-slate-500/10 text-slate-700 dark:text-slate-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-rose-500/10 text-rose-800 dark:text-rose-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-indigo-500/10 text-indigo-800 dark:text-indigo-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-stone-500/10 text-stone-700 dark:text-stone-300", title: "text-muted-foreground" },
  { wrap: "border-border bg-card", icon: "bg-cyan-500/10 text-cyan-800 dark:text-cyan-300", title: "text-muted-foreground" },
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
