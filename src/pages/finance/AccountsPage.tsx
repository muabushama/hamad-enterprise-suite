import { useState, useMemo } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Edit, Trash2, ChevronDown, ChevronLeft, Plus, Search, Link2, FolderTree, Eye , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { Switch } from "@/components/ui/switch";
import {
  type Account, initialAccounts, typeLabels, typeColors, natureLabels,
  accountCategoryLabels, costCenterOptions, systemRoleLabels,
  getChildren, getLevel, getAllDescendantCodes, calcGroupBalance,
  formatCurrency, generateNextCode,
} from "@/lib/accounts";

// Tree row component
function AccountTreeRow({
  account, accounts, expanded, toggleExpand, onEdit, onDelete, onView,
}: {
  account: Account; accounts: Account[]; expanded: Set<string>;
  toggleExpand: (code: string) => void; onEdit: (a: Account) => void;
  onDelete: (code: string) => void; onView: (a: Account) => void;
}) {
  const level = getLevel(account.code);
  const children = getChildren(accounts, account.code);
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(account.code);
  const groupBalance = hasChildren ? calcGroupBalance(accounts, account.code) : account.balance;

  return (
    <>
      <tr className="border-b border-border hover:bg-muted/30 transition-colors group">
        <td className="p-3" style={{ paddingRight: `${level * 24 + 12}px` }}>
          <div className="flex items-center gap-2">
            {hasChildren ? (
              <button onClick={() => toggleExpand(account.code)} className="p-0.5 rounded hover:bg-muted">
                {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronLeft className="h-4 w-4 text-muted-foreground" />}
              </button>
            ) : (
              <span className="w-5" />
            )}
            <span className="font-mono text-xs text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">{account.code}</span>
            <span className={`font-medium ${hasChildren ? "text-foreground" : "text-foreground/80"}`}>{account.name}</span>
            {account.isSystemAccount && (
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 gap-1 border-primary/30 text-primary">
                <Link2 className="h-3 w-3" />
                {account.systemRole && systemRoleLabels[account.systemRole]}
              </Badge>
            )}
            {account.accountCategory !== "general" && (
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-5">
                {accountCategoryLabels[account.accountCategory]}
              </Badge>
            )}
          </div>
        </td>
        <td className="p-3">
          <span className={`text-xs px-2 py-1 rounded-full ${typeColors[account.type]}`}>
            {typeLabels[account.type]}
          </span>
        </td>
        <td className="p-3">
          <span className={`text-xs px-2 py-0.5 rounded ${account.nature === "debit" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"}`}>
            {natureLabels[account.nature]}
          </span>
        </td>
        <td className="p-3 text-xs text-muted-foreground">{level}</td>
        <td className="p-3 text-xs text-muted-foreground">{account.costCenter !== "عام" ? account.costCenter : "—"}</td>
        <td className="p-3 font-mono text-sm">
          {groupBalance !== 0 ? formatCurrency(groupBalance) : "—"}
        </td>
        <td className="p-3">
          <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onView(account)}>
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => onEdit(account)}>
              <Edit className="h-3.5 w-3.5" />
            </Button>
            {!account.isSystemAccount && (
              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => onDelete(account.code)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </td>
      </tr>
      {isExpanded && children.map(child => (
        <AccountTreeRow
          key={child.code} account={child} accounts={accounts}
          expanded={expanded} toggleExpand={toggleExpand}
          onEdit={onEdit} onDelete={onDelete} onView={onView}
        />
      ))}
    </>
  );
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(["1", "1.1", "1.2", "1.3", "2", "3", "4", "5", "6", "7", "8", "9", "10"]));
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewAccount, setViewAccount] = useState<Account | null>(null);
  const [editItem, setEditItem] = useState<Account | null>(null);
  const [form, setForm] = useState({
    name: "", type: "asset" as Account["type"],
    nature: "debit" as Account["nature"], parentCode: "" as string,
    balance: "", isSystemAccount: false, systemRole: "",
    notes: "", accountCategory: "general" as Account["accountCategory"],
    costCenter: "عام",
  });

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

  const rootAccounts = useMemo(() => {
    let filtered = accounts;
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
    return getChildren(filtered, null);
  }, [accounts, search, filterType]);

  const filteredAccounts = useMemo(() => {
    let filtered = accounts;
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
    return filtered;
  }, [accounts, search, filterType]);

  // Stats - 10 sections
  const stats = [
    { label: "الأصول المتداولة", code: "1", color: "text-blue-600 dark:text-blue-400" },
    { label: "الأصول الثابتة", code: "2", color: "text-cyan-600 dark:text-cyan-400" },
    { label: "الخصوم المتداولة", code: "3", color: "text-red-600 dark:text-red-400" },
    { label: "خصوم طويلة الأجل", code: "4", color: "text-rose-600 dark:text-rose-400" },
    { label: "حقوق الملكية", code: "5", color: "text-purple-600 dark:text-purple-400" },
    { label: "الإيرادات", code: "6", color: "text-green-600 dark:text-green-400" },
    { label: "تكلفة المبيعات", code: "7", color: "text-amber-600 dark:text-amber-400" },
    { label: "م. تشغيلية", code: "8", color: "text-orange-600 dark:text-orange-400" },
    { label: "م. إدارية", code: "9", color: "text-yellow-600 dark:text-yellow-400" },
    { label: "حسابات أخرى", code: "10", color: "text-gray-600 dark:text-gray-400" },
  ];

  const openAdd = (parentCode?: string) => {
    const pc = parentCode || "";
    const parentAcc = accounts.find(a => a.code === pc);
    const autoType = parentAcc ? parentAcc.type : "asset";
    const autoNature = ["asset", "fixed_asset", "cogs", "operating_expense", "admin_expense", "other"].includes(autoType) ? "debit" : "credit";
    setEditItem(null);
    setForm({ name: "", type: autoType as Account["type"], nature: autoNature as Account["nature"], parentCode: pc, balance: "", isSystemAccount: false, systemRole: "", notes: "", accountCategory: "general", costCenter: "عام" });
    setDialogOpen(true);
  };

  const openEdit = (acc: Account) => {
    setEditItem(acc);
    setForm({ name: acc.name, type: acc.type, nature: acc.nature, parentCode: acc.parentCode || "", balance: String(acc.balance), isSystemAccount: acc.isSystemAccount, systemRole: acc.systemRole || "", notes: acc.notes || "", accountCategory: acc.accountCategory || "general", costCenter: acc.costCenter || "عام" });
    setDialogOpen(true);
  };

  const handleDelete = (code: string) => {
    const descendants = getAllDescendantCodes(accounts, code);
    setAccounts(accounts.filter(a => a.code !== code && !descendants.includes(a.code)));
    toast.success("تم حذف الحساب وجميع الحسابات الفرعية");
  };

  const handleSave = () => {
    if (!form.name) { toast.error("يرجى إدخال اسم الحساب"); return; }
    if (editItem) {
      setAccounts(accounts.map(a => a.code === editItem.code ? {
        ...a, name: form.name, type: form.type, nature: form.nature, balance: Number(form.balance || 0),
        isSystemAccount: form.isSystemAccount, systemRole: form.isSystemAccount ? form.systemRole : undefined,
        notes: form.notes, accountCategory: form.accountCategory, costCenter: form.costCenter,
      } : a));
      toast.success("تم تعديل الحساب");
    } else {
      const parentCode = form.parentCode || null;
      const newCode = generateNextCode(accounts, parentCode);
      setAccounts([...accounts, {
        code: newCode, name: form.name, nameEn: "", type: form.type, nature: form.nature,
        parentCode, balance: Number(form.balance || 0), isSystemAccount: form.isSystemAccount,
        systemRole: form.isSystemAccount ? form.systemRole : undefined, isActive: true,
        notes: form.notes, createdAt: new Date().toISOString().split("T")[0],
        accountCategory: form.accountCategory, costCenter: form.costCenter,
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
      <PageHeader title="شجرة الحسابات" subtitle="دليل الحسابات المحاسبي - 10 أقسام رئيسية" actionLabel="حساب جديد" onAction={() => openAdd()} />

      {/* Stats - 10 sections in 2 rows */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {stats.map(s => (
          <Card key={s.code}>
            <CardContent className="p-3">
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className={`text-sm font-bold font-mono ${s.color}`}>{formatCurrency(calcGroupBalance(accounts, s.code))}</p>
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
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">الكل</SelectItem>
            {Object.entries(typeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={expandAll}><FolderTree className="h-4 w-4 ml-1" />توسيع الكل</Button>
        <Button variant="outline" size="sm" onClick={collapseAll}>طي الكل</Button>
        <div className="text-xs text-muted-foreground">{accounts.length} حساب</div>
      </div>

      {/* Tree Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b border-border">
                <th className="p-3 text-right font-semibold text-muted-foreground">الحساب</th>
                <th className="p-3 text-right font-semibold text-muted-foreground">النوع</th>
                <th className="p-3 text-right font-semibold text-muted-foreground">الطبيعة</th>
                <th className="p-3 text-right font-semibold text-muted-foreground">المستوى</th>
                <th className="p-3 text-right font-semibold text-muted-foreground">مركز التكلفة</th>
                <th className="p-3 text-right font-semibold text-muted-foreground">الرصيد</th>
                <th className="p-3 text-right font-semibold text-muted-foreground w-28">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {rootAccounts.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">لا توجد حسابات</td></tr>
              ) : (
                rootAccounts.map(acc => (
                  <AccountTreeRow key={acc.code} account={acc} accounts={filteredAccounts}
                    expanded={expanded} toggleExpand={toggleExpand} onEdit={openEdit} onDelete={handleDelete} onView={onView} />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={v => { setDialogOpen(v); if (!v) setEditItem(null); }}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? "تعديل الحساب" : "حساب جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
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

            <div><Label>اسم الحساب</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="أدخل اسم الحساب" /></div>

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

            <div className="bg-muted/50 rounded-lg p-3 flex justify-between items-center">
              <span className="text-sm text-muted-foreground">مستوى الحساب</span>
              <span className="font-bold">
                {form.parentCode ? getLevel(generateNextCode(accounts, form.parentCode || null)) : 1}
                {" - "}{form.parentCode ? "حساب فرعي" : "حساب رئيسي"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>نوع الحساب</Label>
                <Select value={form.type} onValueChange={v => {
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
                <Select value={form.nature} onValueChange={v => setForm({ ...form, nature: v as Account["nature"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debit">مدين (Debit)</SelectItem>
                    <SelectItem value="credit">دائن (Credit)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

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

            <div><Label>الرصيد الافتتاحي</Label><Input type="number" value={form.balance} onChange={e => setForm({ ...form, balance: e.target.value })} placeholder="0" /></div>

            <div><Label>ملاحظة</Label><Textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="أي ملاحظات على الحساب..." rows={2} /></div>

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
                { label: "كود الحساب", value: viewAccount.code },
                { label: "اسم الحساب", value: viewAccount.name },
                { label: "النوع", value: typeLabels[viewAccount.type] },
                { label: "طبيعة الحساب", value: natureLabels[viewAccount.nature] },
                { label: "مستوى الحساب", value: `${getLevel(viewAccount.code)} - ${viewAccount.parentCode ? "حساب فرعي" : "حساب رئيسي"}` },
                { label: "الحساب الأب", value: viewAccount.parentCode ? `${viewAccount.parentCode} - ${accounts.find(a => a.code === viewAccount.parentCode)?.name}` : "حساب جذر (رئيسي)" },
                { label: "تصنيف الحساب", value: accountCategoryLabels[viewAccount.accountCategory] || "عام" },
                { label: "مركز التكلفة", value: viewAccount.costCenter || "عام" },
                { label: "الرصيد", value: formatCurrency(getChildren(accounts, viewAccount.code).length > 0 ? calcGroupBalance(accounts, viewAccount.code) : viewAccount.balance) },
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
    </div>
  );
}
