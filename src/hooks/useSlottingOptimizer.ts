import { useCallback, useEffect, useRef, useState } from "react";
import { optimizeSlotting, type Occupancy } from "@/lib/slotting/optimizer";
import type { SlottingMode, SlottingPlan, WarehouseLayout } from "@/lib/slotting/layoutStorage";
import type { ScoreItem } from "@/lib/slotting/scoring";
import type { SlottingWorkerRequest, SlottingWorkerResponse } from "@/lib/slotting/slotting.worker";

type State = {
  running: boolean;
  plan: SlottingPlan | null;
  error: string | null;
  progressLabel: string;
};

export function useSlottingOptimizer() {
  const [state, setState] = useState<State>({ running: false, plan: null, error: null, progressLabel: "" });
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
      const worker = new Worker(new URL("../lib/slotting/slotting.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
      return worker;
    } catch {
      return null;
    }
  }, []);

  const run = useCallback(
    (params: { layout: WarehouseLayout; items: ScoreItem[]; occupancy?: Occupancy; mode: SlottingMode; label?: string }) => {
      const label = params.label || "جارٍ حساب أفضل تسكين…";
      setState({ running: true, plan: null, error: null, progressLabel: label });
      return new Promise<SlottingPlan>((resolve, reject) => {
        const worker = ensureWorker();
        const id = `SLOT-${Date.now().toString(36)}`;
        pendingRef.current = id;
        if (!worker) {
          try {
            const plan = optimizeSlotting(params);
            setState({ running: false, plan, error: null, progressLabel: "" });
            resolve(plan);
          } catch (err) {
            const message = err instanceof Error ? err.message : "فشل محرك التسكين";
            setState({ running: false, plan: null, error: message, progressLabel: "" });
            reject(err);
          }
          return;
        }
        const onMessage = (event: MessageEvent<SlottingWorkerResponse>) => {
          const data = event.data;
          if (!data || data.id !== pendingRef.current) return;
          worker.removeEventListener("message", onMessage);
          if (data.ok && data.plan) {
            setState({ running: false, plan: data.plan, error: null, progressLabel: "" });
            resolve(data.plan);
          } else {
            const message = data.error || "فشل محرك التسكين";
            setState({ running: false, plan: null, error: message, progressLabel: "" });
            reject(new Error(message));
          }
        };
        worker.addEventListener("message", onMessage);
        const req: SlottingWorkerRequest = {
          id,
          layout: params.layout,
          items: params.items,
          occupancy: params.occupancy,
          mode: params.mode,
        };
        worker.postMessage(req);
      });
    },
    [ensureWorker]
  );

  return { ...state, run };
}
