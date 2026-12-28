import { useEffect, useMemo, useState } from "react";
import { filterWarehousesByScope } from "@/lib/accessScope";
import { loadWarehouses, type Warehouse } from "@/lib/warehouses";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { useAuth } from "@/hooks/useAuth";

/** يقرأ هيكل المخازن من التخزين ويتزامن عند التعديل من «إدارة المخازن» أو المزامنة السحابية. */
export function useWarehouseStructure(opts?: { scoped?: boolean }): Warehouse[] {
  const { isAdmin, accessScope } = useAuth();
  const scoped = opts?.scoped !== false;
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

  return useMemo(
    () => (scoped ? filterWarehousesByScope(list, accessScope, isAdmin) : list),
    [list, scoped, accessScope, isAdmin],
  );
}
