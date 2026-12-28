import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  StretchHorizontal,
  StretchVertical,
  Building2,
  Warehouse,
  MapPin,
  Network,
  Package,
  Layers,
  Box,
  Columns3,
  Rows3,
  Tag,
  FolderTree,
  GitBranch,
  Users,
  ChevronLeft,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type MindMapLayout = "vertical" | "horizontal";

const LAYOUT_PREF_KEY = "erp_mindmap_layout_v1";

function readSavedLayout(fallback: MindMapLayout): MindMapLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_PREF_KEY);
    return raw === "horizontal" || raw === "vertical" ? raw : fallback;
  } catch {
    return fallback;
  }
}

export type MindMapTone =
  | "root"
  | "branch"
  | "leaf"
  | "product"
  | "type"
  | "model"
  | "series"
  | "variant"
  | "warehouse"
  | "room"
  | "bay"
  | "column"
  | "slot"
  | "category"
  | "subcategory"
  | "department"
  | "subdepartment";

export type MindMapNodeData = {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string | number;
  tone?: MindMapTone;
  href?: string;
  actions?: ReactNode;
  children?: MindMapNodeData[];
  defaultExpanded?: boolean;
};

const TONE_ICONS: Record<MindMapTone, LucideIcon> = {
  root: Building2,
  branch: Building2,
  warehouse: Warehouse,
  room: MapPin,
  leaf: MapPin,
  product: Package,
  type: Tag,
  model: Layers,
  series: GitBranch,
  variant: Box,
  bay: Rows3,
  column: Columns3,
  slot: Layers,
  category: FolderTree,
  subcategory: Tag,
  department: Network,
  subdepartment: GitBranch,
};

const TONE_STYLES: Record<
  MindMapTone,
  { box: string; title: string; icon: string; line: string; dot: string; label: string }
