import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import type { CustomerCustomField } from "@/lib/customersStorage";
import { customerArOpening, getCustomerOpening } from "@/lib/customersStorage";
import { getSupplierOpeningEgp } from "@/lib/suppliersStorage";
import { buildPartyLedger } from "@/lib/partyLedger";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_customer_suppliers_v1";

export type CustomerSupplier = {
  id: string;
  name: string;
  status: string;
  phone: string;
  phone2?: string;
  email?: string;
  title?: string;
  middleName?: string;
  lastName?: string;
  activityName?: string;
  taxNumber?: string;
  commercialReg?: string;
  currency?: string;
  category?: string;
  supplierGroup?: string;
  codePrefix?: string;
  nextProductSeq?: number;
  brandIds?: string[];
  dealMethod?: string;
  payPeriod?: string;
  alertPeriod?: string;
  creditLimit?: string;
  openingBalanceCustomer?: string;
  openingBalanceSupplier?: string;
  /** فائض تحصيل كعميل */
  walletBalanceCustomer?: number;
  /** فائض سداد كمورد */
  walletBalanceSupplier?: number;
  country?: string;
  nation?: string;
  city?: string;
  address1?: string;
  addressLine?: string;
  location1?: string;
  location2?: string;
  postalCode?: string;
  shippingAddress?: string;
  shippingAddress2?: string;
  mapsUrl?: string;
  bankAccount1?: string;
  bankName1?: string;
  bankBranch1?: string;
  bankAccount2?: string;
  bankName2?: string;
  bankBranch2?: string;
  customFields?: CustomerCustomField[];
};

export function loadCustomerSuppliers(): CustomerSupplier[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomerSupplier[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return isSeedDataDisabled() ? [] : [];
  }
}

export function saveCustomerSuppliers(rows: CustomerSupplier[]) {
  if (rows.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextCustomerSupplierId(rows: CustomerSupplier[]): string {
  let max = 0;
  for (const r of rows) {
    const m = /^CS-(\d+)$/i.exec(r.id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `CS-${String(max + 1).padStart(3, "0")}`;
}

export function getCustomerSupplierLedger(row: CustomerSupplier) {
  const custOpening = getCustomerOpening({
    id: row.id,
    name: row.name,
    type: "B2B",
    category: row.category || "",
    phone: row.phone,
    balance: "0",
    status: row.status,
    salesperson: "",
    openingBalance: row.openingBalanceCustomer,
  });
  const suppOpening = getSupplierOpeningEgp({
    id: row.id,
    name: row.name,
    country: row.country || "مصر",
    phone: row.phone,
    currency: row.currency || "EGP",
    balance: "0",
    status: row.status,
    openingBalance: row.openingBalanceSupplier,
  });
  const asCustomer = buildPartyLedger("customer", row.id, customerArOpening(custOpening));
  const asSupplier = buildPartyLedger("supplier", row.id, suppOpening);
  return { asCustomer, asSupplier, customerOpening: custOpening, supplierOpening: suppOpening };
}
