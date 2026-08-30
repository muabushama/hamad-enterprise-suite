import { useState, useCallback, useRef } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ZoomIn, ZoomOut, Maximize2 } from "lucide-react";
import {
  type Account,
  loadAccounts,
  getChildren,
  calcGroupBalance,
  mainSectionLabels,
} from "@/lib/accounts";

const sectionColors: Record<string, { bg: string; border: string; text: string; line: string }> = {
  assets: { bg: "bg-blue-50 dark:bg-blue-950/40", border: "border-blue-300 dark:border-blue-700", text: "text-blue-700 dark:text-blue-300", line: "#3b82f6" },
  equity: { bg: "bg-purple-50 dark:bg-purple-950/40", border: "border-purple-300 dark:border-purple-700", text: "text-purple-700 dark:text-purple-300", line: "#a855f7" },
  liabilities: { bg: "bg-red-50 dark:bg-red-950/40", border: "border-red-300 dark:border-red-700", text: "text-red-700 dark:text-red-300", line: "#ef4444" },
  revenue: { bg: "bg-green-50 dark:bg-green-950/40", border: "border-green-300 dark:border-green-700", text: "text-green-700 dark:text-green-300", line: "#22c55e" },
  expenses: { bg: "bg-orange-50 dark:bg-orange-950/40", border: "border-orange-300 dark:border-orange-700", text: "text-orange-700 dark:text-orange-300", line: "#f97316" },
};

function formatCurrency(n: number): string {
  if (n === 0) return "";
  return `${Math.abs(n).toLocaleString("ar-EG")} ج.م`;
}

function MindMapNode({
  account,
  accounts,
  expanded,
  toggleExpand,
  onView,
  depth = 0,
}: {
  account: Account;
  accounts: Account[];
  expanded: Set<string>;
  toggleExpand: (code: string) => void;
  onView: (a: Account) => void;
  depth?: number;
}) {
  const children = getChildren(accounts, account.code);
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(account.code);
  const colors = sectionColors[account.mainSection] || sectionColors.assets;
  const balance = calcGroupBalance(accounts, account.code);

  return (
    <div className="flex items-start gap-0" style={{ direction: "ltr" }}>
      <div
        className={`relative rounded-xl border-2 px-4 py-3 min-w-[160px] max-w-[220px] cursor-pointer transition-all duration-200 hover:shadow-lg hover:scale-105 ${colors.bg} ${colors.border}`}
        onClick={() => (hasChildren ? toggleExpand(account.code) : onView(account))}
        onDoubleClick={() => onView(account)}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-[10px] bg-background/60 px-1.5 py-0.5 rounded text-muted-foreground">{account.code}</span>
          {account.isSystemAccount && <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />}
        </div>
        <div className={`font-bold text-sm ${colors.text}`}>{account.name}</div>
        <div className="text-[10px] text-muted-foreground">{account.nameEn}</div>
        {balance !== 0 && <div className="font-mono text-xs mt-1 font-bold">{formatCurrency(balance)}</div>}
        {hasChildren && (
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-background border-2 border-current flex items-center justify-center text-[10px] font-bold" style={{ color: colors.line }}>
            {isExpanded ? "−" : children.length}
          </div>
        )}
      </div>
      {hasChildren && isExpanded && (
        <div className="flex items-center">
          <div className="w-8 relative">
            <div className="absolute top-1/2 left-0 right-0 h-0.5" style={{ backgroundColor: colors.line, opacity: 0.4 }} />
          </div>
          <div className="flex flex-col gap-2 relative">
            {children.map((child) => (
              <div key={child.code} className="flex items-center">
                <div className="w-4 relative">
                  <div className="absolute top-1/2 left-0 right-0 h-0.5" style={{ backgroundColor: sectionColors[child.mainSection]?.line || colors.line, opacity: 0.4 }} />
                </div>
                <MindMapNode account={child} accounts={accounts} expanded={expanded} toggleExpand={toggleExpand} onView={onView} depth={depth + 1} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AccountsTreeMapPage() {
  const accounts = loadAccounts();
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["1", "2", "3", "4", "5"]));
  const [zoom, setZoom] = useState(0.85);
  const [viewAccount, setViewAccount] = useState<Account | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleExpand = useCallback((code: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  const expandAll = () => {
    setExpanded(new Set(accounts.filter((a) => getChildren(accounts, a.code).length > 0).map((a) => a.code)));
  };

  const rootAccounts = getChildren(accounts, null);

  return (
    <div className="space-y-4">
      <PageHeader title="خريطة الحسابات" subtitle="شجرة الحسابات المعتمدة — 5 تبويبات رئيسية" />

      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="outline" size="sm" onClick={() => setZoom((z) => Math.min(z + 0.1, 1.5))}><ZoomIn className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setZoom((z) => Math.max(z - 0.1, 0.4))}><ZoomOut className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setZoom(0.85)}><Maximize2 className="h-4 w-4 ml-1" />إعادة ضبط</Button>
        <Button variant="outline" size="sm" onClick={expandAll}>توسيع الكل</Button>
        <Button variant="outline" size="sm" onClick={() => setExpanded(new Set())}>طي الكل</Button>
        <div className="flex gap-2 mr-auto">
          {Object.entries(mainSectionLabels).map(([k, v]) => (
            <Badge key={k} variant="outline" className={`text-[10px] ${sectionColors[k]?.text} ${sectionColors[k]?.border}`}>{v}</Badge>
          ))}
        </div>
      </div>

      <div ref={containerRef} className="rounded-xl border border-border bg-card overflow-auto" style={{ minHeight: "500px", maxHeight: "80vh" }}>
        <div className="p-8 min-w-max" style={{ transform: `scale(${zoom})`, transformOrigin: "top right" }}>
          <div className="flex flex-col gap-6">
            {rootAccounts.map((acc) => (
              <MindMapNode key={acc.code} account={acc} accounts={accounts} expanded={expanded} toggleExpand={toggleExpand} onView={setViewAccount} />
            ))}
          </div>
        </div>
      </div>

      <Dialog open={!!viewAccount} onOpenChange={() => setViewAccount(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الحساب</DialogTitle></DialogHeader>
          {viewAccount && (
            <div className="space-y-3">
              {[
                { label: "التبويب", value: mainSectionLabels[viewAccount.mainSection] },
                { label: "الكود", value: viewAccount.code },
                { label: "الاسم", value: viewAccount.name },
                { label: "الرصيد", value: formatCurrency(calcGroupBalance(accounts, viewAccount.code)) || "—" },
              ].map((r) => (
                <div key={r.label} className="flex justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground text-sm">{r.label}</span>
                  <span className="font-medium text-sm">{r.value}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
