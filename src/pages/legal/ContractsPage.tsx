import { useEffect, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { DataTable } from "@/components/DataTable";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Edit, FileSignature } from "lucide-react";
import { toast } from "sonner";
import { printTable } from "@/lib/printUtils";
import {
  loadContracts,
  saveContracts,
  nextContractId,
  CONTRACT_TYPE_LABELS,
  CONTRACT_STATUS_LABELS,
  allSignaturesDone,
  type Contract,
  type ContractType,
  type ContractStatus,
} from "@/lib/contractsStorage";

export default function ContractsPage() {
  const [rows, setRows] = useState<Contract[]>(() => loadContracts());
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Contract | null>(null);
  const [form, setForm] = useState({
    type: "customer_preliminary" as ContractType,
    title: "",
    partyName: "",
    firstParty: "شركة حمد للتجارة",
    clauses: "",
    status: "draft" as ContractStatus,
    linkedRef: "",
    signParty: "",
    signRole: "",
  });

  useEffect(() => saveContracts(rows), [rows]);

  const columns = [
    { key: "id", label: "الرقم" },
    { key: "title", label: "العنوان" },
    { key: "type", label: "النوع", render: (v: ContractType) => CONTRACT_TYPE_LABELS[v] },
    { key: "partyName", label: "الطرف الثاني" },
    { key: "status", label: "الحالة", render: (v: ContractStatus) => <StatusBadge status={v} /> },
    {
      key: "signatures",
      label: "التوقيعات",
      render: (_: unknown, row: Contract) => (
        <Badge variant="outline">{row.signatures.length} / 2</Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (_: unknown, row: Contract) => (
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); setEditItem(row); setForm({ type: row.type, title: row.title, partyName: row.partyName, firstParty: row.firstParty, clauses: row.clauses, status: row.status, linkedRef: row.linkedRef, signParty: "", signRole: "" }); setOpen(true); }}><Edit className="h-4 w-4" /></Button>
      ),
    },
  ];

  const handleSave = () => {
    if (!form.title || !form.partyName) {
      toast.error("أدخل عنوان العقد واسم الطرف");
      return;
    }
    if (editItem) {
      let updated: Contract = { ...editItem, type: form.type, title: form.title, partyName: form.partyName, firstParty: form.firstParty, clauses: form.clauses, status: form.status, linkedRef: form.linkedRef };
      if (form.signParty.trim()) {
        updated = {
          ...updated,
          signatures: [
            ...updated.signatures,
            { party: form.signParty.trim(), signedAt: new Date().toISOString().split("T")[0], role: form.signRole || "موقّع" },
          ],
          status: updated.status === "draft" ? "signing" : updated.status,
        };
      }
      if (allSignaturesDone(updated) && updated.status === "signing") {
        updated = { ...updated, status: "completed" };
        toast.success("اكتملت التوقيعات — العقد مكتمل");
      }
      setRows(rows.map((r) => (r.id === editItem.id ? updated : r)));
    } else {
      const row: Contract = {
        id: nextContractId(rows),
        type: form.type,
        title: form.title,
        partyName: form.partyName,
        firstParty: form.firstParty,
        clauses: form.clauses,
        status: "draft",
        createdAt: new Date().toISOString().split("T")[0],
        signatures: [],
        linkedRef: form.linkedRef,
      };
      setRows([row, ...rows]);
    }
    setOpen(false);
    setEditItem(null);
    toast.success("تم الحفظ");
  };

  const approve = () => {
    if (!editItem) return;
    setRows(rows.map((r) => (r.id === editItem.id ? { ...r, status: "approved" as ContractStatus } : r)));
    toast.success("تم اعتماد العقد");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إدارة العقود"
        subtitle="عقود العملاء والموظفين والموردين — دورة التوقيع والاعتماد"
        actionLabel="عقد جديد"
        onAction={() => { setEditItem(null); setForm({ type: "customer_preliminary", title: "", partyName: "", firstParty: "شركة حمد للتجارة", clauses: "", status: "draft", linkedRef: "", signParty: "", signRole: "" }); setOpen(true); }}
        onPrint={() => printTable({ title: "العقود", columns, data: rows })}
      />
      <DataTable columns={columns} data={rows} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editItem ? `عقد ${editItem.id}` : "عقد جديد"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>نوع العقد</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as ContractType })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(CONTRACT_TYPE_LABELS).map(([k, lbl]) => (
                    <SelectItem key={k} value={k}>{lbl}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>العنوان</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
            <div><Label>الطرف الأول</Label><Input value={form.firstParty} onChange={(e) => setForm({ ...form, firstParty: e.target.value })} /></div>
            <div><Label>الطرف الثاني</Label><Input value={form.partyName} onChange={(e) => setForm({ ...form, partyName: e.target.value })} /></div>
            <div><Label>البنود</Label><Textarea value={form.clauses} onChange={(e) => setForm({ ...form, clauses: e.target.value })} rows={4} /></div>
            {editItem && (
              <>
                <div><Label>الحالة</Label>
                  <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v as ContractStatus })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(CONTRACT_STATUS_LABELS).map(([k, lbl]) => (
                        <SelectItem key={k} value={k}>{lbl}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="rounded border p-2 text-sm">
                  <p className="font-medium mb-1 flex items-center gap-1"><FileSignature className="h-4 w-4" /> التوقيعات</p>
                  {editItem.signatures.length === 0 ? <p className="text-muted-foreground">لا توجد توقيعات بعد</p> : (
                    editItem.signatures.map((s, i) => (
                      <p key={i}>{s.party} — {s.role} ({s.signedAt})</p>
                    ))
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><Label>إضافة توقيع — الاسم</Label><Input value={form.signParty} onChange={(e) => setForm({ ...form, signParty: e.target.value })} /></div>
                  <div><Label>الصفة</Label><Input value={form.signRole} onChange={(e) => setForm({ ...form, signRole: e.target.value })} placeholder="مدير / عميل" /></div>
                </div>
              </>
            )}
          </div>
          <DialogFooter className="gap-2">
            {editItem && editItem.status === "draft" && (
              <Button variant="secondary" type="button" onClick={approve}>اعتماد</Button>
            )}
            <Button onClick={handleSave}>حفظ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
