import { Component, type ErrorInfo, type ReactNode, useCallback, useState } from "react";
import type { RootState } from "@react-three/fiber";

/**
 * حدود أخطاء React حول عارض WebGL — لو انهار السياق نعيد تركيب العارض بدل ما تسقط الصفحة كلها.
 */
class WebGlErrorBoundary extends Component<
  { children: ReactNode; onReset: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn("[container3d] WebGL viewer crashed, remounting", error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full min-h-[120px] items-center justify-center bg-muted/40 p-3 text-center">
          <button
            type="button"
            className="rounded-md border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onReset();
            }}
          >
            إعادة تحميل النموذج ثلاثي الأبعاد
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function WebGlCanvasGuard({ children }: { children: ReactNode }) {
  const [rev, setRev] = useState(0);
  const reset = useCallback(() => setRev((v) => v + 1), []);
  return (
    <WebGlErrorBoundary key={rev} onReset={reset}>
      {children}
    </WebGlErrorBoundary>
  );
}

/** يربط أحداث فقدان سياق WebGL حتى يستعيد المتصفح الرسم بدل ما يترك العارض ميتاً */
export function bindWebGlContextGuard(state: RootState) {
  const canvas = state.gl.domElement;
  const onLost = (e: Event) => {
    e.preventDefault();
  };
  const onRestored = () => {
    try {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      state.gl.setSize(w, h, false);
      state.invalidate();
    } catch {
      /* يُعاد التركيب من حد الأخطاء إن فشل الاسترجاع */
    }
  };
  canvas.addEventListener("webglcontextlost", onLost, false);
  canvas.addEventListener("webglcontextrestored", onRestored, false);
}
