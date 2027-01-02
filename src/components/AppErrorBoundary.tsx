import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  children: ReactNode;
  fallbackPath?: string;
  resetKey?: string;
  compact?: boolean;
};
type State = { error: Error | null };

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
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
    const fallback = this.props.fallbackPath || "/hr/attendance";
    return (
      <div
        className={`flex flex-col items-center justify-center gap-4 p-6 text-center ${this.props.compact ? "min-h-[50vh]" : "min-h-screen"}`}
        dir="rtl"
      >
        <h1 className="text-xl font-bold">حصل خطأ في الصفحة</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          النظام ما اتقفلش. ارجع للحضور أو حدّث الصفحة.
        </p>
        {this.state.error.message ? (
          <p className="max-w-lg text-xs font-mono text-destructive/80 break-all" dir="ltr">
            {this.state.error.message}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => this.setState({ error: null })}>إعادة المحاولة</Button>
          <Button variant="outline" onClick={() => (window.location.href = fallback)}>
            الحضور والانصراف
          </Button>
        </div>
      </div>
    );
  }
}
