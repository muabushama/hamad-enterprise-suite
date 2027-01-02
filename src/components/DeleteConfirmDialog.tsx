import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Trash2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

/** كلمة مرور اختيارية للحذف الحساس (مثال: مسح بيانات تجريبية) */
export const DELETE_CONFIRM_PASSWORD = "12345678";

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  description?: string;
  /** إن true يُطلب إدخال كلمة المرور قبل التنفيذ */
  requirePassword?: boolean;
}

export function DeleteConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title = "تأكيد الحذف",
  description = "هل أنت متأكد من حذف هذا العنصر؟ لا يمكن التراجع عن هذا الإجراء.",
  requirePassword = false,
}: DeleteConfirmDialogProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const handleConfirm = async () => {
    if (busy || lock.current) return;
    lock.current = true;
    if (requirePassword) {
      if (password !== DELETE_CONFIRM_PASSWORD) {
        setError(true);
        toast.error("كلمة المرور غير صحيحة");
        return;
      }
    }
    setBusy(true);
    try {
      await onConfirm();
      setPassword("");
      setError(false);
      onOpenChange(false);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const handleClose = (v: boolean) => {
    if (busy && !v) return;
    if (!v) {
      setPassword("");
      setError(false);
    }
    onOpenChange(v);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-sm" dir="rtl">
        <DialogHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <ShieldAlert className="h-6 w-6 text-destructive" />
          </div>
          <DialogTitle className="text-center">{title}</DialogTitle>
          <DialogDescription className="text-center">{description}</DialogDescription>
        </DialogHeader>
        {requirePassword && (
          <div className="space-y-3 py-2">
            <div>
              <Label>أدخل كلمة مرور الحذف للتأكيد</Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(false);
                }}
                placeholder="••••••••"
                className={`mt-1 ${error ? "border-destructive" : ""}`}
                dir="ltr"
                onKeyDown={(e) => e.key === "Enter" && handleConfirm()}
              />
              {error && <p className="mt-1 text-xs text-destructive">كلمة المرور غير صحيحة</p>}
            </div>
          </div>
        )}
        <DialogFooter className="flex gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => handleClose(false)} className="flex-1" disabled={busy}>
            إلغاء
          </Button>
          <Button variant="destructive" onClick={() => void handleConfirm()} className="flex-1 gap-2" loading={busy} disabled={busy}>
            <Trash2 className="h-4 w-4" />
            {busy ? "جاري الحذف…" : "تأكيد الحذف"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
