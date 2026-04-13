// Central demo data flag - all pages check this to decide whether to show demo data
const DEMO_DATA_KEY = "erp_demo_data_cleared";

export function isDemoDataCleared(): boolean {
  return localStorage.getItem(DEMO_DATA_KEY) === "true";
}

export function clearDemoData(): void {
  localStorage.setItem(DEMO_DATA_KEY, "true");
}

export function loadDemoData(): void {
  localStorage.removeItem(DEMO_DATA_KEY);
}

/**
 * Helper: returns initialData if demo data is active, empty array if cleared
 */
export function getDemoData<T>(initialData: T[]): T[] {
  return isDemoDataCleared() ? [] : initialData;
}
