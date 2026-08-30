import { useCallback, useEffect, useRef, useState } from "react";
import { optimizeShipment } from "@/lib/container/allocation";
import type { OptimizationRequest, OptimizationResult } from "@/lib/container/engineTypes";
import type { WorkerRequest, WorkerResponse } from "@/lib/container/optimizer.worker";

type State = {
  running: boolean;
  result: OptimizationResult | null;
  error: string | null;
  progressLabel: string;
};

/**
 * يشغّل محرك التحسين في Web Worker حتى لا تتجمد الواجهة.
 * يعود للتشغيل المباشر إن لم يدعم المتصفح الـWorkers.
 */
export function useContainerOptimizer() {
  const [state, setState] = useState<State>({
    running: false,
    result: null,
    error: null,
    progressLabel: "",
  });
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const ensureWorker = useCallback((): Worker | null => {
    if (workerRef.current) return workerRef.current;
    if (typeof Worker === "undefined") return null;
    try {
      const worker = new Worker(new URL("../lib/container/optimizer.worker.ts", import.meta.url), {
        type: "module",
      });
      workerRef.current = worker;
      return worker;
    } catch {
      return null;
    }
  }, []);

  const run = useCallback(
    (request: OptimizationRequest, label = "جارٍ حساب أفضل خطة تحميل…"): Promise<OptimizationResult> => {
      setState({ running: true, result: null, error: null, progressLabel: label });

      return new Promise<OptimizationResult>((resolve, reject) => {
        const worker = ensureWorker();
        const id = `RUN-${Date.now().toString(36)}`;
        pendingRef.current = id;

        if (!worker) {
          // تشغيل مباشر — أثقل على الواجهة لكن يضمن العمل
          try {
            const result = optimizeShipment(request);
            setState({ running: false, result, error: null, progressLabel: "" });
            resolve(result);
          } catch (err) {
            const message = err instanceof Error ? err.message : "فشل تشغيل محرك التحسين";
            setState({ running: false, result: null, error: message, progressLabel: "" });
            reject(err);
          }
          return;
        }

        const onMessage = (event: MessageEvent<WorkerResponse>) => {
          const data = event.data;
          if (!data || data.id !== pendingRef.current) return;
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
          if (data.ok && data.result) {
            setState({ running: false, result: data.result, error: null, progressLabel: "" });
            resolve(data.result);
          } else {
            const message = data.error || "فشل تشغيل محرك التحسين";
            setState({ running: false, result: null, error: message, progressLabel: "" });
            reject(new Error(message));
          }
        };

        const onError = (event: ErrorEvent) => {
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
          // الرجوع للتشغيل المباشر عند فشل الـWorker
          try {
            const result = optimizeShipment(request);
            setState({ running: false, result, error: null, progressLabel: "" });
            resolve(result);
          } catch {
            const message = event.message || "فشل تشغيل محرك التحسين";
            setState({ running: false, result: null, error: message, progressLabel: "" });
            reject(new Error(message));
          }
        };

        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);
        const payload: WorkerRequest = { id, request };
        worker.postMessage(payload);
      });
    },
    [ensureWorker]
  );

  const reset = useCallback(() => {
    setState({ running: false, result: null, error: null, progressLabel: "" });
  }, []);

  const setResult = useCallback((result: OptimizationResult | null) => {
    setState((s) => ({ ...s, result }));
  }, []);

  return { ...state, run, reset, setResult };
}
