import { useState, useCallback, useRef, useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ZoomIn, ZoomOut, Maximize2, Eye } from "lucide-react";

interface Account {
  code: string;
  name: string;
  nameEn: string;
  type: string;
  nature: string;
  parentCode: string | null;
  balance: number;
  isSystemAccount: boolean;
  systemRole?: string;
}

const typeColors: Record<string, { bg: string; border: string; text: string; line: string }> = {
  asset: { bg: "bg-blue-50 dark:bg-blue-950/40", border: "border-blue-300 dark:border-blue-700", text: "text-blue-700 dark:text-blue-300", line: "#3b82f6" },
  liability: { bg: "bg-red-50 dark:bg-red-950/40", border: "border-red-300 dark:border-red-700", text: "text-red-700 dark:text-red-300", line: "#ef4444" },
  equity: { bg: "bg-purple-50 dark:bg-purple-950/40", border: "border-purple-300 dark:border-purple-700", text: "text-purple-700 dark:text-purple-300", line: "#a855f7" },
  revenue: { bg: "bg-green-50 dark:bg-green-950/40", border: "border-green-300 dark:border-green-700", text: "text-green-700 dark:text-green-300", line: "#22c55e" },
  expense: { bg: "bg-orange-50 dark:bg-orange-950/40", border: "border-orange-300 dark:border-orange-700", text: "text-orange-700 dark:text-orange-300", line: "#f97316" },
};

const typeLabels: Record<string, string> = {
  asset: "أصول", liability: "خصوم", equity: "حقوق ملكية", revenue: "إيرادات", expense: "مصروفات",
};

const accounts: Account[] = [
  { code: "1", name: "الأصول", nameEn: "Assets", type: "asset", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false },
  { code: "1.1", name: "الأصول المتداولة", nameEn: "Current Assets", type: "asset", nature: "debit", parentCode: "1", balance: 0, isSystemAccount: false },
  { code: "1.1.1", name: "الخزنة", nameEn: "Cash", type: "asset", nature: "debit", parentCode: "1.1", balance: 2340000, isSystemAccount: true, systemRole: "cash" },
  { code: "1.1.2", name: "البنك", nameEn: "Bank", type: "asset", nature: "debit", parentCode: "1.1", balance: 5200000, isSystemAccount: true, systemRole: "bank" },
  { code: "1.1.3", name: "العملاء", nameEn: "Receivable", type: "asset", nature: "debit", parentCode: "1.1", balance: 1850000, isSystemAccount: true },
  { code: "1.1.4", name: "المخزون", nameEn: "Inventory", type: "asset", nature: "debit", parentCode: "1.1", balance: 3400000, isSystemAccount: true },
  { code: "1.2", name: "الأصول الثابتة", nameEn: "Fixed Assets", type: "asset", nature: "debit", parentCode: "1", balance: 0, isSystemAccount: false },
  { code: "1.2.1", name: "أجهزة ومعدات", nameEn: "Equipment", type: "asset", nature: "debit", parentCode: "1.2", balance: 850000, isSystemAccount: false },
  { code: "1.2.2", name: "أثاث", nameEn: "Furniture", type: "asset", nature: "debit", parentCode: "1.2", balance: 320000, isSystemAccount: false },
  { code: "1.2.3", name: "سيارات", nameEn: "Vehicles", type: "asset", nature: "debit", parentCode: "1.2", balance: 650000, isSystemAccount: false },
  { code: "2", name: "الخصوم", nameEn: "Liabilities", type: "liability", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false },
  { code: "2.1", name: "خصوم متداولة", nameEn: "Current Liabilities", type: "liability", nature: "credit", parentCode: "2", balance: 0, isSystemAccount: false },
  { code: "2.1.1", name: "الموردين", nameEn: "Payable", type: "liability", nature: "credit", parentCode: "2.1", balance: 980000, isSystemAccount: true },
  { code: "2.1.2", name: "ضريبة القيمة المضافة", nameEn: "VAT", type: "liability", nature: "credit", parentCode: "2.1", balance: 245000, isSystemAccount: true },
  { code: "2.1.3", name: "مصاريف مستحقة", nameEn: "Accrued", type: "liability", nature: "credit", parentCode: "2.1", balance: 180000, isSystemAccount: false },
  { code: "2.2", name: "خصوم طويلة الأجل", nameEn: "Long-term", type: "liability", nature: "credit", parentCode: "2", balance: 0, isSystemAccount: false },
  { code: "2.2.1", name: "القروض", nameEn: "Loans", type: "liability", nature: "credit", parentCode: "2.2", balance: 1500000, isSystemAccount: false },
  { code: "3", name: "حقوق الملكية", nameEn: "Equity", type: "equity", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false },
  { code: "3.1", name: "رأس المال", nameEn: "Capital", type: "equity", nature: "credit", parentCode: "3", balance: 10000000, isSystemAccount: false },
  { code: "3.2", name: "المسحوبات", nameEn: "Drawings", type: "equity", nature: "debit", parentCode: "3", balance: 200000, isSystemAccount: false },
  { code: "3.3", name: "الأرباح المحتجزة", nameEn: "Retained", type: "equity", nature: "credit", parentCode: "3", balance: 1350000, isSystemAccount: false },
  { code: "4", name: "الإيرادات", nameEn: "Revenue", type: "revenue", nature: "credit", parentCode: null, balance: 0, isSystemAccount: false },
  { code: "4.1", name: "المبيعات", nameEn: "Sales", type: "revenue", nature: "credit", parentCode: "4", balance: 8500000, isSystemAccount: true },
  { code: "4.2", name: "إيرادات خدمات", nameEn: "Services", type: "revenue", nature: "credit", parentCode: "4", balance: 1200000, isSystemAccount: false },
  { code: "4.3", name: "خصومات", nameEn: "Discounts", type: "revenue", nature: "debit", parentCode: "4", balance: 350000, isSystemAccount: true },
  { code: "5", name: "المصروفات", nameEn: "Expenses", type: "expense", nature: "debit", parentCode: null, balance: 0, isSystemAccount: false },
  { code: "5.1", name: "تكلفة المبيعات", nameEn: "COGS", type: "expense", nature: "debit", parentCode: "5", balance: 0, isSystemAccount: false },
  { code: "5.1.1", name: "مشتريات", nameEn: "Purchases", type: "expense", nature: "debit", parentCode: "5.1", balance: 4200000, isSystemAccount: false },
  { code: "5.2", name: "مصروفات إدارية", nameEn: "G&A", type: "expense", nature: "debit", parentCode: "5", balance: 0, isSystemAccount: false },
  { code: "5.2.1", name: "مرتبات", nameEn: "Salaries", type: "expense", nature: "debit", parentCode: "5.2", balance: 1800000, isSystemAccount: true },
  { code: "5.2.2", name: "إيجار", nameEn: "Rent", type: "expense", nature: "debit", parentCode: "5.2", balance: 360000, isSystemAccount: false },
  { code: "5.3", name: "تسويق", nameEn: "Marketing", type: "expense", nature: "debit", parentCode: "5", balance: 0, isSystemAccount: false },
  { code: "5.3.1", name: "إعلان", nameEn: "Ads", type: "expense", nature: "debit", parentCode: "5.3", balance: 220000, isSystemAccount: false },
];

