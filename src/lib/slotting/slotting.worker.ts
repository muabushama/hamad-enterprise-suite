import { optimizeSlotting } from "@/lib/slotting/optimizer";
import type { SlottingMode, WarehouseLayout } from "@/lib/slotting/layoutStorage";
import type { ScoreItem } from "@/lib/slotting/scoring";
import type { Occupancy } from "@/lib/slotting/optimizer";

export type SlottingWorkerRequest = {
  id: string;
  layout: WarehouseLayout;
  items: ScoreItem[];
  occupancy?: Occupancy;
  mode: SlottingMode;
};

export type SlottingWorkerResponse = {
  id: string;
  ok: boolean;
  plan?: ReturnType<typeof optimizeSlotting>;
  error?: string;
};

self.onmessage = (event: MessageEvent<SlottingWorkerRequest>) => {
  const data = event.data;
  try {
    const plan = optimizeSlotting({
      layout: data.layout,
      items: data.items,
      occupancy: data.occupancy,
      mode: data.mode,
    });
    const payload: SlottingWorkerResponse = { id: data.id, ok: true, plan };
    (self as unknown as Worker).postMessage(payload);
  } catch (err) {
    const payload: SlottingWorkerResponse = {
      id: data.id,
      ok: false,
      error: err instanceof Error ? err.message : "فشل محرك التسكين",
    };
    (self as unknown as Worker).postMessage(payload);
  }
};
