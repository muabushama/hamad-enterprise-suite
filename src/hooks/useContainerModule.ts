import { useCallback, useEffect, useMemo, useState } from "react";
import { CATALOG_UPDATED_EVENT, loadCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  CONTAINER_TYPES_EVENT,
  loadContainerTypes,
  type ContainerType,
} from "@/lib/container/containerTypesStorage";
import {
  loadLoadingPlans,
  loadLoadingShipments,
  type LoadingShipment,
  type StoredLoadingPlan,
} from "@/lib/container/loadPlanStorage";

/** بيانات المودويول المشتركة — تُعاد قراءتها عند أي تغيير في المخزن أو المزامنة */
export function useContainerModule() {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const onSync = () => refresh();
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
    window.addEventListener(CATALOG_UPDATED_EVENT, onSync);
    window.addEventListener(CONTAINER_TYPES_EVENT, onSync);
    window.addEventListener("storage", onSync);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, onSync);
      window.removeEventListener(CATALOG_UPDATED_EVENT, onSync);
      window.removeEventListener(CONTAINER_TYPES_EVENT, onSync);
      window.removeEventListener("storage", onSync);
    };
  }, [refresh]);

  const catalog = useMemo<CatalogProduct[]>(() => loadCatalog(), [version]);
  const containerTypes = useMemo<ContainerType[]>(() => loadContainerTypes(), [version]);
  const activeTypes = useMemo(() => containerTypes.filter((t) => t.isActive !== false), [containerTypes]);
  const shipments = useMemo<LoadingShipment[]>(() => loadLoadingShipments(), [version]);
  const plans = useMemo<StoredLoadingPlan[]>(() => loadLoadingPlans(), [version]);

  return { catalog, containerTypes, activeTypes, shipments, plans, refresh, version };
}
