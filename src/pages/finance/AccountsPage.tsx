import { useState, useMemo, useEffect } from "react";
import { usePersistentRows } from "@/hooks/usePersistentRows";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Edit, Trash2, ChevronDown, ChevronLeft, Plus, Search, Link2, FolderTree, Eye, Lock, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Switch } from "@/components/ui/switch";
import {
  type Account, type FinancialStatement, typeLabels, typeColors, natureLabels,
  accountCategoryLabels, costCenterOptions, systemRoleLabels,
  mainSectionLabels, mainSectionColors, statementLabels,
  getChildren, getLevel, getAllDescendantCodes, calcGroupBalance,
  formatCurrency, generateNextCode, loadAccounts,
} from "@/lib/accounts";
import { getAccountCurrentBalanceRaw, getJournalEntries, JOURNAL_UPDATED_EVENT } from "@/lib/journalEntries";
import { printTable } from "@/lib/printUtils";

// Tree card component
function AccountTreeCard({
  account, accounts, expanded, toggleExpand, onEdit, onDelete, onView, onAddChild, showHidden, liveBalances,
}: {
  account: Account; accounts: Account[]; expanded: Set<string>;
  toggleExpand: (code: string) => void; onEdit: (a: Account) => void;
  onDelete: (code: string) => void; onView: (a: Account) => void;
  onAddChild: (parentCode: string) => void; showHidden: boolean;
  liveBalances: Record<string, number>;
}) {
  const level = getLevel(account.code);
  const children = getChildren(accounts, account.code).filter((c) => showHidden || !c.isHidden);
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(account.code);
  const groupBalance = hasChildren
    ? calcGroupBalance(accounts, account.code, liveBalances)
    : liveBalances[account.code] ?? (account.openingBalance || 0);

  return (
    <div className="space-y-2">
      <Card className={`border-2 ${account.isLocked ? "border-muted-foreground/15" : "border-primary/20"}`}>
        <CardContent className="p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-2">
              <div className="flex items-center gap-2">
                {hasChildren ? (
                  <button onClick={() => toggleExpand(account.code)} className="p-0.5 rounded hover:bg-muted">
                    {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronLeft className="h-4 w-4 text-muted-foreground" />}
                  </button>
                ) : (
                  <span className="w-5" />
                )}
                <span className="font-mono text-xs text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">{account.code}</span>
                <span className="font-semibold truncate">{account.name}</span>
                {account.isLocked && <Lock className="h-3 w-3 text-muted-foreground shrink-0" />}
                {account.isHidden && <EyeOff className="h-3 w-3 text-muted-foreground shrink-0" />}
              </div>
              <div className="flex flex-wrap gap-1">
                <span className={`text-xs px-2 py-0.5 rounded-full ${typeColors[account.type]}`}>
                  {typeLabels[account.type]}
                </span>
                <Badge variant="outline" className="text-xs">{natureLabels[account.nature]}</Badge>
                <span className={`text-xs px-2 py-0.5 rounded-full ${mainSectionColors[account.mainSection]}`}>
                  {mainSectionLabels[account.mainSection]}
                </span>
                <Badge variant="outline" className="text-xs">مستوى {level}</Badge>
                {account.costCenter !== "عام" && (
                  <Badge variant="secondary" className="text-xs">{account.costCenter}</Badge>
                )}
                {account.accountCategory !== "general" && (
                  <Badge variant="secondary" className="text-xs">{accountCategoryLabels[account.accountCategory]}</Badge>
                )}
                {account.isSystemAccount && (
                  <Badge variant="outline" className="text-xs border-primary/30 text-primary gap-1">
                    <Link2 className="h-3 w-3" />
                    {account.systemRole && systemRoleLabels[account.systemRole]}
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-mono text-sm">{groupBalance !== 0 ? formatCurrency(groupBalance) : "—"}</p>
                {(account.openingBalance || 0) !== 0 && (
                  <span className="text-[11px] text-muted-foreground">رصيد أول المدة: {formatCurrency(account.openingBalance)}</span>
                )}
              </div>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" title="إضافة حساب فرعي" onClick={() => onAddChild(account.code)}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onView(account)}>
                <Eye className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(account)}>
                <Edit className="h-3.5 w-3.5" />
              </Button>
              {!account.isSystemAccount && !account.isLocked && (
                <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(account.code)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
      {isExpanded && children.length > 0 && (
        <div className="mr-4 border-r-2 border-border pr-3 space-y-2">
          {children.map((child) => (
            <AccountTreeCard
              key={child.code}
              account={child}
              accounts={accounts}
              expanded={expanded}
              toggleExpand={toggleExpand}
              onEdit={onEdit}
              onDelete={onDelete}
              onView={onView}
              onAddChild={onAddChild}
              showHidden={showHidden}
              liveBalances={liveBalances}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const STATEMENT_GROUPS: { statement: FinancialStatement; roots: string[] }[] = [
  { statement: "financial_position", roots: ["1", "3", "2"] },
  { statement: "income", roots: ["4", "5"] },
];

export default function AccountsPage() {
  const [accounts, setAccounts] = usePersistentRows<Account>("erp_accounts_v3", loadAccounts());
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["1", "2", "3", "4", "5"]));
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [filterSection, setFilterSection] = useState<string>("all");
  const [showHidden, setShowHidden] = useState(false);
  const [journalTick, setJournalTick] = useState(0);

  useEffect(() => {
    const bump = () => setJournalTick((t) => t + 1);
    window.addEventListener(JOURNAL_UPDATED_EVENT, bump);
    return () => window.removeEventListener(JOURNAL_UPDATED_EVENT, bump);
  }, []);

  const liveBalances = useMemo(() => {
    const entries = getJournalEntries();
    const map: Record<string, number> = {};
    for (const a of accounts) {
      map[a.code] = getAccountCurrentBalanceRaw(a.code, entries);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, journalTick]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewAccount, setViewAccount] = useState<Account | null>(null);
  const [editItem, setEditItem] = useState<Account | null>(null);
  const [deleteAccountCode, setDeleteAccountCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "", type: "asset" as Account["type"],
    nature: "debit" as Account["nature"], parentCode: "" as string,
    balance: "", isSystemAccount: false, systemRole: "",
    notes: "", accountCategory: "general" as Account["accountCategory"],
    costCenter: "عام", isHidden: false,
  });

  const editLocked = !!editItem?.isLocked;

  const toggleExpand = (code: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };

  const expandAll = () => {
    setExpanded(new Set(accounts.filter(a => getChildren(accounts, a.code).length > 0).map(a => a.code)));
  };
  const collapseAll = () => setExpanded(new Set());

  const filteredAccounts = useMemo(() => {
    let filtered = accounts;
    if (!showHidden) filtered = filtered.filter((a) => !a.isHidden);
    if (search) {
      const s = search.toLowerCase();
      const matched = new Set<string>();
      filtered.forEach(a => {
        if (a.name.includes(s) || a.code.includes(s)) {
          matched.add(a.code);
          let pc = a.parentCode;
          while (pc) { matched.add(pc); pc = filtered.find(x => x.code === pc)?.parentCode || null; }
        }
      });
      filtered = filtered.filter(a => matched.has(a.code));
    }
    if (filterType !== "all") {
      const matched = new Set<string>();
      filtered.forEach(a => {
        if (a.type === filterType) {
          matched.add(a.code);
          let pc = a.parentCode;
          while (pc) { matched.add(pc); pc = filtered.find(x => x.code === pc)?.parentCode || null; }
        }
      });
      filtered = filtered.filter(a => matched.has(a.code));
    }
    if (filterSection !== "all") {
      const matched = new Set<string>();
      filtered.forEach((a) => {
        if (a.mainSection === filterSection) {
          matched.add(a.code);
          let pc = a.parentCode;
          while (pc) {
            matched.add(pc);
            pc = filtered.find((x) => x.code === pc)?.parentCode || null;
          }
        }
      });
      filtered = filtered.filter((a) => matched.has(a.code));
    }
    return filtered;
  }, [accounts, search, filterType, filterSection, showHidden]);

  // Stats - 5 main sections
  const stats = [
    { label: "الأصول", code: "1", color: "text-blue-600 dark:text-blue-400" },
    { label: "حقوق الملكية", code: "2", color: "text-purple-600 dark:text-purple-400" },
    { label: "الالتزامات", code: "3", color: "text-red-600 dark:text-red-400" },
    { label: "الإيرادات", code: "4", color: "text-green-600 dark:text-green-400" },
    { label: "المصروفات", code: "5", color: "text-amber-600 dark:text-amber-400" },
  ];

  const openAdd = (parentCode?: string) => {
    const pc = parentCode || "";
    const parentAcc = accounts.find((a) => a.code === pc);
    const autoType = parentAcc ? parentAcc.type : "asset";
    const autoNature = ["asset", "fixed_asset", "cogs", "operating_expense", "admin_expense", "other"].includes(autoType) ? "debit" : "credit";
    setEditItem(null);
    setForm({ name: "", type: autoType as Account["type"], nature: autoNature as Account["nature"], parentCode: pc, balance: "", isSystemAccount: false, systemRole: "", notes: "", accountCategory: "general", costCenter: "عام", isHidden: false });
    setDialogOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditItem(acc);
    setForm({ name: acc.name, type: acc.type, nature: acc.nature, parentCode: acc.parentCode || "", balance: String(acc.openingBalance || 0), isSystemAccount: acc.isSystemAccount, systemRole: acc.systemRole || "", notes: acc.notes || "", accountCategory: acc.accountCategory || "general", costCenter: acc.costCenter || "عام", isHidden: acc.isHidden });
    setDialogOpen(true);
  };

  const performDeleteAccount = (code: string) => {
    const descendants = getAllDescendantCodes(accounts, code);
    setAccounts(accounts.filter(a => a.code !== code && !descendants.includes(a.code)));
    toast.success("تم حذف الحساب وجميع الحسابات الفرعية");
  };

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم الحساب"); return; }
    if (editItem) {
      setAccounts(accounts.map(a => a.code === editItem.code ? (
        editItem.isLocked
          ? { ...a, openingBalance: Number(form.balance || 0), notes: form.notes, isHidden: form.isHidden }
          : {
              ...a, name: form.name, type: form.type, nature: form.nature, openingBalance: Number(form.balance || 0),
              isSystemAccount: form.isSystemAccount, systemRole: form.isSystemAccount ? form.systemRole : undefined,
              notes: form.notes, accountCategory: form.accountCategory, costCenter: form.costCenter, isHidden: form.isHidden,
            }
      ) : a));
      toast.success(editItem.isLocked ? "تم تحديث رصيد أول المدة" : "تم تعديل الحساب");
    } else {
      const parentCode = form.parentCode || null;
      const newCode = generateNextCode(accounts, parentCode);
      const parent = accounts.find((a) => a.code === parentCode);
      const mainSection = parent?.mainSection
        ?? (newCode.startsWith("2") ? "equity" : newCode.startsWith("3") ? "liabilities" : newCode.startsWith("4") ? "revenue" : newCode.startsWith("5") ? "expenses" : "assets");
      setAccounts([...accounts, {
        code: newCode, name: form.name, nameEn: "", type: form.type, nature: form.nature,
        parentCode, balance: 0, openingBalance: Number(form.balance || 0), isSystemAccount: form.isSystemAccount,
        systemRole: form.isSystemAccount ? form.systemRole : undefined, isActive: true,
        notes: form.notes, createdAt: new Date().toISOString().split("T")[0],
        accountCategory: form.accountCategory, costCenter: form.costCenter,
        mainSection,
        statement: parent?.statement ?? (mainSection === "revenue" || mainSection === "expenses" ? "income" : "financial_position"),
        isLocked: false,
        isHidden: form.isHidden,
      }]);
      if (parentCode) setExpanded(prev => new Set(prev).add(parentCode));
      toast.success("تم إضافة الحساب");
    }
    setDialogOpen(false);
  };

  const onView = (acc: Account) => { setViewAccount(acc); setViewOpen(true); };

  const parentOptions = useMemo(() => {
    let opts = accounts;
    if (editItem) {
      const desc = getAllDescendantCodes(accounts, editItem.code);
      opts = opts.filter(a => a.code !== editItem.code && !desc.includes(a.code));
    }
    return opts;
  }, [accounts, editItem]);

  return (
    <div className="space-y-6">
      <PageHeader title="شجرة الحسابات" subtitle="دليل الحسابات منظّم حسب قائمتي المركز المالي والدخل — الحسابات الرئيسية مقفولة ويُسمح بإضافة فروع فقط" actionLabel="حساب جديد" onAction={() => openAdd()} onPrint={() => printTable({ title: "شجرة الحسابات", columns: [{ key: "code", label: "الرمز" }, { key: "name", label: "الاسم" }, { key: "type", label: "النوع" }, { key: "nature", label: "الطبيعة" }], data: filteredAccounts })} />

      {/* Stats - 5 main sections */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {stats.map(s => (
          <Card key={s.code}>
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className={`text-sm font-bold font-mono ${s.color}`}>{formatCurrency(calcGroupBalance(accounts, s.code, liveBalances))}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="بحث بالاسم أو الكود..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" />
        </div>
        <Select value={filterSection} onValueChange={setFilterSection}>
          <SelectTrigger className="w-40"><SelectValue placeholder="التبويب" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل التبويبات</SelectItem>
            {Object.entries(mainSectionLabels).map(([k, v]) => (
              <SelectItem key={k} value={k}>{v}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">الكل</SelectItem>
            {Object.entries(typeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={expandAll}><FolderTree className="h-4 w-4 ml-1" />توسيع الكل</Button>
        <Button variant="outline" size="sm" onClick={collapseAll}>طي الكل</Button>
        <Button variant={showHidden ? "default" : "outline"} size="sm" onClick={() => setShowHidden((v) => !v)}>
          {showHidden ? <Eye className="h-4 w-4 ml-1" /> : <EyeOff className="h-4 w-4 ml-1" />}
          {showHidden ? "إخفاء المخفية" : "إظهار المخفية"}
        </Button>
        <div className="text-xs text-muted-foreground">{accounts.length} حساب</div>
      </div>

      {/* Tree grouped by financial statement */}
      <div className="space-y-6">
        {STATEMENT_GROUPS.map((group) => {
          const roots = group.roots
            .map((code) => filteredAccounts.find((a) => a.code === code))
            .filter((a): a is Account => !!a);
          if (roots.length === 0) return null;
          return (
            <div key={group.statement} className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="h-5 w-1.5 rounded bg-primary" />
                <h2 className="text-lg font-bold">{statementLabels[group.statement]}</h2>
                <Badge variant="secondary" className="text-xs">
                  {group.statement === "financial_position" ? "الأصول والالتزامات وحقوق الملكية" : "الإيرادات والمصروفات والمشتريات"}
                </Badge>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {roots.map((acc) => (
                  <AccountTreeCard
                    key={acc.code}
                    account={acc}
                    accounts={filteredAccounts}
                    expanded={expanded}
                    toggleExpand={toggleExpand}
                    onEdit={openEdit}
                    onDelete={(code) => setDeleteAccountCode(code)}
                    onView={onView}
                    onAddChild={openAdd}
                    showHidden={showHidden}
                    liveBalances={liveBalances}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={v => { setDialogOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? (editLocked ? "حساب رئيسي مقفول — تعديل الرصيد فقط" : "تعديل الحساب") : "حساب جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            {editLocked && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                <Lock className="h-4 w-4 mt-0.5 shrink-0" />
                هذا حساب رئيسي ثابت لحماية التقارير المالية. يمكنك فقط إدخال رصيد أول المدة وإضافة حسابات فرعية بداخله.
              </div>
            )}
            {!editItem && (
              <div className="bg-muted/50 rounded-lg p-3 flex justify-between items-center">
                <span className="text-sm text-muted-foreground">كود الحساب (تلقائي)</span>
                <span className="font-mono font-bold text-primary">{generateNextCode(accounts, form.parentCode || null)}</span>
              </div>
            )}
            {editItem && (
              <div className="bg-muted/50 rounded-lg p-3 flex justify-between items-center">
                <span className="text-sm text-muted-foreground">كود الحساب</span>
                <span className="font-mono font-bold text-primary">{editItem.code}</span>
              </div>
            )}

            <div><Label>اسم الحساب</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="أدخل اسم الحساب" disabled={editLocked} /></div>

            {!editItem && (
              <div>
                <Label>الحساب الأب</Label>
                <Select value={form.parentCode || "_root"} onValueChange={v => {
                  const pc = v === "_root" ? "" : v;
                  const parentAcc = accounts.find(a => a.code === pc);
                  const autoType = parentAcc ? parentAcc.type : form.type;
                  const autoNature = ["asset", "fixed_asset", "cogs", "operating_expense", "admin_expense", "other"].includes(autoType) ? "debit" : "credit";
                  setForm({ ...form, parentCode: pc, type: autoType as Account["type"], nature: autoNature as Account["nature"] });
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_root">— حساب رئيسي (جذر) —</SelectItem>
                    {parentOptions.map(a => (
                      <SelectItem key={a.code} value={a.code}>
                        {"　".repeat(getLevel(a.code) - 1)}{a.code} - {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {!editItem && (
              <div className="bg-muted/50 rounded-lg p-3 flex justify-between items-center">
                <span className="text-sm text-muted-foreground">مستوى الحساب</span>
                <span className="font-bold">
                  {form.parentCode ? getLevel(generateNextCode(accounts, form.parentCode || null)) : 1}
                  {" - "}{form.parentCode ? "حساب فرعي" : "حساب رئيسي"}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>نوع الحساب</Label>
                <Select value={form.type} disabled={editLocked} onValueChange={v => {
                  const nature = ["asset", "fixed_asset", "cogs", "operating_expense", "admin_expense", "other"].includes(v) ? "debit" : "credit";
                  setForm({ ...form, type: v as Account["type"], nature: nature as Account["nature"] });
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(typeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>طبيعة الحساب</Label>
                <Select value={form.nature} disabled={editLocked} onValueChange={v => setForm({ ...form, nature: v as Account["nature"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debit">مدين (Debit)</SelectItem>
                    <SelectItem value="credit">دائن (Credit)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!editLocked && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>تصنيف الحساب</Label>
                  <Select value={form.accountCategory} onValueChange={v => setForm({ ...form, accountCategory: v as Account["accountCategory"] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(accountCategoryLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>مركز التكلفة</Label>
                  <Select value={form.costCenter} onValueChange={v => setForm({ ...form, costCenter: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {costCenterOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div><Label>رصيد أول المدة</Label><Input type="number" value={form.balance} onChange={e => setForm({ ...form, balance: e.target.value })} placeholder="0" /></div>

            <div><Label>ملاحظة</Label><Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="أي ملاحظات على الحساب..." rows={2} /></div>

            <div className="flex items-center justify-between border rounded-lg p-3">
              <div>
                <Label>إخفاء الحساب من العرض</Label>
                <p className="text-xs text-muted-foreground">يبقى الحساب موجوداً لكن لا يظهر افتراضياً</p>
              </div>
              <Switch checked={form.isHidden} onCheckedChange={v => setForm({ ...form, isHidden: v })} />
            </div>

            {!editLocked && (
              <>
                <div className="flex items-center justify-between border rounded-lg p-3">
                  <div>
                    <Label>حساب نظام (مرتبط بالسيستم)</Label>
                    <p className="text-xs text-muted-foreground">يُستخدم تلقائياً في الفواتير والسندات</p>
                  </div>
                  <Switch checked={form.isSystemAccount} onCheckedChange={v => setForm({ ...form, isSystemAccount: v })} />
                </div>
                {form.isSystemAccount && (
                  <div>
                    <Label>دور الحساب في السيستم</Label>
                    <Select value={form.systemRole} onValueChange={v => setForm({ ...form, systemRole: v })}>
                      <SelectTrigger><SelectValue placeholder="اختر الدور" /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(systemRoleLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter><Button onClick={handleSave}>{editItem ? "حفظ التعديلات" : "إضافة"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Dialog */}
      <Dialog open={viewOpen} onOpenChange={setViewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>تفاصيل الحساب</DialogTitle></DialogHeader>
          {viewAccount && (
            <div className="space-y-3 py-2">
              {[
                { label: "القائمة المالية", value: statementLabels[viewAccount.statement] },
                { label: "التبويب الرئيسي", value: mainSectionLabels[viewAccount.mainSection] },
                { label: "كود الحساب", value: viewAccount.code },
                { label: "اسم الحساب", value: viewAccount.name },
                { label: "النوع", value: typeLabels[viewAccount.type] },
                { label: "طبيعة الحساب", value: natureLabels[viewAccount.nature] },
                { label: "مستوى الحساب", value: `${getLevel(viewAccount.code)} - ${viewAccount.parentCode ? "حساب فرعي" : "حساب رئيسي"}` },
                { label: "القسم الأساسي", value: viewAccount.parentCode ? `${viewAccount.parentCode} - ${accounts.find(a => a.code === viewAccount.parentCode)?.name}` : "—" },
                { label: "تصنيف الحساب", value: accountCategoryLabels[viewAccount.accountCategory] || "عام" },
                { label: "مركز التكلفة", value: viewAccount.costCenter || "عام" },
                { label: "رصيد أول المدة", value: formatCurrency(viewAccount.openingBalance || 0) },
                {
                  label: "الرصيد الحالي",
                  value: formatCurrency(
                    getChildren(accounts, viewAccount.code).length > 0
                      ? calcGroupBalance(accounts, viewAccount.code, liveBalances)
                      : liveBalances[viewAccount.code] ?? (viewAccount.openingBalance || 0)
                  ),
                },
                { label: "حالة الحساب", value: viewAccount.isLocked ? "مقفول (رئيسي)" : "قابل للتعديل" },
                { label: "تاريخ الإنشاء", value: viewAccount.createdAt },
                ...(viewAccount.notes ? [{ label: "ملاحظة", value: viewAccount.notes }] : []),
                ...(viewAccount.isSystemAccount ? [{ label: "دور السيستم", value: viewAccount.systemRole ? systemRoleLabels[viewAccount.systemRole] : "—" }] : []),
              ].map(r => (
                <div key={r.label} className="flex justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground text-sm">{r.label}</span>
                  <span className="font-medium text-sm">{r.value}</span>
                </div>
              ))}
              <div className="flex justify-between">
                <span className="text-muted-foreground text-sm">حسابات فرعية</span>
                <span className="font-medium text-sm">{getChildren(accounts, viewAccount.code).length}</span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteAccountCode}
        onOpenChange={(o) => {
          if (!o) setDeleteAccountCode(null);
        }}
        title="تأكيد حذف الحساب"
        description={
          deleteAccountCode
            ? `سيتم حذف الحساب «${accounts.find((a) => a.code === deleteAccountCode)?.name || ""}» (${deleteAccountCode}) وجميع الحسابات الفرعية التابعة له.`
            : ""
        }
        onConfirm={() => {
          if (deleteAccountCode) performDeleteAccount(deleteAccountCode);
          setDeleteAccountCode(null);
        }}
      />
    </div>
  );
}
