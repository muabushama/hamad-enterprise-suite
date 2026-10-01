import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { splitPayment, type OverpaymentChoice } from "@/lib/overpaymentDecision";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** المبلغ اللي كتبه المستخدم */
  paid: number;
  /** المستحق الفعلي */
  due: number;
  partyName?: string;
  /** "customer" الفائض رصيد له عندنا · "supplier" الفائض رصيد مقدّم عنده */
  partyKind?: "customer" | "supplier";
  onChoose: (choice: OverpaymentChoice) => void;
};

const money = (n: number) => `${Math.round(n).toLocaleString("ar-EG")} ج.م`;

export function OverpaymentDialog({
  open,
  onOpenChange,
  paid,
  due,
  partyName,
  partyKind = "customer",
  onChoose,
}: Props) {
  const { applied, overpay } = splitPayment(paid, due);
  const walletLabel =
    partyKind === "supplier"
      ? "أضف الفائض رصيداً مقدّماً عند المورد"
      : "أضف الفائض لرصيد العميل (له)";
  const walletHint =
    partyKind === "supplier"
      ? "يظهر رصيداً موجباً للمورد ويُخصم من فواتيره القادمة."
      : "يظهر رصيداً موجباً للعميل ويُخصم من فواتيره القادمة.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>المبلغ أكبر من المستحق</DialogTitle>
          <DialogDescription>
            {partyName ? `${partyName} — ` : ""}المستحق {money(due)} والمدفوع {money(paid)}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">ينزل على المستحق</span>
            <span className="font-semibold">{money(applied)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">الفائض</span>
            <span className="font-bold text-emerald-600">{money(overpay)}</span>
          </div>
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button type="button" className="w-full" onClick={() => onChoose("wallet")}>
            {walletLabel}
          </Button>
          <p className="text-xs text-muted-foreground">{walletHint}</p>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => onChoose("ignore")}
          >
            سجّل {money(applied)} فقط — الفائض للتنبيه (باقي نقدي) وليس رصيداً
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => onOpenChange(false)}
          >
            رجوع وتعديل المبلغ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
