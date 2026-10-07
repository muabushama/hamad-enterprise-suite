/**
 * عرض أرصدة الأطراف: الرقم دايماً موجب، والاتجاه بيتقال بالكلمة واللون.
 * أحمر «عليه» = الطرف مدين لنا، أخضر «له» = إحنا مدينين له.
 * مفيش رصيد بالسالب في أي شاشة.
 */
export type PartyBalanceTone = "danger" | "success" | "neutral";

export type PartyBalanceView = {
  /** القيمة المطلقة — للعرض */
  amount: number;
  /** "عليه" | "له" | "—" */
  label: string;
  tone: PartyBalanceTone;
  /** كلاس النص الجاهز للاستخدام */
  className: string;
  /** "1,200 ج.م عليه" */
  text: string;
};

const TONE_CLASS: Record<PartyBalanceTone, string> = {
  danger: "text-destructive font-semibold",
  success: "text-success font-semibold",
  neutral: "text-muted-foreground",
};

const round = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * @param balance رصيد موجّه: الموجب يعني «عليه» (الطرف مدين لنا)
 *   — لحساب المورد مرّر الرصيد بعد تحويله لنفس الاتجاه.
 */
export function partyBalanceView(balance: number, currency = "ج.م"): PartyBalanceView {
  const value = round(balance);
  const amount = Math.abs(value);
  const money = `${amount.toLocaleString("ar-EG")}${currency ? ` ${currency}` : ""}`;
  if (amount < 0.01) {
    return { amount: 0, label: "—", tone: "neutral", className: TONE_CLASS.neutral, text: money };
  }
  if (value > 0) {
    return { amount, label: "عليه", tone: "danger", className: TONE_CLASS.danger, text: `${money} عليه` };
  }
  return { amount, label: "له", tone: "success", className: TONE_CLASS.success, text: `${money} له` };
}

/** رصيد المورد: الموجب في دفتره يعني مستحق له — نقلبه لاتجاه العرض الموحّد */
export function supplierBalanceView(supplierBalance: number, currency = "ج.م"): PartyBalanceView {
  return partyBalanceView(-supplierBalance, currency);
}

/** ربط شارة فاتورة الشراء: له = دائن المورد، عليه = مدين المورد */
export function supplierInvoiceAccountDisplay(live: number) {
  const value = Math.round((Number(live) || 0) * 100) / 100;
  return {
    owedToCustomer: Math.max(0, value),
    owedByCustomer: Math.max(0, -value),
  };
}

/** الافتتاحي كما يدخله المستخدم: الموجب = له (دائن) */
export function openingBalanceView(opening: number, currency = "ج.م"): PartyBalanceView {
  return partyBalanceView(-opening, currency);
}
