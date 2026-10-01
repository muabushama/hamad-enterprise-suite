import { adjustCustomerWallet } from "@/lib/customersStorage";
import { adjustSupplierWallet } from "@/lib/suppliersStorage";
import {
  createCustomerAdvanceJournal,
  createCustomerReceiptJournal,
  createSupplierAdvanceJournal,
  createSupplierPaymentJournal,
} from "@/lib/journalEntries";
import { applyInvoicePayment, outstandingInvoicesForParty } from "@/lib/invoiceOutstanding";
import { splitPayment, type OverpaymentChoice } from "@/lib/overpaymentDecision";

export type PartyPaymentResult = {
  appliedToInvoices: number;
  walletCredit: number;
  /** المبلغ اللي اتسجّل في القيد فعلاً */
  recorded: number;
};

/** إجمالي المتبقي على الطرف في فواتيره المفتوحة */
export function outstandingTotalForParty(
  kind: "sales" | "purchase",
  partyId: string,
  partyName: string
): number {
  return outstandingInvoicesForParty(kind, partyId, partyName).reduce(
    (sum, inv) => sum + Math.max(0, inv.remaining),
    0
  );
}

function settleOutstanding(
  kind: "sales" | "purchase",
  partyId: string,
  partyName: string,
  amount: number
): number {
  let left = amount;
  for (const inv of outstandingInvoicesForParty(kind, partyId, partyName)) {
    if (left <= 0) break;
    const take = Math.min(left, Math.round(inv.remaining));
    if (take <= 0) continue;
    applyInvoicePayment(kind, inv.id, take);
    left -= take;
  }
  return left;
}

/**
 * تسجيل فائض دفعة كرصيد للطرف: قيد دفعة مقدمة + تحديث المحفظة.
 * يرجّع المبلغ المُقيَّد (صفر لو الطرف مش متعرّف في القوائم).
 */
export function creditPartyOverpay(params: {
  partyKind: "customer" | "supplier";
  party: { id?: string; name: string };
  amount: number;
  channel?: "cash" | "bank";
  statement?: string;
  date?: string;
  /** تسوية/ردّ فائض سُجّل قبل كده */
  reverse?: boolean;
}): number {
  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) return 0;
  if (!params.party.id) return 0;
  const signed = params.reverse ? -amount : amount;
  if (params.partyKind === "supplier") {
    createSupplierAdvanceJournal({
      supplier: { id: params.party.id, name: params.party.name },
      amount,
      payFrom: params.channel || "cash",
      date: params.date,
      statement: params.statement,
      reverse: params.reverse,
    });
    adjustSupplierWallet(params.party.id, signed);
    return amount;
  }
  createCustomerAdvanceJournal({
    customer: { id: params.party.id, name: params.party.name },
    amount,
    payTo: params.channel || "cash",
    date: params.date,
    statement: params.statement,
    reverse: params.reverse,
  });
  adjustCustomerWallet(params.party.id, signed);
  return amount;
}

export function applyStandaloneCustomerPayment(params: {
  customer: { id: string; name: string };
  amount: number;
  payTo?: "cash" | "bank";
  reference?: string;
  statement?: string;
  date?: string;
  /** "ignore" يقصّ المبلغ على المستحق ولا يضيف للمحفظة (افتراضي wallet) */
  overpayment?: OverpaymentChoice;
}): PartyPaymentResult {
  const requested = Math.max(0, Math.round(params.amount));
  if (requested <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  const due = outstandingTotalForParty("sales", params.customer.id, params.customer.name);
  const choice = params.overpayment || "wallet";
  const { applied, overpay } = splitPayment(requested, due);
  const credit = choice === "ignore" ? 0 : overpay;
  if (applied <= 0 && credit <= 0) {
    if (choice === "ignore") {
      return { appliedToInvoices: 0, walletCredit: 0, recorded: 0 };
    }
    throw new Error("لا يوجد مستحق على هذا العميل");
  }

  if (applied > 0) {
    createCustomerReceiptJournal({
      customer: params.customer,
      amount: applied,
      payTo: params.payTo || "cash",
      reference: params.reference,
      date: params.date,
      statement: params.statement || `تحصيل من ${params.customer.name}`,
    });
  }
  if (credit > 0) {
    createCustomerAdvanceJournal({
      customer: params.customer,
      amount: credit,
      payTo: params.payTo || "cash",
      date: params.date,
      statement: `فائض تحصيل من ${params.customer.name}`,
    });
    adjustCustomerWallet(params.customer.id, credit);
  }
  const left = settleOutstanding("sales", params.customer.id, params.customer.name, applied);
  if (left > 0.001) adjustCustomerWallet(params.customer.id, left);
  return {
    appliedToInvoices: applied - left,
    walletCredit: credit + Math.max(0, left),
    recorded: applied + credit,
  };
}

/** سداد مستقل لمورد — مرآة تحصيل العميل، والفائض يبقى رصيداً مقدّماً عنده */
export function applyStandaloneSupplierPayment(params: {
  supplier: { id: string; name: string };
  amount: number;
  payFrom?: "cash" | "bank";
  reference?: string;
  statement?: string;
  date?: string;
  overpayment?: OverpaymentChoice;
}): PartyPaymentResult {
  const requested = Math.max(0, Math.round(params.amount));
  if (requested <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  const due = outstandingTotalForParty("purchase", params.supplier.id, params.supplier.name);
  const choice = params.overpayment || "wallet";
  const { applied, overpay } = splitPayment(requested, due);
  const credit = choice === "ignore" ? 0 : overpay;
  if (applied <= 0 && credit <= 0) {
    if (choice === "ignore") {
      return { appliedToInvoices: 0, walletCredit: 0, recorded: 0 };
    }
    throw new Error("لا يوجد مستحق لهذا المورد");
  }

  if (applied > 0) {
    createSupplierPaymentJournal({
      supplier: params.supplier,
      amount: applied,
      payFrom: params.payFrom || "cash",
      reference: params.reference,
      date: params.date,
      statement: params.statement || `سداد لـ ${params.supplier.name}`,
    });
  }
  if (credit > 0) {
    createSupplierAdvanceJournal({
      supplier: params.supplier,
      amount: credit,
      payFrom: params.payFrom || "cash",
      date: params.date,
      statement: `فائض سداد لـ ${params.supplier.name}`,
    });
    adjustSupplierWallet(params.supplier.id, credit);
  }
  const left = settleOutstanding("purchase", params.supplier.id, params.supplier.name, applied);
  if (left > 0.001) adjustSupplierWallet(params.supplier.id, left);
  return {
    appliedToInvoices: applied - left,
    walletCredit: credit + Math.max(0, left),
    recorded: applied + credit,
  };
}
