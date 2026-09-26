import { useState, type CSSProperties, type MouseEvent } from "react";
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
import { SiteFooter } from "@/components/SiteFooter";
import { LoginBike, LOGIN_BIKE_DURATION_MS } from "@/components/LoginBike";
import "./loginPage.css";

export default function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const remembered = loadRememberedLogin();
  const [email, setEmail] = useState(remembered?.email || "");
  const [password, setPassword] = useState(remembered?.password || "");
  const [rememberMe, setRememberMe] = useState(!!remembered);
  const [loading, setLoading] = useState(false);
  const [riding, setRiding] = useState(false);
  const [spot, setSpot] = useState({ x: 50, y: 22 });

  const moveSpot = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setSpot({
      x: ((e.clientX - box.left) / box.width) * 100,
      y: ((e.clientY - box.top) / box.height) * 100,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!email || !password) {
      toast.error("أدخل البريد الإلكتروني وكلمة المرور");
      return;
    }
    setLoading(true);
    const skipBike =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!skipBike) {
      setRiding(true);
      await new Promise((resolve) => window.setTimeout(resolve, LOGIN_BIKE_DURATION_MS));
    }
    const { error } = await signIn(email, password);
    if (error) {
      setRiding(false);
      setLoading(false);
      toast.error(
        error instanceof Error ? error.message : "بيانات تسجيل الدخول غير صحيحة"
      );
      return;
    }
    if (rememberMe) saveRememberedLogin(email, password);
    else clearRememberedLogin();
    toast.success("تم تسجيل الدخول بنجاح");
    const mode = (() => {
      try {
        const raw = sessionStorage.getItem("erp_demo_session");
        if (!raw) return "";
        return (JSON.parse(raw) as { mode?: string }).mode || "";
      } catch {
        return "";
      }
    })();
    navigate(mode === "employee" || mode === "hr" ? "/home" : "/");
  };

  return (
    <div className={`login-stage min-h-screen flex flex-col${riding ? " is-bike-riding" : ""}`} dir="rtl">
      <div className="login-aurora" />
      <div className="login-grid" />
      <div className="login-orbs">
        <span />
        <span />
        <span />
      </div>
      <div className="login-dust">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <LoginBike riding={riding} />

      <div className="login-center flex-1 flex items-center justify-center p-4">
        <div
          className="login-card-wrap"
          style={{ "--spot-x": `${spot.x}%`, "--spot-y": `${spot.y}%` } as CSSProperties}
          onMouseMove={moveSpot}
        >
          <Card className="login-card w-full rounded-3xl">
            <div className="login-spot" />
            <CardHeader className="text-center space-y-2 relative z-10">
              <div className="login-logo-ring mx-auto mb-2 h-28 w-28">
                <img
                  src={APP_LOGO_SRC}
                  alt="شعار النظام"
                  className="login-logo relative z-10 mx-auto h-24 w-24 object-contain"
                />
              </div>
              <CardTitle className="login-pop text-2xl" style={{ animationDelay: "0.12s" }}>
                أبناء محمد التمنه
              </CardTitle>
              <CardDescription className="login-pop" style={{ animationDelay: "0.22s" }}>
                نظام الإدارة المتكامل - تسجيل الدخول
              </CardDescription>
            </CardHeader>
            <CardContent className="relative z-10">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="login-field" style={{ animationDelay: "0.34s" }}>
                  <Label htmlFor="email">البريد الإلكتروني</Label>
                  <div className="login-input-shell">
                    <Input
                      id="email"
                      type="text"
                      inputMode="email"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="البريد أو كود الموظف مثل EMP-011"
                      className="mt-0"
                      dir="ltr"
                    />
                  </div>
                </div>
                <div className="login-field" style={{ animationDelay: "0.46s" }}>
                  <Label htmlFor="password">كلمة المرور</Label>
                  <div className="login-input-shell">
                    <Input
                      id="password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="mt-0"
                      dir="ltr"
                    />
                  </div>
                </div>
                <label
                  className="login-field flex cursor-pointer items-center gap-2"
                  style={{ animationDelay: "0.56s" }}
                >
                  <Checkbox
                    checked={rememberMe}
                    onCheckedChange={(v) => setRememberMe(v === true)}
                    id="remember-me"
                  />
                  <span className="text-sm font-extrabold text-zinc-950">تذكرني على هذا الجهاز</span>
                </label>
                <Button
                  type="submit"
                  className="login-submit w-full"
                  style={{ animationDelay: "0.68s" }}
                  disabled={loading}
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin ml-2" /> : <LogIn className="h-4 w-4 ml-2" />}
                  تسجيل الدخول
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
      <SiteFooter variant="login" />
    </div>
  );
}
