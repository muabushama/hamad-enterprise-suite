import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Eye, Trash2, Plus, Search, BookOpen, ArrowLeftRight , Printer} from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import {
  getJournalEntries, addJournalEntry, deleteJournalEntry,
  referenceTypeLabels, type JournalEntry, type JournalLine,
} from "@/lib/journalEntries";

function formatCurrency(n: number): string {
  return `${n.toLocaleString("ar-EG")} ج.م`;
}

export default function JournalEntriesPage() {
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

  const refresh = () => setEntries(getJournalEntries());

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

  const updateLine = (idx: number, field: keyof JournalLine, value: any) => {
    const lines = [...newEntry.lines];
    (lines[idx] as any)[field] = value;
    setNewEntry({ ...newEntry, lines });
  };

  const removeLine = (idx: number) => {
    if (newEntry.lines.length <= 2) return;
    setNewEntry({ ...newEntry, lines: newEntry.lines.filter((_, i) => i !== idx) });
  };

  const handleAddEntry = () => {
    if (!newEntry.description) { toast.error("يرجى إدخال وصف القيد"); return; }
    const totalD = newEntry.lines.reduce((s, l) => s + l.debit, 0);
    const totalC = newEntry.lines.reduce((s, l) => s + l.credit, 0);
    if (totalD === 0 || totalD !== totalC) { toast.error("القيد غير متوازن - المدين يجب أن يساوي الدائن"); return; }
    addJournalEntry({
      date: new Date().toISOString().split("T")[0],
      description: newEntry.description,
      reference: "MANUAL",
      referenceType: "manual",
      status: "posted",
      lines: newEntry.lines,
    });
    refresh();
    setAddOpen(false);
    setNewEntry({ description: "", lines: [{ accountCode: "", accountName: "", debit: 0, credit: 0 }, { accountCode: "", accountName: "", debit: 0, credit: 0 }] });
    toast.success("تم إضافة القيد المحاسبي");
  };

  const handleDelete = (id: string) => {
    deleteJournalEntry(id);
    refresh();
    toast.success("تم حذف القيد");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="القيود المحاسبية" subtitle="دفتر اليومية والقيود التلقائية" actionLabel="قيد يدوي جديد" onAction={() => setAddOpen(true)} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي القيود</p><p className="text-2xl font-bold">{entries.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي المدين</p><p className="text-lg font-bold font-mono text-blue-600 dark:text-blue-400">{formatCurrency(totalDebits)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">إجمالي الدائن</p><p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400">{formatCurrency(totalCredits)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">الحالة</p><p className="text-lg font-bold">{totalDebits === totalCredits ? <Badge className="bg-green-500/10 text-green-600">متوازن ✓</Badge> : <Badge variant="destructive">غير متوازن</Badge>}</p></CardContent></Card>
      </div>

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
                      {entry.referenceType === "manual" && (
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={e => { e.stopPropagation(); handleDelete(entry.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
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
            <div className="rounded-lg border overflow-hidden">
              <table className="w-full text-sm">
                <thead><tr className="bg-muted/50"><th className="p-2 text-right text-xs">كود الحساب</th><th className="p-2 text-right text-xs">اسم الحساب</th><th className="p-2 text-right text-xs">مدين</th><th className="p-2 text-right text-xs">دائن</th><th className="p-2 w-10"></th></tr></thead>
                <tbody>
                  {newEntry.lines.map((line, i) => (
                    <tr key={i} className="border-t">
                      <td className="p-1"><Input className="h-8 text-xs" value={line.accountCode} onChange={e => updateLine(i, "accountCode", e.target.value)} placeholder="1.1.1" /></td>
                      <td className="p-1"><Input className="h-8 text-xs" value={line.accountName} onChange={e => updateLine(i, "accountName", e.target.value)} placeholder="الخزنة" /></td>
                      <td className="p-1"><Input className="h-8 text-xs" type="number" value={line.debit || ""} onChange={e => updateLine(i, "debit", Number(e.target.value))} /></td>
                      <td className="p-1"><Input className="h-8 text-xs" type="number" value={line.credit || ""} onChange={e => updateLine(i, "credit", Number(e.target.value))} /></td>
                      <td className="p-1"><Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeLine(i)} disabled={newEntry.lines.length <= 2}><Trash2 className="h-3 w-3" /></Button></td>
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
          <DialogFooter><Button onClick={handleAddEntry}>ترحيل القيد</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
