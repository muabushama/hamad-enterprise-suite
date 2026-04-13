import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Trash2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

interface DeleteConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
}

const DELETE_PASSWORD = "12345678";

export function DeleteConfirmDialog({ open, onOpenChange, onConfirm, title = "تأكيد الحذف", description = "هل أنت متأكد من حذف هذا العنصر؟ لا يمكن التراجع عن هذا الإجراء." }: DeleteConfirmDialogProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);

  const handleConfirm = () => {
    if (password !== DELETE_PASSWORD) {
      setError(true);
      toast.error("كلمة المرور غير صحيحة");
      return;
    }
    onConfirm();
    setPassword("");
    setError(false);
    onOpenChange(false);
  };

  const handleClose = (v: boolean) => {
    if (!v) { setPassword(""); setError(false); }
    onOpenChange(v);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-sm" dir="rtl">
        <DialogHeader>
          <div className="mx-auto w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center mb-2">
            <ShieldAlert className="h-6 w-6 text-destructive" />
          </div>
          <DialogTitle className="text-center">{title}</DialogTitle>
          <DialogDescription className="text-center">{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label>أدخل كلمة مرور الحذف للتأكيد</Label>
            <Input
              type="password"
              value={password}
              onChange={e => { setPassword(e.target.value); setError(false); }}
              placeholder="••••••••"
              className={`mt-1 ${error ? "border-destructive" : ""}`}
              dir="ltr"
              onKeyDown={e => e.key === "Enter" && handleConfirm()}
            />
            {error && <p className="text-destructive text-xs mt-1">كلمة المرور غير صحيحة</p>}
          </div>
        </div>
        <DialogFooter className="flex gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => handleClose(false)} className="flex-1">إلغاء</Button>
          <Button variant="destructive" onClick={handleConfirm} className="flex-1 gap-2">
            <Trash2 className="h-4 w-4" />
            تأكيد الحذف
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
