import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { splitPayment, type OverpaymentChoice } from "@/lib/overpaymentDecision";

export type InvoicePaymentResult = {
  /** المبلغ اللي بينزل على الفاتورة */
  paidAmount: number;
  payTo: "cash" | "bank";
  /** الفائض بعد الإجمالي — 0 لو المستخدم اختار المبلغ المطابق */
  overpay: number;
  overpayment: OverpaymentChoice;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: number;
  partyName?: string;
  title?: string;
  confirmLabel?: string;
  onConfirm: (result: InvoicePaymentResult) => void;
};

const money = (n: number) => `${Math.round(n).toLocaleString("ar-EG")} ج.م`;

export function InvoicePaymentDialog({
  open,
  onOpenChange,
  total,
  partyName,
  title = "دفع الفاتورة",
  confirmLabel = "تأكيد",
  onConfirm,
}: Props) {
  const [amount, setAmount] = useState("");
  const [payTo, setPayTo] = useState<"cash" | "bank">("cash");
  const [overpayment, setOverpayment] = useState<OverpaymentChoice>("wallet");

  useEffect(() => {
    if (open) {
      setAmount("");
      setPayTo("cash");
      setOverpayment("wallet");
    }
  }, [open]);

  const paidRaw = Math.max(0, Number(amount) || 0);
  const { applied, overpay } = splitPayment(paidRaw, total);

  const confirm = (paid: number, choice: OverpaymentChoice = overpayment) => {
    const split = splitPayment(paid, total);
    onConfirm({
      paidAmount: split.applied,
      payTo,
      overpay: choice === "ignore" ? 0 : split.overpay,
      overpayment: choice,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {partyName ? `${partyName} — ` : ""}إجمالي الفاتورة {money(total)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label>المبلغ المدفوع (ج.م)</Label>
            <Input
              type="number"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={String(Math.round(total))}
            />
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAmount(String(Math.round(total)))}>
              مدفوعة بالكامل
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setAmount("0")}>
              غير مدفوعة
            </Button>
          </div>
          <div>
            <Label>التحصيل في</Label>
            <Select value={payTo} onValueChange={(v) => setPayTo(v as "cash" | "bank")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">الصندوق</SelectItem>
                <SelectItem value="bank">البنك</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {overpay > 0.009 ? (
            <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
              <div className="font-semibold">
                المبلغ أكبر من الإجمالي بـ {money(overpay)}
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant={overpayment === "wallet" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setOverpayment("wallet")}
                >
                  أضف الفائض لرصيد العميل (له)
                </Button>
                <Button
                  type="button"
                  variant={overpayment === "ignore" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setOverpayment("ignore")}
                >
                  سجّل {money(applied)} فقط — الفائض للتنبيه وليس رصيداً
                </Button>
              </div>
            </div>
          ) : null}
          {applied > 0 && applied + 0.009 < total ? (
            <p className="text-xs text-muted-foreground">
              الباقي آجل على العميل: {money(total - applied)}
            </p>
          ) : null}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => confirm(0, "ignore")}>
            تحويل بدون دفع
          </Button>
          <Button type="button" onClick={() => confirm(paidRaw)}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
