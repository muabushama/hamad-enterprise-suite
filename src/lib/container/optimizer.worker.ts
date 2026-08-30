import { optimizeShipment } from "@/lib/container/allocation";
import type { OptimizationRequest, OptimizationResult } from "@/lib/container/engineTypes";

export type WorkerRequest = {
  id: string;
  request: OptimizationRequest;
};

export type WorkerResponse = {
  id: string;
  ok: boolean;
  result?: OptimizationResult;
  error?: string;
};

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, request } = event.data || ({} as WorkerRequest);
  try {
    const result = optimizeShipment(request);
    const payload: WorkerResponse = { id, ok: true, result };
    (self as unknown as Worker).postMessage(payload);
  } catch (err) {
    const payload: WorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : "فشل تشغيل محرك التحسين",
    };
    (self as unknown as Worker).postMessage(payload);
  }
};
