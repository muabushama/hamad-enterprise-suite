import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";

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

const TONE_STYLES: Record<
  MindMapTone,
  { box: string; title: string; line: string; dot: string; label: string }
> = {
  root: {
    box: "bg-sky-100 border-sky-500 dark:bg-sky-950/60 dark:border-sky-400 shadow-md",
    title: "text-sky-950 dark:text-sky-50 text-lg",
    line: "#0284c7",
    dot: "bg-sky-600",
    label: "جذر / علامة",
  },
  category: {
    box: "bg-indigo-100 border-indigo-500 dark:bg-indigo-950/50 dark:border-indigo-400 shadow-sm",
    title: "text-indigo-950 dark:text-indigo-50 text-base",
    line: "#6366f1",
    dot: "bg-indigo-600",
    label: "تصنيف",
  },
  subcategory: {
    box: "bg-cyan-100 border-cyan-500 dark:bg-cyan-950/50 dark:border-cyan-400",
    title: "text-cyan-950 dark:text-cyan-50 text-base",
    line: "#06b6d4",
    dot: "bg-cyan-600",
    label: "تصنيف فرعي",
  },
  branch: {
    box: "bg-cyan-100 border-cyan-500 dark:bg-cyan-950/50 dark:border-cyan-400",
    title: "text-cyan-950 dark:text-cyan-50 text-base",
    line: "#0891b2",
    dot: "bg-cyan-600",
    label: "فرع نشاط",
  },
  type: {
    box: "bg-teal-100 border-teal-500 dark:bg-teal-950/50 dark:border-teal-400",
    title: "text-teal-950 dark:text-teal-50 text-base",
    line: "#0d9488",
    dot: "bg-teal-600",
    label: "نوع",
  },
  model: {
    box: "bg-amber-100 border-amber-500 dark:bg-amber-950/50 dark:border-amber-400",
    title: "text-amber-950 dark:text-amber-50 text-base",
    line: "#d97706",
    dot: "bg-amber-600",
    label: "موديل",
  },
  series: {
    box: "bg-rose-100 border-rose-500 dark:bg-rose-950/50 dark:border-rose-400",
    title: "text-rose-950 dark:text-rose-50 text-sm",
    line: "#e11d48",
    dot: "bg-rose-600",
    label: "سلسلة",
  },
  variant: {
    box: "bg-violet-100 border-violet-500 dark:bg-violet-950/50 dark:border-violet-400",
    title: "text-violet-950 dark:text-violet-50 text-sm",
    line: "#7c3aed",
    dot: "bg-violet-600",
    label: "متغير",
  },
  leaf: {
    box: "bg-stone-100 border-stone-400 dark:bg-stone-900/60 dark:border-stone-500",
    title: "text-stone-900 dark:text-stone-50 text-sm",
    line: "#78716c",
    dot: "bg-stone-600",
    label: "ورقة",
  },
  product: {
    box: "bg-emerald-100 border-emerald-500 dark:bg-emerald-950/50 dark:border-emerald-400",
    title: "text-emerald-950 dark:text-emerald-50 text-sm",
    line: "#059669",
    dot: "bg-emerald-600",
    label: "منتج",
  },
  warehouse: {
    box: "bg-blue-100 border-blue-600 dark:bg-blue-950/60 dark:border-blue-400 shadow-md",
    title: "text-blue-950 dark:text-blue-50 text-lg",
    line: "#2563eb",
    dot: "bg-blue-600",
    label: "مخزن",
  },
  room: {
    box: "bg-teal-100 border-teal-500 dark:bg-teal-950/50 dark:border-teal-400",
    title: "text-teal-950 dark:text-teal-50 text-base",
    line: "#0f766e",
    dot: "bg-teal-700",
    label: "غرفة",
  },
  bay: {
    box: "bg-orange-100 border-orange-500 dark:bg-orange-950/50 dark:border-orange-400",
    title: "text-orange-950 dark:text-orange-50 text-base",
    line: "#ea580c",
    dot: "bg-orange-600",
    label: "باكية",
  },
  column: {
    box: "bg-yellow-100 border-yellow-500 dark:bg-yellow-950/50 dark:border-yellow-500",
    title: "text-yellow-950 dark:text-yellow-50 text-sm",
    line: "#ca8a04",
    dot: "bg-yellow-600",
    label: "عمود",
  },
  slot: {
    box: "bg-fuchsia-100 border-fuchsia-500 dark:bg-fuchsia-950/50 dark:border-fuchsia-400",
    title: "text-fuchsia-950 dark:text-fuchsia-50 text-sm",
    line: "#c026d3",
    dot: "bg-fuchsia-600",
    label: "رف",
  },
  department: {
    box: "bg-blue-100 border-blue-600 dark:bg-blue-950/60 dark:border-blue-400 shadow-md",
    title: "text-blue-950 dark:text-blue-50 text-lg",
    line: "#2563eb",
    dot: "bg-blue-600",
    label: "قسم أساسي",
  },
  subdepartment: {
    box: "bg-teal-100 border-teal-500 dark:bg-teal-950/50 dark:border-teal-400",
    title: "text-teal-950 dark:text-teal-50 text-base",
    line: "#0f766e",
    dot: "bg-teal-700",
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
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.9"
        />
        {count > 1 && (
          <>
            <line
              x1={`${100 / (count * 2)}%`}
              y1="50%"
              x2={`${100 - 100 / (count * 2)}%`}
              y2="50%"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.85"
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
                    strokeWidth="3"
                    strokeLinecap="round"
                    opacity="0.85"
                  />
                  <circle
                    cx={`${x}%`}
                    cy="100%"
                    r="5"
                    fill={color}
                    stroke="white"
                    strokeWidth="2"
                  />
                </g>
              );
            })}
          </>
        )}
        {count === 1 && (
          <circle cx="50%" cy="100%" r="5" fill={color} stroke="white" strokeWidth="2" />
        )}
      </svg>
    </div>
  );
}

