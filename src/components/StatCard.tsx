import { LucideIcon } from "lucide-react";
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
  const tone = statToneFor(title);
  return (
    <div className={cn("stat-card animate-fade-in", tone.wrap, onClick && "cursor-pointer hover:ring-2 hover:ring-primary/15")} onClick={onClick}>
      <div className="flex items-start justify-between">
        <div>
          <p className={cn("mb-1 text-sm font-semibold", tone.title)}>{title}</p>
          <p className="text-2xl font-bold text-foreground">{value}</p>
          {change && (
            <p className={cn(
              "mt-1 text-xs font-medium",
              changeType === "positive" && "text-success",
              changeType === "negative" && "text-destructive",
              changeType === "neutral" && "text-muted-foreground",
            )}>
              {change}
            </p>
          )}
        </div>
        <div className={cn("flex h-12 w-12 items-center justify-center rounded-xl", iconColor || tone.icon)}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}
