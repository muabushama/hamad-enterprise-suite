export { hydrateDomain, loadBusiness } from "@/lib/db/records";

/** Startup no longer hydrates every domain. Pages and route prefetch load selectively. */
export async function hydrateAllSql(): Promise<void> {
  return undefined;
}
