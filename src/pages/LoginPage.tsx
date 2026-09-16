import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { LogIn, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { APP_LOGO_SRC } from "@/lib/branding";
import { clearRememberedLogin, loadRememberedLogin, saveRememberedLogin } from "@/lib/loginRemember";
export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const remembered = loadRememberedLogin();
  const [email, setEmail] = useState(remembered?.email || "");
  const [password, setPassword] = useState(remembered?.password || "");
  const [rememberMe, setRememberMe] = useState(!!remembered);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("أدخل البريد الإلكتروني وكلمة المرور");
      return;
    }
    setLoading(true);
    const { error } = await signIn(email, password);
    setLoading(false);
    if (error) {
      toast.error(
        error instanceof Error ? error.message : "بيانات تسجيل الدخول غير صحيحة"
      );
    } else {
      if (rememberMe) saveRememberedLogin(email, password);
      else clearRememberedLogin();
      toast.success("تم تسجيل الدخول بنجاح");
      navigate("/");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4" dir="rtl">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <img
            src={APP_LOGO_SRC}
            alt="شعار النظام"
            className="mx-auto h-24 w-24 object-contain mb-2"
          />
          <CardTitle className="text-2xl">أبناء محمد التمنه</CardTitle>
          <CardDescription>نظام الإدارة المتكامل - تسجيل الدخول</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="email">البريد الإلكتروني</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@company.com"
                className="mt-1"
                dir="ltr"
              />
            </div>
            <div>
              <Label htmlFor="password">كلمة المرور</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1"
                dir="ltr"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={rememberMe}
                onCheckedChange={(v) => setRememberMe(v === true)}
                id="remember-me"
              />
              <span className="text-sm font-extrabold text-zinc-950">تذكرني على هذا الجهاز</span>
            </label>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin ml-2" /> : <LogIn className="h-4 w-4 ml-2" />}
              تسجيل الدخول
            </Button>
            <p className="text-xs text-muted-foreground text-center pt-2 leading-relaxed">
              <span className="block">
                يدخل <strong>المدير العام</strong> بالبريد وكلمة المرور المعتمدين له في النظام (Supabase
                أو بيانات المزوّد).
              </span>
              <span className="block mt-2">
                <strong>حسابات الموظفين:</strong> يحددها المدير من{" "}
                <strong>الإدارة والنظام ← حسابات وصلاحيات الموظفين</strong> (أو من بطاقة الموظف)، ثم
                يستخدم الموظف نفس البريد وكلمة المرور هنا.
              </span>
              <span className="block mt-2">
                <strong>الموظفون الإداريون والصلاحيات:</strong> ينشئهم المدير من نفس الصفحة مع تحديد
                الوحدات المسموحة (مبيعات، مخزن، HR، مالية…)، ثم يدخلون بنفس البيانات.
              </span>
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
