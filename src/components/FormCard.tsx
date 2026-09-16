import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/** قسم فورم مقفول بالعنوان — يُفتح بالضغط */
export function FormCard({
  title,
  defaultOpen = false,
  className,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className={cn("group/form-card rounded-lg border bg-card text-card-foreground shadow-sm", className)}>
      <CollapsibleTrigger className="flex w-full items-center justify-between gap-3 px-6 py-4 text-right">
        <span className="text-lg font-extrabold text-zinc-950 dark:text-white">{title}</span>
        <ChevronDown className="h-5 w-5 shrink-0 text-zinc-950 transition-transform group-data-[state=open]/form-card:rotate-180 dark:text-white" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-4 px-6 pb-6">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
