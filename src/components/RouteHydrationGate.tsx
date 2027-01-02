import { type ReactNode, useEffect } from "react";
import { useLocation } from "react-router-dom";
import {
  DashboardSkeleton,
  ErpHydrationGate,
  FormSkeleton,
  PageModuleSkeleton,
  PosSkeleton,
} from "@/components/erp-loading";
import { useErpLoadState } from "@/hooks/useErpLoadState";
import { peekCommitted } from "@/lib/erpCommittedCache";
import { domainsForPath } from "@/lib/db/routeDomains";
import { useEnsureDomains } from "@/lib/db/queries";
import { getSqlHydrateMetrics } from "@/lib/db/records";

function keysHaveRows(keys: string[]) {
  return keys.some((key) => {
    const raw = peekCommitted(key);
    if (!raw) return false;
    const text = raw.trim();
    if (text === "" || text === "[]" || text === "{}") return false;
    return true;
  });
}

function skeletonFor(pathname: string) {
  if (pathname === "/sales/pos" || pathname === "/pos") return <PosSkeleton />;
  if (pathname === "/" || pathname === "/home") return <DashboardSkeleton />;
  if (/\/new$|\/edit$|\/form/.test(pathname)) return <FormSkeleton />;
  return <PageModuleSkeleton />;
}

export function RouteHydrationGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const keys = domainsForPath(pathname);
  const ensure = useEnsureDomains(keys);
  const { retry } = useErpLoadState({ keys });
  const hasRows = keysHaveRows(keys);
  const initialWait = Boolean(keys.length) && ensure.isPending && !hasRows && !ensure.isFetched;
  useEffect(() => {
    if (!import.meta.env.DEV || !ensure.isFetched) return;
    console.info("[erp-perf]", pathname, getSqlHydrateMetrics());
  }, [ensure.isFetched, pathname]);
  if (!keys.length) return <>{children}</>;
  return (
    <ErpHydrationGate
      status={initialWait ? "loading" : ensure.isError && !hasRows ? "error" : hasRows ? "success" : "empty"}
      onRetry={retry}
      skeleton={skeletonFor(pathname)}
    >
      {children}
    </ErpHydrationGate>
  );
}