> = {
  root: {
    box: "bg-violet-50 border-violet-200 dark:bg-violet-950/50 dark:border-violet-500",
    title: "text-violet-950 dark:text-violet-50",
    icon: "bg-violet-500 text-white dark:bg-violet-500 dark:text-white",
    line: "#8b5cf6",
    dot: "bg-violet-500",
    label: "مؤسسة",
  },
  category: {
    box: "bg-indigo-50 border-indigo-200 dark:bg-indigo-950/40 dark:border-indigo-500",
    title: "text-indigo-950 dark:text-indigo-50",
    icon: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-200",
    line: "#6366f1",
    dot: "bg-indigo-600",
    label: "تصنيف",
  },
  subcategory: {
    box: "bg-cyan-50 border-cyan-200 dark:bg-cyan-950/40 dark:border-cyan-500",
    title: "text-cyan-950 dark:text-cyan-50",
    icon: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/70 dark:text-cyan-200",
    line: "#06b6d4",
    dot: "bg-cyan-600",
    label: "تصنيف فرعي",
  },
  branch: {
    box: "bg-sky-50 border-sky-100 dark:bg-sky-950/40 dark:border-sky-500",
    title: "text-sky-950 dark:text-sky-50",
    icon: "bg-sky-500 text-white dark:bg-sky-500 dark:text-white",
    line: "#38bdf8",
    dot: "bg-sky-500",
    label: "مكتب",
  },
  type: {
    box: "bg-slate-50 border-slate-300 dark:bg-slate-900/50 dark:border-slate-500",
    title: "text-slate-900 dark:text-slate-50",
    icon: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-200",
    line: "#64748b",
    dot: "bg-slate-600",
    label: "نوع",
  },
  model: {
    box: "bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-500",
    title: "text-amber-950 dark:text-amber-50",
    icon: "bg-amber-100 text-amber-700 dark:bg-amber-900/70 dark:text-amber-200",
    line: "#d97706",
    dot: "bg-amber-600",
    label: "موديل",
  },
  series: {
    box: "bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-500",
    title: "text-rose-950 dark:text-rose-50",
    icon: "bg-rose-100 text-rose-700 dark:bg-rose-900/70 dark:text-rose-200",
    line: "#e11d48",
    dot: "bg-rose-600",
    label: "سلسلة",
  },
  variant: {
    box: "bg-violet-50 border-violet-200 dark:bg-violet-950/40 dark:border-violet-500",
    title: "text-violet-950 dark:text-violet-50",
    icon: "bg-violet-100 text-violet-700 dark:bg-violet-900/70 dark:text-violet-200",
    line: "#7c3aed",
    dot: "bg-violet-600",
    label: "متغير",
  },
  leaf: {
    box: "bg-emerald-50 border-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-500",
    title: "text-emerald-950 dark:text-emerald-50",
    icon: "bg-emerald-500 text-white dark:bg-emerald-500 dark:text-white",
    line: "#34d399",
    dot: "bg-emerald-500",
    label: "موقع / غرفة",
  },
  product: {
    box: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-500",
    title: "text-emerald-950 dark:text-emerald-50",
    icon: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/70 dark:text-emerald-200",
    line: "#059669",
    dot: "bg-emerald-600",
    label: "منتج",
  },
  warehouse: {
    box: "bg-white border-blue-100 dark:bg-sky-950/40 dark:border-sky-500",
    title: "text-slate-800 dark:text-sky-50",
    icon: "bg-blue-600 text-white dark:bg-blue-500 dark:text-white",
    line: "#3b82f6",
    dot: "bg-blue-600",
    label: "مخزن",
  },
  room: {
    box: "bg-emerald-50 border-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-500",
    title: "text-emerald-950 dark:text-emerald-50",
    icon: "bg-emerald-500 text-white dark:bg-emerald-500 dark:text-white",
    line: "#34d399",
    dot: "bg-emerald-500",
    label: "غرفة / موقع",
  },
  bay: {
    box: "bg-orange-50 border-orange-200 dark:bg-orange-950/40 dark:border-orange-500",
    title: "text-orange-950 dark:text-orange-50",
    icon: "bg-orange-100 text-orange-700 dark:bg-orange-900/70 dark:text-orange-200",
    line: "#ea580c",
    dot: "bg-orange-600",
    label: "باكية",
  },
  column: {
    box: "bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-500",
    title: "text-amber-950 dark:text-amber-50",
    icon: "bg-amber-100 text-amber-700 dark:bg-amber-900/70 dark:text-amber-200",
    line: "#ca8a04",
    dot: "bg-amber-600",
    label: "عمود",
  },
  slot: {
    box: "bg-fuchsia-50 border-fuchsia-200 dark:bg-fuchsia-950/40 dark:border-fuchsia-500",
    title: "text-fuchsia-950 dark:text-fuchsia-50",
    icon: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/70 dark:text-fuchsia-200",
    line: "#c026d3",
    dot: "bg-fuchsia-600",
    label: "رف",
  },
  department: {
    box: "bg-violet-50 border-violet-300 dark:bg-violet-950/40 dark:border-violet-500",
    title: "text-violet-950 dark:text-violet-50",
    icon: "bg-violet-100 text-violet-700 dark:bg-violet-900/70 dark:text-violet-200",
    line: "#7c3aed",
    dot: "bg-violet-600",
    label: "قسم أساسي",
  },
  subdepartment: {
    box: "bg-cyan-50 border-cyan-200 dark:bg-cyan-950/40 dark:border-cyan-500",
    title: "text-cyan-950 dark:text-cyan-50",
    icon: "bg-cyan-100 text-cyan-700 dark:bg-cyan-900/70 dark:text-cyan-200",
    line: "#0f766e",
    dot: "bg-cyan-600",
    label: "قسم فرعي",
  },
};

