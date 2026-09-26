import { adjustCustomerWallet } from "@/lib/customersStorage";
import { createCustomerReceiptJournal } from "@/lib/journalEntries";
import { applyInvoicePayment, outstandingInvoicesForParty } from "@/lib/invoiceOutstanding";

export function applyStandaloneCustomerPayment(params: {
  customer: { id: string; name: string };
  amount: number;
  payTo?: "cash" | "bank";
  reference?: string;
  statement?: string;
  date?: string;
}) {
  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) throw new Error("أدخل مبلغاً صحيحاً");
  createCustomerReceiptJournal({
    customer: params.customer,
    amount,
    payTo: params.payTo || "cash",
    reference: params.reference,
    date: params.date,
    statement: params.statement || `تحصيل من ${params.customer.name}`,
  });
  let left = amount;
  const outstanding = outstandingInvoicesForParty("sales", params.customer.id, params.customer.name);
  for (const inv of outstanding) {
    if (left <= 0) break;
    const take = Math.min(left, Math.round(inv.remaining));
    if (take <= 0) continue;
    applyInvoicePayment("sales", inv.id, take);
    left -= take;
  }
  if (left > 0.001) {
    adjustCustomerWallet(params.customer.id, left);
  }
  return { appliedToInvoices: amount - left, walletCredit: Math.max(0, left) };
}
