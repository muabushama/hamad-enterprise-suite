import { useEffect, useState } from "react";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";

/** يقرأ هيكل المخازن من التخزين ويتزامن عند التعديل من «إدارة المخازن» أو المزامنة السحابية. */
export function useWarehouseStructure(): Warehouse[] {
  const [list, setList] = useState<Warehouse[]>(() => loadWarehouses());

  useEffect(() => {
    const sync = () => setList(loadWarehouses());
    window.addEventListener("erp-warehouses-updated", sync);
    window.addEventListener("storage", sync);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, sync);
    return () => {
      window.removeEventListener("erp-warehouses-updated", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, sync);
    };
  }, []);

  return list;
}
