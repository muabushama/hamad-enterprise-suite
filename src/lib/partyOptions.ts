import { loadCustomers, getCustomerOpening, type Customer } from "@/lib/customersStorage";
import { loadSuppliers, getSupplierOpeningEgp, type Supplier } from "@/lib/suppliersStorage";
import { loadCustomerSuppliers, type CustomerSupplier } from "@/lib/customerSuppliersStorage";

export function customerSupplierAsCustomer(row: CustomerSupplier): Customer {
  return {
    id: row.id,
    name: row.name,
    type: "B2B",
    category: row.category || "",
    phone: row.phone,
    phone2: row.phone2,
    email: row.email,
    taxNumber: row.taxNumber,
    commercialReg: row.commercialReg,
    balance: "0",
    status: row.status || "active",
    salesperson: "",
    currency: row.currency,
    title: row.title,
    middleName: row.middleName,
    lastName: row.lastName,
    activityName: row.activityName,
    openingBalance: row.openingBalanceCustomer,
    walletBalance: row.walletBalanceCustomer,
    dealMethod: row.dealMethod,
    payPeriod: row.payPeriod,
    alertPeriod: row.alertPeriod,
    creditLimit: row.creditLimit,
    address1: row.address1,
    addressLine: row.addressLine,
    city: row.city,
    country: row.country,
    nation: row.nation,
    location1: row.location1,
    location2: row.location2,
    postalCode: row.postalCode,
    shippingAddress: row.shippingAddress,
    shippingAddress2: row.shippingAddress2,
    mapsUrl: row.mapsUrl,
    bankAccount1: row.bankAccount1,
    bankName1: row.bankName1,
    bankBranch1: row.bankBranch1,
    bankAccount2: row.bankAccount2,
    bankName2: row.bankName2,
    bankBranch2: row.bankBranch2,
    customFields: row.customFields,
  };
}

export function customerSupplierAsSupplier(row: CustomerSupplier): Supplier {
  return {
    id: row.id,
    name: row.name,
    codePrefix: row.codePrefix,
    nextProductSeq: row.nextProductSeq,
    country: row.country || row.nation || "مصر",
    phone: row.phone,
    currency: row.currency || "EGP",
    balance: "0",
    status: row.status || "active",
    title: row.title,
    middleName: row.middleName,
    activityName: row.activityName,
    phone2: row.phone2,
    email: row.email,
    taxNumber: row.taxNumber,
    commercialReg: row.commercialReg,
    openingBalance: row.openingBalanceSupplier,
    walletBalance: row.walletBalanceSupplier,
    dealMethod: row.dealMethod,
    payPeriod: row.payPeriod,
    alertPeriod: row.alertPeriod,
    creditLimit: row.creditLimit,
    address1: row.address1,
    addressLine: row.addressLine,
    city: row.city,
    nation: row.nation,
    location1: row.location1,
    location2: row.location2,
    mapsUrl: row.mapsUrl,
    postalCode: row.postalCode,
    shippingAddress: row.shippingAddress,
    shippingAddress2: row.shippingAddress2,
    bankAccount1: row.bankAccount1,
    bankName1: row.bankName1,
    bankBranch1: row.bankBranch1,
    bankAccount2: row.bankAccount2,
    bankName2: row.bankName2,
    bankBranch2: row.bankBranch2,
    customFields: row.customFields,
    brandIds: row.brandIds,
    supplierGroup: row.supplierGroup,
  };
}

export function listSalesParties(): Customer[] {
  const customers = loadCustomers();
  const extras = loadCustomerSuppliers().map(customerSupplierAsCustomer);
  const seen = new Set(customers.map((c) => c.id));
  return [...customers, ...extras.filter((c) => !seen.has(c.id))];
}

export function findSalesParty(id: string): Customer | undefined {
  return listSalesParties().find((c) => c.id === id);
}

export function salesPartyOpening(id: string): number {
  const c = findSalesParty(id);
  return c ? getCustomerOpening(c) : 0;
}

export function salesPartyArOpening(id: string): number {
  return -salesPartyOpening(id);
}

export function listPurchaseParties(): Supplier[] {
  const suppliers = loadSuppliers();
  const extras = loadCustomerSuppliers().map(customerSupplierAsSupplier);
  const seen = new Set(suppliers.map((s) => s.id));
  return [...suppliers, ...extras.filter((s) => !seen.has(s.id))];
}

export function findPurchaseParty(id: string): Supplier | undefined {
  return listPurchaseParties().find((s) => s.id === id);
}

export function purchasePartyOpening(id: string): number {
  const s = findPurchaseParty(id);
  return s ? getSupplierOpeningEgp(s) : 0;
}

export function isCustomerSupplierId(id: string): boolean {
  return loadCustomerSuppliers().some((r) => r.id === id);
}