function MindMapBranch({
  node,
  expanded,
  toggle,
  depth,
}: {
  node: MindMapNodeData;
  expanded: Set<string>;
  toggle: (id: string) => void;
  depth: number;
}) {
  const tone = node.tone || (depth === 0 ? "root" : depth === 1 ? "branch" : "leaf");
  const styles = TONE_STYLES[tone] || TONE_STYLES.leaf;
  const kids = node.children || [];
  const hasKids = kids.length > 0;
  const isOpen = expanded.has(node.id);

  const NodeInner = (
    <div
      className={cn(
        "relative rounded-2xl border-[3px] px-5 py-4 min-w-[200px] max-w-[300px] mx-auto transition-all duration-200",
        "hover:shadow-lg hover:-translate-y-0.5",
        styles.box,
        node.href && "cursor-pointer"
      )}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-mm-action]")) return;
        if (hasKids) toggle(node.id);
      }}
    >
      {hasKids && (
        <button
          type="button"
          data-mm-action
          className={cn(
            "absolute -bottom-3 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full border-2 border-white dark:border-background",
            "flex items-center justify-center text-[11px] font-bold text-white shadow z-10",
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
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 text-center sm:text-right">
          <div className={cn("font-bold leading-snug break-words", styles.title)}>{node.title}</div>
          {node.subtitle ? (
            <div className="text-xs text-muted-foreground mt-1 leading-relaxed break-words">
              {node.subtitle}
            </div>
          ) : null}
        </div>
        {node.badge !== undefined && node.badge !== "" ? (
          <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-background/90 border border-border/60 tabular-nums">
            {node.badge}
          </span>
        ) : null}
      </div>
      {node.actions ? (
        <div
          data-mm-action
          className="flex flex-wrap gap-1 mt-3 pt-2 border-t border-black/10 dark:border-white/10 justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {node.actions}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col items-center">
      {node.href ? (
        <Link
          to={node.href}
          className="no-underline text-inherit block"
          onClick={(e) => e.stopPropagation()}
        >
          {NodeInner}
        </Link>
      ) : (
        NodeInner
      )}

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
};

/**
 * خريطة ذهنية عمودية (من فوق لتحت) بألوان مختلفة لكل مستوى وخطوط ربط واضحة.
 */
export function MindMapTree({
  roots,
  minHeight = "62vh",
  className,
  emptyMessage = "لا توجد عناصر لعرضها",
  showLegend = true,
}: Props) {
  const [zoom, setZoom] = useState(0.9);
  const [expanded, setExpanded] = useState<Set<string>>(() => defaultExpandedIds(roots));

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
        <span className="text-xs text-muted-foreground mr-auto">
          من فوق لتحت · اضغط العقدة لتوسيع/طي التفريعات
        </span>
      </div>

      {showLegend && tones.length > 0 && (
        <div className="flex flex-wrap gap-2 items-center">
          <span className="text-xs text-muted-foreground">مفتاح الألوان:</span>
          {tones.map((t) => {
            const s = TONE_STYLES[t];
            return (
              <span
                key={t}
                className={cn(
                  "inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg border-2",
                  s.box,
                  s.title
                )}
              >
                <span className={cn("w-2.5 h-2.5 rounded-full", s.dot)} />
                {s.label}
              </span>
            );
          })}
        </div>
      )}

      <div
        className="rounded-2xl border-2 border-border/80 bg-[radial-gradient(circle_at_1px_1px,hsl(var(--border))_1px,transparent_0)] bg-[length:22px_22px] overflow-auto"
        style={{ minHeight, maxHeight: "82vh" }}
      >
        <div
          className="p-10 min-w-max"
          style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
        >
          <div className="flex flex-col gap-14 items-center">
            {roots.map((root) => (
              <MindMapBranch
                key={root.id}
                node={root}
                expanded={expanded}
                toggle={toggle}
                depth={0}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
