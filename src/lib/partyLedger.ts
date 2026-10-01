import {
  getJournalEntries,
  isSeedJournalId,
  referenceTypeLabels,
  type JournalEntry,
  type PartyType,
} from "@/lib/journalEntries";
import { loadAccountingGovernance } from "@/lib/accountingGovernance";

export type LedgerRow = {
  id: string;
  date: string;
  reference: string;
  refType: string;
  refLabel: string;
  statement: string;
  debit: number;
  credit: number;
  balance: number;
};

function partyAccountCode(partyType: PartyType): string {
  const map = loadAccountingGovernance().operationMap;
  return partyType === "customer" ? map.customers : map.suppliers;
}

function sortByDate(a: JournalEntry, b: JournalEntry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.createdAt || "") < (b.createdAt || "") ? -1 : 1;
}

/**
 * يبني دفتر أستاذ الطرف (عميل/مورد) من القيود الموسومة.
 * طبيعة العميل مدينة (الرصيد = افتتاحي + مدين − دائن)،
 * طبيعة المورد دائنة (الرصيد = افتتاحي + دائن − مدين).
 */
export function buildPartyLedger(
  partyType: PartyType,
  partyId: string,
  opening: number
): { rows: LedgerRow[]; closing: number } {
  const code = partyAccountCode(partyType);
  const debitNature = partyType === "customer";
  const entries = getJournalEntries()
    .filter(
      (e) =>
        e.status === "posted" &&
        e.partyType === partyType &&
        e.partyId === partyId &&
        !isSeedJournalId(e.id),
    )
    .sort(sortByDate);

  let balance = opening;
  const rows: LedgerRow[] = [];
  for (const e of entries) {
    let debit = 0;
    let credit = 0;
    for (const l of e.lines) {
      if (l.accountCode === code || l.accountCode.startsWith(code)) {
        debit += l.debit || 0;
        credit += l.credit || 0;
      }
    }
    if (debit === 0 && credit === 0) continue;
    balance += debitNature ? debit - credit : credit - debit;
    const statement =
      e.lines.find((l) => (l.accountCode === code || l.accountCode.startsWith(code)) && l.description)?.description ||
      e.description ||
      "";
    rows.push({
      id: e.id,
      date: e.date,
      reference: e.reference,
      refType: e.referenceType,
      refLabel: referenceTypeLabels[e.referenceType] || e.referenceType,
      statement,
      debit,
      credit,
      balance,
    });
  }
  return { rows, closing: balance };
}

export function partyLiveBalance(partyType: PartyType, partyId: string, opening: number): number {
  return buildPartyLedger(partyType, partyId, opening).closing;
}

/** رصيد العميل الحي بعد اعتبار الافتتاحي الموجب ليه */
export function customerLiveAr(partyId: string, openingDisplay: number): number {
  return partyLiveBalance("customer", partyId, -openingDisplay);
}