function collectExpandableIds(nodes: MindMapNodeData[]): string[] {
  const ids: string[] = [];
  const walk = (list: MindMapNodeData[]) => {
    for (const n of list) {
      if (n.children && n.children.length > 0) {
        ids.push(n.id);
        walk(n.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

function defaultExpandedIds(nodes: MindMapNodeData[], depth = 0): Set<string> {
  const set = new Set<string>();
  for (const n of nodes) {
    if (n.children?.length && (n.defaultExpanded !== false && depth < 2)) {
      set.add(n.id);
      defaultExpandedIds(n.children, depth + 1).forEach((id) => set.add(id));
    }
  }
  return set;
}

function collectTones(nodes: MindMapNodeData[]): MindMapTone[] {
  const set = new Set<MindMapTone>();
  const walk = (list: MindMapNodeData[], depth: number) => {
    for (const n of list) {
      const t = n.tone || (depth === 0 ? "root" : depth === 1 ? "branch" : "leaf");
      set.add(t);
      if (n.children?.length) walk(n.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return [...set];
}

/** موصل عمودي: من الأب للأسفل ثم يتفرع أفقياً للأبناء */
function VerticalConnectors({ count, color }: { count: number; color: string }) {
  if (count <= 0) return null;
  return (
    <div className="relative w-full h-10 shrink-0" aria-hidden>
      <svg className="absolute inset-0 w-full h-full overflow-visible" preserveAspectRatio="none">
        {/* خط من منتصف الأب لأسفل */}
        <line
          x1="50%"
          y1="0"
          x2="50%"
          y2={count === 1 ? "100%" : "50%"}
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.75"
        />
        {count > 1 && (
          <>
            <line
              x1={`${100 / (count * 2)}%`}
              y1="50%"
              x2={`${100 - 100 / (count * 2)}%`}
              y2="50%"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.7"
            />
            {Array.from({ length: count }).map((_, i) => {
              const x = ((i + 0.5) / count) * 100;
              return (
                <g key={i}>
                  <line
                    x1={`${x}%`}
                    y1="50%"
                    x2={`${x}%`}
                    y2="100%"
                    stroke={color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                  <circle
                    cx={`${x}%`}
                    cy="100%"
                    r="4"
                    fill={color}
                    stroke="white"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}
          </>
        )}
        {count === 1 && (
          <circle cx="50%" cy="100%" r="4" fill={color} stroke="white" strokeWidth="1.5" />
        )}
      </svg>
    </div>
  );
}

/** موصل من الأب إلى مجموعة الأبناء + زر الطي */
function HorizontalStem({
  color,
  onToggle,
}: {
  color: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center shrink-0 self-center" dir="ltr">
      <div className="h-[2px] w-5 rounded-full" style={{ background: color }} />
      <button
        type="button"
        data-mm-action
        className="flex h-6 w-6 items-center justify-center rounded-full border-2 bg-white text-slate-500 shadow-sm hover:bg-slate-50 dark:bg-background"
        style={{ borderColor: color, color }}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        title="طي"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <div className="h-[2px] w-4 rounded-full" style={{ background: color }} />
    </div>
  );
}

function HorizontalChildRail({
  color,
  isFirst,
  isLast,
  only,
}: {
  color: string;
  isFirst: boolean;
  isLast: boolean;
  only: boolean;
}) {
  return (
    <div className="relative w-7 shrink-0 self-stretch" aria-hidden>
      {!only && (
        <span
          className="absolute right-0 w-[2px]"
          style={{
            background: color,
            top: isFirst ? "50%" : 0,
            bottom: isLast ? "50%" : 0,
          }}
        />
      )}
      {only ? (
        <span className="absolute right-0 top-1/2 h-[2px] w-full -translate-y-1/2 rounded-full" style={{ background: color }} />
      ) : isFirst ? (
        <span
          className="absolute right-0 top-1/2 h-5 w-7 -translate-y-px rounded-tr-xl border-t-2 border-r-2"
          style={{ borderColor: color }}
        />
      ) : isLast ? (
        <span
          className="absolute right-0 bottom-1/2 h-5 w-7 translate-y-px rounded-br-xl border-b-2 border-r-2"
          style={{ borderColor: color }}
        />
      ) : (
        <span className="absolute right-0 top-1/2 h-[2px] w-full -translate-y-1/2" style={{ background: color }} />
      )}
      <span
        className="absolute left-0 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
        style={{ background: color }}
      />
    </div>
  );
}

function MindMapBranch({
  node,
  expanded,
  toggle,
  depth,
  layout,
}: {
  node: MindMapNodeData;
  expanded: Set<string>;
  toggle: (id: string) => void;
  depth: number;
  layout: MindMapLayout;
}) {
  const tone = node.tone || (depth === 0 ? "root" : depth === 1 ? "branch" : "leaf");
  const styles = TONE_STYLES[tone] || TONE_STYLES.leaf;
  const kids = node.children || [];
  const hasKids = kids.length > 0;
  const isOpen = expanded.has(node.id);

  const Icon = TONE_ICONS[tone] || Building2;
  const warehouseKids = kids.filter((k) => k.tone === "warehouse").length;
  const isCompact = tone === "warehouse" || tone === "room" || tone === "leaf";
  const countLabel = hasKids ? kids.length : undefined;
  const NodeInner = (
    <div
      className={cn(
        "relative border transition-shadow duration-200 hover:shadow-md",
        layout === "horizontal"
          ? cn(
              "shadow-sm",
              isCompact ? "rounded-full px-2.5 py-1.5 min-w-[168px] max-w-[260px]" : "rounded-2xl px-3.5 py-3 min-w-[196px] max-w-[280px]",
              styles.box
            )
          : cn(
              "rounded-xl px-3.5 py-3 min-w-[168px] max-w-[240px] mx-auto",
              "shadow-[0_1px_2px_rgba(15,23,42,0.06),0_10px_24px_-16px_rgba(15,23,42,0.25)]",
              styles.box
            ),
        node.href && "cursor-pointer"
      )}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-mm-action]")) return;
        if (hasKids) toggle(node.id);
      }}
    >
      {hasKids && (layout === "vertical" || !isOpen) && (
        <button
          type="button"
          data-mm-action
          className={cn(
            "absolute w-6 h-6 rounded-full border-2 border-white dark:border-background",
            "flex items-center justify-center text-[10px] font-bold text-white shadow z-10",
            layout === "horizontal"
              ? "top-1/2 -translate-y-1/2 -left-3"
              : "-bottom-3 left-1/2 -translate-x-1/2",
            styles.dot
          )}
          onClick={(e) => {
            e.stopPropagation();
            toggle(node.id);
          }}
          title={isOpen ? "طي" : "توسيع"}
        >
          {isOpen ? "−" : kids.length}
        </button>
      )}
      <div className="flex items-center gap-2.5" dir="rtl">
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full",
            isCompact && layout === "horizontal" ? "h-8 w-8" : "h-9 w-9",
            styles.icon
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 text-right">
          <div className={cn("font-semibold text-sm leading-snug break-words", styles.title)}>{node.title}</div>
          {node.subtitle ? (
            <div className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed break-words">
              {node.subtitle}
            </div>
          ) : null}
          {layout === "horizontal" && tone === "branch" && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-3 text-[11px] text-slate-500">
              {node.badge !== undefined && node.badge !== "" ? (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3 w-3" />
                  {node.badge}
                </span>
              ) : null}
              {warehouseKids > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Warehouse className="h-3 w-3" />
                  {warehouseKids} مخزن
                </span>
              ) : null}
            </div>
          )}
        </div>
        {layout === "horizontal" && countLabel !== undefined ? (
          <span
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white",
              styles.dot
            )}
          >
            {countLabel}
          </span>
        ) : layout !== "horizontal" && node.badge !== undefined && node.badge !== "" ? (
          <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-background/90 border border-border/50 tabular-nums">
            {node.badge}
          </span>
        ) : null}
      </div>
      {node.actions ? (
        <div
          data-mm-action
          className="flex flex-wrap gap-1 mt-2.5 pt-2 border-t border-black/5 dark:border-white/10 justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {node.actions}
        </div>
      ) : null}
    </div>
  );

  const nodeEl = node.href ? (
    <Link
      to={node.href}
      className="no-underline text-inherit block"
      onClick={(e) => e.stopPropagation()}
    >
      {NodeInner}
    </Link>
  ) : (
    NodeInner
  );

  if (layout === "horizontal") {
    return (
      <div className="flex flex-row items-center" dir="rtl">
        {nodeEl}
        {hasKids && isOpen && (
          <>
            <HorizontalStem color={styles.line} onToggle={() => toggle(node.id)} />
            <div className="flex flex-col justify-center">
              {kids.map((child, i) => (
                <div key={child.id} className="flex items-center py-2" dir="rtl">
                  <HorizontalChildRail
                    color={styles.line}
                    isFirst={i === 0}
                    isLast={i === kids.length - 1}
                    only={kids.length === 1}
                  />
                  <MindMapBranch
                    node={child}
                    expanded={expanded}
                    toggle={toggle}
                    depth={depth + 1}
                    layout={layout}
                  />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      {nodeEl}
      {hasKids && isOpen && (
        <>
          <VerticalConnectors count={kids.length} color={styles.line} />
          <div className="flex flex-row flex-wrap justify-center gap-x-8 gap-y-6 items-start">
            {kids.map((child) => (
              <MindMapBranch
                key={child.id}
                node={child}
                expanded={expanded}
                toggle={toggle}
                depth={depth + 1}
                layout={layout}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

type Props = {
  roots: MindMapNodeData[];
  minHeight?: number | string;
  className?: string;
  emptyMessage?: string;
  /** إظهار مفتاح الألوان */
  showLegend?: boolean;
  defaultLayout?: MindMapLayout;
};

/**
 * خريطة ذهنية عمودية (من فوق لتحت) أو أفقية (من اليمين لليسار).
 */
export function MindMapTree({
  roots,
  minHeight = "62vh",
  className,
  emptyMessage = "لا توجد عناصر لعرضها",
  showLegend = true,
  defaultLayout = "vertical",
}: Props) {
  const [zoom, setZoom] = useState(0.9);
  const [layout, setLayout] = useState<MindMapLayout>(() => readSavedLayout(defaultLayout));
  const [expanded, setExpanded] = useState<Set<string>>(() => defaultExpandedIds(roots));

  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_PREF_KEY, layout);
    } catch {
      /* تجاهل حصّة التخزين */
    }
  }, [layout]);

  const allIds = useMemo(() => collectExpandableIds(roots), [roots]);
  const tones = useMemo(() => collectTones(roots), [roots]);

  const toggle = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  if (!roots.length) {
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setZoom((z) => Math.min(z + 0.1, 1.6))}
        >
          <ZoomIn className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setZoom((z) => Math.max(z - 0.1, 0.45))}
        >
          <ZoomOut className="h-4 w-4" />
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setZoom(0.9)}>
          <Maximize2 className="h-4 w-4 ml-1" />
          إعادة ضبط
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setExpanded(new Set(allIds))}
        >
          توسيع الكل
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(new Set())}>
          طي الكل
        </Button>
        <Button
          type="button"
          variant={layout === "vertical" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setLayout("vertical");
            setZoom(0.9);
          }}
        >
          <StretchVertical className="h-4 w-4 ml-1" />
          عرض طولي
        </Button>
        <Button
          type="button"
          variant={layout === "horizontal" ? "default" : "outline"}
          size="sm"
          onClick={() => {
            setLayout("horizontal");
            setZoom(0.9);
          }}
        >
          <StretchHorizontal className="h-4 w-4 ml-1" />
          عرض عرضي
        </Button>
        <span className="text-xs text-muted-foreground mr-auto">
          {layout === "horizontal" ? "من اليمين لليسار" : "من فوق لتحت"} · اضغط العقدة لتوسيع/طي التفريعات
        </span>
      </div>

      {showLegend && tones.length > 0 && (
        <div className="flex flex-wrap gap-3 items-center">
          {tones.map((t) => {
            const s = TONE_STYLES[t];
            return (
              <span key={t} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className={cn("w-2.5 h-2.5 rounded-full", s.dot)} />
                {s.label}
              </span>
            );
          })}
        </div>
      )}

      <div
        className={cn(
          "rounded-2xl border border-border/60 overflow-auto",
          layout === "horizontal"
            ? "bg-slate-50/80"
            : "bg-[radial-gradient(circle_at_1px_1px,hsl(var(--border))_1px,transparent_0)] bg-[length:22px_22px]"
        )}
        style={{ minHeight, maxHeight: "82vh" }}
      >
        <div
          className="p-10 min-w-max"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: layout === "horizontal" ? "top right" : "top center",
          }}
        >
          <div className={cn(layout === "horizontal" ? "flex flex-col gap-10 items-start" : "flex flex-col gap-14 items-center")}>
            {roots.map((root) => (
              <MindMapBranch
                key={root.id}
                node={root}
                expanded={expanded}
                toggle={toggle}
                depth={0}
                layout={layout}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
