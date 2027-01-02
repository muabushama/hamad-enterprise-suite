import type { ReactNode } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { ErpDataStatus } from "@/lib/erpDataStatus";

export { Skeleton };

export function TableSkeleton({ columns = 5, rows = 8 }: { columns?: number; rows?: number }) {
  return (
    <div aria-busy="true" aria-live="polite">
      <div className="space-y-3 md:hidden">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <div key={i} className="rounded-2xl border bg-card p-4 space-y-3">
            {Array.from({ length: Math.min(columns, 4) }).map((__, j) => (
              <Skeleton key={j} className="h-4 w-full" />
            ))}
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-2xl border bg-card md:block">
        <div className="grid gap-0" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }).map((_, i) => (
            <div key={`h-${i}`} className="border-b p-3">
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
          {Array.from({ length: rows * columns }).map((_, i) => (
            <div key={i} className="border-b p-3">
              <Skeleton className="h-4 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StatCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="stat-card space-y-3 p-4">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border bg-card p-4 space-y-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
      <Skeleton className="h-6 w-40" />
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-10 w-full" />
        </div>
      ))}
      <div className="flex gap-2">
        <Skeleton className="h-10 w-28" />
        <Skeleton className="h-10 w-24" />
      </div>
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div className="rounded-2xl border bg-card p-4 space-y-4">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-56 w-full" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <StatCardsSkeleton count={4} />
      <StatCardsSkeleton count={4} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <TableSkeleton columns={5} rows={5} />
        <TableSkeleton columns={4} rows={5} />
      </div>
    </div>
  );
}

export function PosSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <StatCardsSkeleton count={4} />
      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="rounded-2xl border bg-card p-4 space-y-3">
          <Skeleton className="h-10 w-full" />
          <CardGridSkeleton count={6} />
        </div>
        <div className="rounded-2xl border bg-card p-4 space-y-3">
          <Skeleton className="h-5 w-28" />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}

export function PageModuleSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-7 w-48" />
      <TableSkeleton />
    </div>
  );
}

export function ErpErrorState({
  message,
  onRetry,
  retrying,
}: {
  message?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border bg-card px-4 py-10 text-center" role="alert">
      <p className="text-sm text-destructive">{message || "تعذر تحميل البيانات"}</p>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying} loading={retrying}>
          <RefreshCw className="h-4 w-4" />
          إعادة المحاولة
        </Button>
      ) : null}
    </div>
  );
}

export function ErpRefreshHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
      <Loader2 className="h-3 w-3 animate-spin" />
      جاري تحديث البيانات…
    </p>
  );
}

export function ErpHydrationGate({
  status,
  onRetry,
  skeleton,
  empty,
  children,
  className,
}: {
  status: ErpDataStatus;
  onRetry?: () => void;
  skeleton: ReactNode;
  empty?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  if (status === "loading") return <div className={cn(className)}>{skeleton}</div>;
  if (status === "error") return <ErpErrorState onRetry={onRetry} />;
  if (status === "empty" && empty) return <div className={cn(className)}>{empty}</div>;
  return (
    <div className={cn(className)}>
      <ErpRefreshHint show={status === "refreshing"} />
      {children}
    </div>
  );
}
