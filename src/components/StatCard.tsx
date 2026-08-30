import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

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
  return (
    <div className={cn("stat-card animate-fade-in", onClick && "cursor-pointer hover:ring-2 hover:ring-primary/20")} onClick={onClick}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted-foreground mb-1">{title}</p>
          <p className="text-2xl font-bold text-foreground">{value}</p>
          {change && (
            <p className={cn(
              "text-xs mt-1 font-medium",
              changeType === "positive" && "text-success",
              changeType === "negative" && "text-destructive",
              changeType === "neutral" && "text-muted-foreground"
            )}>
              {change}
            </p>
          )}
        </div>
        <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center", iconColor || "bg-primary/10 text-primary")}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}
