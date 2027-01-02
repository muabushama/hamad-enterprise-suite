import { useState, useMemo, useEffect } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Trash2, Plus, Search, BookOpen, ArrowLeftRight , Printer, RefreshCw} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  getJournalEntries, addJournalEntry, deleteJournalEntry, updateJournalEntryStatus,
  referenceTypeLabels, syncMissingJournalsFromDocuments, JOURNAL_UPDATED_EVENT,
  type JournalEntry, type JournalLine,
} from "@/lib/journalEntries";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { ErpHydrationGate, StatCardsSkeleton, TableSkeleton } from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { useBusyAction } from "@/hooks/useBusyAction";
import {
  isDateLocked,
  takeClosingSnapshot,
  loadClosings,
} from "@/lib/accountingGovernance";
import { useAuth } from "@/hooks/useAuth";
import { addAccountingAudit } from "@/lib/accountingAudit";
import { loadAccounts } from "@/lib/accounts";
import { loadCustomers } from "@/lib/customersStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { useAccounts, useJournals } from "@/lib/db/queries";

function formatCurrency(n: number): string {
  return `${n.toLocaleString("ar-EG")} ج.م`;
}

export default function JournalEntriesPage() {
  const { isAdmin, isHrStaff, displayEmail } = useAuth();
  const journalsQuery = useJournals();
  const accountsQuery = useAccounts();
  const [entries, setEntries] = useState<JournalEntry[]>(getJournalEntries());
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [viewEntry, setViewEntry] = useState<JournalEntry | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newEntry, setNewEntry] = useState({
    description: "",
    lines: [
      { accountCode: "", accountName: "", debit: 0, credit: 0 },
      { accountCode: "", accountName: "", debit: 0, credit: 0 },
    ] as JournalLine[],
  });
  const [closeDate, setCloseDate] = useState(new Date().toISOString().split("T")[0]);
  const [closeType, setCloseType] = useState<"daily" | "monthly" | "yearly">("daily");
  const [closings, setClosings] = useState(() => loadClosings());
  const [deleteJournalId, setDeleteJournalId] = useState<string | null>(null);
  const [lineIdxToRemove, setLineIdxToRemove] = useState<number | null>(null);
  const [party, setParty] = useState<{ type: "" | "customer" | "supplier"; id: string }>({ type: "", id: "" });
  const { status, retry } = useErpLoadState({
    keys: ["erp_journal_entries_v3", "erp_accounts_v3"],
    hasRows: entries.length > 0,
  });
  const addBusy = useBusyAction();
  const customers = useMemo(() => loadCustomers(), []);
  const suppliers = useMemo(() => loadSuppliers(), []);
  const chartAccounts = useMemo(
    () => {
      const list = (accountsQuery.data?.rows as Array<{ isActive?: boolean; isHidden?: boolean; code: string }> | undefined) ?? loadAccounts();
      return list
        .filter((a) => a.isActive && !a.isHidden)
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    },
    [accountsQuery.data],
  );

  useEffect(() => {
    if (journalsQuery.data?.rows) {
      setEntries(journalsQuery.data.rows as JournalEntry[]);
    }
  }, [journalsQuery.data]);

  const refresh = () => {
    setEntries(getJournalEntries());
    setClosings(loadClosings());
  };

  const syncFromDocs = () => {
    const { created, errors } = syncMissingJournalsFromDocuments();
    refresh();
    if (created > 0) {
      toast.success(`تم تسميع ${created} عملية في القيود المحاسبية`);
    } else if (!errors.length) {
      toast.info("كل الفواتير مُسمّعة بالفعل في القيود");
    }
    if (errors.length) {
      toast.error(`تعذر تسميع ${errors.length} عملية — ${errors[0]}`);
    }
  };

  useEffect(() => {
    // تسميع رجعي للفواتير اللي اتعملت قبل إصلاح التحميل
    const { created } = syncMissingJournalsFromDocuments();
    refresh();
    if (created > 0) {
      toast.success(`تم تسميع ${created} عملية كانت ناقصة في الحسابات`);
    }
    const onUpdate = () => refresh();
    window.addEventListener(JOURNAL_UPDATED_EVENT, onUpdate);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, onUpdate);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, onUpdate);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, onUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = entries.filter(e => {
    const matchSearch = !search || e.description.includes(search) || e.reference.includes(search) || e.id.includes(search);
    const matchType = filterType === "all" || e.referenceType === filterType;
    return matchSearch && matchType;
  });

  const totalDebits = entries.reduce((s, e) => s + e.lines.reduce((ls, l) => ls + l.debit, 0), 0);
  const totalCredits = entries.reduce((s, e) => s + e.lines.reduce((ls, l) => ls + l.credit, 0), 0);

  const addLine = () => {
    setNewEntry({ ...newEntry, lines: [...newEntry.lines, { accountCode: "", accountName: "", debit: 0, credit: 0 }] });
  };

  const updateLine = (idx: number, field: keyof JournalLine, value: string | number) => {
    const lines = [...newEntry.lines];
    (lines[idx] as Record<string, unknown>)[field] = value;
    if (field === "accountCode" && typeof value === "string") {
      const acc = chartAccounts.find((a) => a.code === value);
      if (acc) lines[idx].accountName = acc.name;
    }
    setNewEntry({ ...newEntry, lines });
  };

  const removeLine = (idx: number) => {
    if (newEntry.lines.length <= 2) return;
    setNewEntry({ ...newEntry, lines: newEntry.lines.filter((_, i) => i !== idx) });
  };

  const handleAddEntry = () => {
    void addBusy.run(async () => {
    if (!newEntry.description) { toast.error("يرجى إدخال وصف القيد"); return; }
    const postingDate = new Date().toISOString().split("T")[0];
    if (isDateLocked(postingDate)) {
      toast.error("الفترة المحاسبية مغلقة، لا يمكن إضافة قيد");
      return;
    }
    const totalD = newEntry.lines.reduce((s, l) => s + l.debit, 0);
    const totalC = newEntry.lines.reduce((s, l) => s + l.credit, 0);
    if (totalD === 0 || totalD !== totalC) { toast.error("القيد غير متوازن - المدين يجب أن يساوي الدائن"); return; }
    const partyName =
      party.type === "customer"
        ? customers.find((c) => c.id === party.id)?.name
        : party.type === "supplier"
          ? suppliers.find((s) => s.id === party.id)?.name
          : undefined;
    try {
      await addJournalEntry({
        date: postingDate,
        description: newEntry.description,
        reference: "MANUAL",
        referenceType: "manual",
        status: "draft",
        createdBy: displayEmail || "user",
        lines: newEntry.lines,
        partyType: party.type || undefined,
        partyId: party.type ? party.id : undefined,
        partyName,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "تعذر إضافة القيد");
      return;
    }
    refresh();
    setAddOpen(false);
    setParty({ type: "", id: "" });
    setNewEntry({ description: "", lines: [{ accountCode: "", accountName: "", debit: 0, credit: 0 }, { accountCode: "", accountName: "", debit: 0, credit: 0 }] });
    toast.success("تم إضافة القيد المحاسبي");
    });
  };

  const handleDelete = (id: string) => {
    void (async () => {
      try {
        await deleteJournalEntry(id);
        refresh();
        toast.success("تم حذف القيد");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذر حذف القيد");
      }
    })();
  };

  const closePeriod = () => {
    const balances: Record<string, { debit: number; credit: number }> = {};
    entries.forEach((e) => {
      if (new Date(e.date) <= new Date(closeDate) && e.status === "posted") {
        e.lines.forEach((l) => {
          const cur = balances[l.accountCode] || { debit: 0, credit: 0 };
          cur.debit += l.debit;
          cur.credit += l.credit;
          balances[l.accountCode] = cur;
        });
      }
    });
    const snap = takeClosingSnapshot(closeType, closeDate, balances);
    addAccountingAudit({
      entity: "journal_entry",
      entityId: snap.id,
      action: "close_period",
      by: displayEmail || "admin",
      after: snap,
    });
    refresh();
    toast.success("تم إقفال الفترة ومنع التعديل عليها");
  };

  return (
    <ErpHydrationGate
      status={status}
      onRetry={retry}
      skeleton={
        <div className="space-y-4">
          <StatCardsSkeleton count={4} />
          <TableSkeleton columns={8} rows={8} />
        </div>
      }
    >
    <div className="space-y-6">
      <PageHeader
        title="القيود المحاسبية"
        subtitle="دفتر اليومية — كل فاتورة بيع/شراء تُسمّع هنا تلقائياً"
        actionLabel="قيد يدوي جديد"
        onAction={() => setAddOpen(true)}
        onPrint={() =>
          printTable({
            title: "القيود المحاسبية",
            columns: [
              { key: "id", label: "رقم القيد" },
              { key: "date", label: "التاريخ" },
              { key: "description", label: "الوصف" },
              { key: "reference", label: "المرجع" },
              { key: "type", label: "النوع" },
              { key: "debit", label: "المدين" },
              { key: "credit", label: "الدائن" },
            ],
            data: filtered.map((e) => ({
              id: e.id,
              date: e.date,
              description: e.description,
              reference: e.reference,
              type: referenceTypeLabels[e.referenceType],
              debit: formatCurrency(e.lines.reduce((s, l) => s + l.debit, 0)),
              credit: formatCurrency(e.lines.reduce((s, l) => s + l.credit, 0)),
            })),
          })
        }
      />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" className="gap-2" onClick={syncFromDocs}>
          <RefreshCw className="h-4 w-4" />
          تسميع العمليات الناقصة
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي القيود</p><p className="text-2xl font-bold">{entries.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي المدين</p><p className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400">{formatCurrency(totalDebits)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي الدائن</p><p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(totalCredits)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">الحالة</p><p className="text-lg font-bold">{totalDebits === totalCredits ? <Badge className="bg-green-500/10 text-green-600">متوازن ✓</Badge> : <Badge variant="destructive">غير متوازن</Badge>}</p></CardContent></Card>
      </div>

      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <Label>نوع الإقفال</Label>
            <Select value={closeType} onValueChange={(v) => setCloseType(v as "daily" | "monthly" | "yearly")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">يومي</SelectItem>
                <SelectItem value="monthly">شهري</SelectItem>
                <SelectItem value="yearly">سنوي</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>تاريخ الإقفال</Label>
            <Input type="date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} />
          </div>
          <div className="text-xs text-muted-foreground">
            آخر إقفال: {closings[0]?.closeType || "—"} {closings[0]?.closeDate || ""}
          </div>
          <Button onClick={closePeriod} disabled={!isAdmin && !isHrStaff}>
            إقفال الفترة
          </Button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="بحث..." value={search} onChange={e => setSearch(e.target.value)} className="pr-9" />
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">الكل</SelectItem>
            {Object.entries(referenceTypeLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50 border-b">
              <th className="p-3 text-right font-semibold text-muted-foreground">رقم القيد</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">التاريخ</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">الوصف</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">المرجع</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">النوع</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">المدين</th>
              <th className="p-3 text-right font-semibold text-muted-foreground">الدائن</th>
              <th className="p-3 text-right font-semibold text-muted-foreground w-24">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">لا توجد قيود</td></tr>
            ) : filtered.map(entry => {
              const totalD = entry.lines.reduce((s, l) => s + l.debit, 0);
              const totalC = entry.lines.reduce((s, l) => s + l.credit, 0);
              return (
                <tr key={entry.id} className="border-b hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => setViewEntry(entry)}>
                  <td className="p-3 font-mono text-xs">{entry.id}</td>
                  <td className="p-3 text-xs">{entry.date}</td>
                  <td className="p-3">{entry.description}</td>
                  <td className="p-3"><Badge variant="outline" className="text-xs">{entry.reference}</Badge></td>
                  <td className="p-3"><Badge className="text-[10px]" variant="secondary">{referenceTypeLabels[entry.referenceType]}</Badge></td>
                  <td className="p-3 font-mono text-blue-600 dark:text-blue-400">{formatCurrency(totalD)}</td>
                  <td className="p-3 font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(totalC)}</td>
                  <td className="p-3">
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={e => { e.stopPropagation(); setViewEntry(entry); }}><Eye className="h-3.5 w-3.5" /></Button>
                      {entry.referenceType === "manual" && entry.status === "draft" && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={e => { e.stopPropagation(); setDeleteJournalId(entry.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                      )}
                      {entry.status === "draft" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            void updateJournalEntryStatus(entry.id, "in_review", displayEmail || "user").then(() => refresh());
                          }}
                        >
                          مراجعة
                        </Button>
                      )}
                      {entry.status === "in_review" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            void updateJournalEntryStatus(entry.id, "approved", displayEmail || "reviewer").then(() => refresh());
                          }}
                        >
                          اعتماد
                        </Button>
                      )}
                      {entry.status === "approved" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            void updateJournalEntryStatus(entry.id, "posted", displayEmail || "approver").then(() => refresh());
                          }}
                        >
                          ترحيل
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* View Entry Dialog */}
      <Dialog open={!!viewEntry} onOpenChange={() => setViewEntry(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5" />قيد محاسبي {viewEntry?.id}</DialogTitle></DialogHeader>
          {viewEntry && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">التاريخ:</span> <span className="font-medium">{viewEntry.date}</span></div>
                <div><span className="text-muted-foreground">المرجع:</span> <Badge variant="outline">{viewEntry.reference}</Badge></div>
                <div className="col-span-2"><span className="text-muted-foreground">الوصف:</span> <span className="font-medium">{viewEntry.description}</span></div>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead><tr className="bg-muted/50"><th className="p-2 text-right text-xs">الكود</th><th className="p-2 text-right text-xs">الحساب</th><th className="p-2 text-right text-xs">مدين</th><th className="p-2 text-right text-xs">دائن</th></tr></thead>
                  <tbody>
                    {viewEntry.lines.map((l, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-2 font-mono text-xs">{l.accountCode}</td>
                        <td className="p-2">{l.accountName}</td>
                        <td className="p-2 font-mono text-blue-600 dark:text-blue-400">{l.debit > 0 ? formatCurrency(l.debit) : "—"}</td>
                        <td className="p-2 font-mono text-emerald-600 dark:text-emerald-400">{l.credit > 0 ? formatCurrency(l.credit) : "—"}</td>
                      </tr>
                    ))}
                    <tr className="border-t bg-muted/30 font-bold">
                      <td className="p-2" colSpan={2}>الإجمالي</td>
                      <td className="p-2 font-mono text-blue-600 dark:text-blue-400">{formatCurrency(viewEntry.lines.reduce((s, l) => s + l.debit, 0))}</td>
                      <td className="p-2 font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(viewEntry.lines.reduce((s, l) => s + l.credit, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">
                  {viewEntry.lines.reduce((s, l) => s + l.debit, 0) === viewEntry.lines.reduce((s, l) => s + l.credit, 0)
                    ? "✓ القيد متوازن" : "✗ القيد غير متوازن"}
                </span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Manual Entry Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>قيد يدوي جديد</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div><Label>وصف القيد</Label><Input value={newEntry.description} onChange={e => setNewEntry({ ...newEntry, description: e.target.value })} placeholder="مثال: تحصيل من عميل" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>ربط بطرف (اختياري — لدفتر الأستاذ)</Label>
                <Select value={party.type || "none"} onValueChange={(v) => setParty({ type: v === "none" ? "" : (v as "customer" | "supplier"), id: "" })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون طرف</SelectItem>
                    <SelectItem value="customer">عميل</SelectItem>
                    <SelectItem value="supplier">مورد</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {party.type && (
                <div>
                  <Label>{party.type === "customer" ? "العميل" : "المورد"}</Label>
                  <Select value={party.id} onValueChange={(v) => setParty({ ...party, id: v })}>
                    <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                    <SelectContent className="max-h-72">
                      {(party.type === "customer" ? customers : suppliers).map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div className="rounded-lg border overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-muted/50"><th className="p-2 text-right text-xs">الحساب (اختيار من الشجرة)</th><th className="p-2 text-right text-xs">مدين</th><th className="p-2 text-right text-xs">دائن</th><th className="p-2 w-10"></th></tr></thead>
                <tbody>
                  {newEntry.lines.map((line, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-1">
                        <Select value={line.accountCode || undefined} onValueChange={(v) => updateLine(i, "accountCode", v)}>
                          <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="اختر الحساب" /></SelectTrigger>
                          <SelectContent className="max-h-72">
                            {chartAccounts.map((a) => (
                              <SelectItem key={a.code} value={a.code} className="text-xs">
                                <span className="font-mono">{a.code}</span> — {a.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-1"><Input className="h-8 text-xs" type="number" value={line.debit || ""} onChange={e => updateLine(i, "debit", Number(e.target.value))} /></td>
                      <td className="p-1"><Input className="h-8 text-xs" type="number" value={line.credit || ""} onChange={e => updateLine(i, "credit", Number(e.target.value))} /></td>
                      <td className="p-1"><Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => setLineIdxToRemove(i)} disabled={newEntry.lines.length <= 2}><Trash2 className="h-3 w-3" /></Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={addLine}><Plus className="h-3 w-3 ml-1" />سطر جديد</Button>
              <div className="flex gap-4 text-sm">
                <span>المدين: <strong className="text-blue-600">{formatCurrency(newEntry.lines.reduce((s, l) => s + l.debit, 0))}</strong></span>
                <span>الدائن: <strong className="text-emerald-600">{formatCurrency(newEntry.lines.reduce((s, l) => s + l.credit, 0))}</strong></span>
              </div>
            </div>
          </div>
          <DialogFooter><Button onClick={handleAddEntry} loading={addBusy.busy} disabled={addBusy.busy}>ترحيل القيد</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteJournalId}
        onOpenChange={(o) => {
          if (!o) setDeleteJournalId(null);
        }}
        title="تأكيد حذف القيد"
        description={
          deleteJournalId
            ? `هل تريد حذف القيد «${entries.find((e) => e.id === deleteJournalId)?.description || deleteJournalId}»؟`
            : ""
        }
        onConfirm={() => {
          if (deleteJournalId) handleDelete(deleteJournalId);
          setDeleteJournalId(null);
        }}
      />

      <DeleteConfirmDialog
        open={lineIdxToRemove !== null}
        onOpenChange={(o) => {
          if (!o) setLineIdxToRemove(null);
        }}
        title="تأكيد حذف السطر"
        description="هل تريد حذف هذا السطر من القيد اليدوي؟"
        onConfirm={() => {
          if (lineIdxToRemove === null) return;
          removeLine(lineIdxToRemove);
          setLineIdxToRemove(null);
        }}
      />
    </div>
    </ErpHydrationGate>
  );
}