function getChildren(parentCode: string | null): Account[] {
  return accounts.filter(a => a.parentCode === parentCode).sort((a, b) => a.code.localeCompare(b.code));
}

function calcBalance(code: string): number {
  const children = accounts.filter(a => a.parentCode === code);
  if (children.length === 0) return accounts.find(a => a.code === code)?.balance || 0;
  return children.reduce((s, c) => s + calcBalance(c.code), 0);
}

function formatCurrency(n: number): string {
  if (n === 0) return "";
  return `${Math.abs(n).toLocaleString("ar-EG")} ج.م`;
}

// Mind Map Node Component
function MindMapNode({
  account,
  expanded,
  toggleExpand,
  onView,
  depth = 0,
}: {
  account: Account;
  expanded: Set<string>;
  toggleExpand: (code: string) => void;
  onView: (a: Account) => void;
  depth?: number;
}) {
  const children = getChildren(account.code);
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(account.code);
  const colors = typeColors[account.type] || typeColors.asset;
  const balance = calcBalance(account.code);

  return (
    <div className="flex items-start gap-0" style={{ direction: "ltr" }}>
      {/* Node */}
      <div
        className={`
          relative rounded-xl border-2 px-4 py-3 min-w-[160px] max-w-[220px]
          cursor-pointer transition-all duration-200 hover:shadow-lg hover:scale-105
          ${colors.bg} ${colors.border}
        `}
        onClick={() => hasChildren ? toggleExpand(account.code) : onView(account)}
        onDoubleClick={() => onView(account)}
      >
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-[10px] bg-background/60 px-1.5 py-0.5 rounded text-muted-foreground">{account.code}</span>
          {account.isSystemAccount && <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />}
        </div>
        <div className={`font-bold text-sm ${colors.text}`}>{account.name}</div>
        <div className="text-[10px] text-muted-foreground">{account.nameEn}</div>
        {balance > 0 && <div className="font-mono text-xs mt-1 font-bold">{formatCurrency(balance)}</div>}
        {hasChildren && (
          <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-background border-2 border-current flex items-center justify-center text-[10px] font-bold" style={{ color: colors.line }}>
            {isExpanded ? "−" : children.length}
          </div>
        )}
      </div>

      {/* Children */}
      {hasChildren && isExpanded && (
        <div className="flex items-center">
          {/* Connector line */}
          <div className="w-8 relative">
            <div className="absolute top-1/2 left-0 right-0 h-0.5" style={{ backgroundColor: colors.line, opacity: 0.4 }} />
          </div>
          <div className="flex flex-col gap-2 relative">
            {/* Vertical connector */}
            {children.length > 1 && (
              <div
                className="absolute right-0 w-0.5"
                style={{
                  backgroundColor: colors.line,
                  opacity: 0.3,
                  top: "20px",
                  bottom: "20px",
                }}
              />
            )}
            {children.map((child) => (
              <div key={child.code} className="flex items-center">
                <div className="w-4 relative">
                  <div className="absolute top-1/2 left-0 right-0 h-0.5" style={{ backgroundColor: typeColors[child.type]?.line || colors.line, opacity: 0.4 }} />
                </div>
                <MindMapNode
                  account={child}
                  expanded={expanded}
                  toggleExpand={toggleExpand}
                  onView={onView}
                  depth={depth + 1}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AccountsTreeMapPage() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["1", "2", "3", "4", "5"]));
  const [zoom, setZoom] = useState(0.85);
  const [viewAccount, setViewAccount] = useState<Account | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleExpand = useCallback((code: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  }, []);

  const expandAll = () => {
    setExpanded(new Set(accounts.filter(a => getChildren(a.code).length > 0).map(a => a.code)));
  };

  const collapseAll = () => setExpanded(new Set());

  const rootAccounts = getChildren(null);

  return (
    <div className="space-y-4">
      <PageHeader title="خريطة الحسابات" subtitle="عرض شجرة الحسابات بنظام الخريطة الذهنية (Mind Map)" />

      {/* Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <Button variant="outline" size="sm" onClick={() => setZoom(z => Math.min(z + 0.1, 1.5))}><ZoomIn className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setZoom(z => Math.max(z - 0.1, 0.4))}><ZoomOut className="h-4 w-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => setZoom(0.85)}><Maximize2 className="h-4 w-4 ml-1" />إعادة ضبط</Button>
        <Button variant="outline" size="sm" onClick={expandAll}>توسيع الكل</Button>
        <Button variant="outline" size="sm" onClick={collapseAll}>طي الكل</Button>
        <div className="flex gap-2 mr-auto">
          {Object.entries(typeLabels).map(([k, v]) => (
            <Badge key={k} variant="outline" className={`text-[10px] ${typeColors[k].text} ${typeColors[k].border}`}>{v}</Badge>
          ))}
        </div>
      </div>

      {/* Mind Map Container */}
      <div ref={containerRef} className="rounded-xl border border-border bg-card overflow-auto" style={{ minHeight: "500px", maxHeight: "80vh" }}>
        <div className="p-8 min-w-max" style={{ transform: `scale(${zoom})`, transformOrigin: "top right" }}>
          <div className="flex flex-col gap-6">
            {rootAccounts.map(acc => (
              <MindMapNode
                key={acc.code}
                account={acc}
                expanded={expanded}
                toggleExpand={toggleExpand}
                onView={setViewAccount}
              />
            ))}
          </div>
        </div>
      </div>

      {/* View Dialog */}
      <Dialog open={!!viewAccount} onOpenChange={() => setViewAccount(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الحساب</DialogTitle></DialogHeader>
          {viewAccount && (
            <div className="space-y-3">
              {[
                { label: "الكود", value: viewAccount.code },
                { label: "الاسم", value: viewAccount.name },
                { label: "English", value: viewAccount.nameEn },
                { label: "النوع", value: typeLabels[viewAccount.type] },
                { label: "الطبيعة", value: viewAccount.nature === "debit" ? "مدين" : "دائن" },
                { label: "الرصيد", value: formatCurrency(calcBalance(viewAccount.code)) || "—" },
                { label: "حسابات فرعية", value: String(getChildren(viewAccount.code).length) },
              ].map(r => (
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
