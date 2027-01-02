import { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { cn } from "@/lib/utils";
import { statToneFor } from "@/lib/uiPalette";

interface StatCardProps {
  title: string;
  value: string;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
  iconColor?: string;
  onClick?: () => void;
}

export function StatCard({ title, value, change, changeType = "neutral", icon: Icon, iconColor, onClick }: StatCardProps) {
  const { loading } = useErpLoadState();
  const tone = statToneFor(title);
  if (loading) {
    return (
      <div className={cn("stat-card animate-fade-in space-y-3 p-4", tone.wrap)} aria-busy="true">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "stat-card animate-fade-in",
        tone.wrap,
        onClick && "cursor-pointer hover:-translate-y-0.5",
      )}
      onClick={onClick}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-2xl font-extrabold tabular-nums tracking-tight", tone.value)}>{value}</p>
          <p className={cn("mt-1 text-sm font-medium", tone.title)}>{title}</p>
          {change && (
            <p
              className={cn(
                "mt-1 text-xs font-medium",
                changeType === "positive" && "text-success",
                changeType === "negative" && "text-destructive",
                changeType === "neutral" && "text-muted-foreground",
              )}
            >
              {change}
            </p>
          )}
        </div>
        <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", iconColor || tone.icon)}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}
