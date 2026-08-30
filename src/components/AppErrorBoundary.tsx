import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode };
type State = { error: Error | null };

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[app]", error, info.componentStack);
    const msg = `${error.name} ${error.message}`;
    const stale =
      msg.includes("Failed to fetch dynamically imported module") ||
      msg.includes("Loading chunk") ||
      msg.includes("Loading CSS chunk") ||
      msg.includes("MIME type of \"text/html\"");
    if (stale && sessionStorage.getItem("erp_stale_bundle_reload") !== "1") {
      sessionStorage.setItem("erp_stale_bundle_reload", "1");
      const url = new URL(window.location.href);
      url.searchParams.set("nocache", Date.now().toString(36));
      window.location.replace(url.toString());
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center" dir="rtl">
        <h1 className="text-xl font-bold">حصل خطأ في الصفحة</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          النظام ما اتقفلش. رجّع للصفحة أو حدّث المتصفح.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => this.setState({ error: null })}>إعادة المحاولة</Button>
          <Button variant="outline" onClick={() => (window.location.href = "/home")}>
            الشاشة الرئيسية
          </Button>
        </div>
      </div>
    );
  }
}
