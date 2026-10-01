/**
 * قرار الفائض في الدفع — موحّد لكل الشاشات (بيع، شراء، تحصيل، سداد، شيكات، أقساط).
 * "wallet": الفائض يتسجّل رصيداً موجباً للطرف (محفظة/له فلوس) ويُستخدم في المستقبل.
 * "ignore": يتسجّل المبلغ المطابق للمستحق فقط والفائض يُهمَل.
 */
export type OverpaymentChoice = "wallet" | "ignore";

export type PaymentSplit = {
  /** المبلغ اللي بينزل على المستحق */
  applied: number;
  /** الفائض بعد تغطية المستحق */
  overpay: number;
  /** المبلغ اللي هيتسجّل فعلياً في القيد (applied أو applied + overpay) */
  recorded: number;
  hasOverpay: boolean;
};

const round = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** تقسيم مبلغ مدفوع على مستحق — بدون أي قرار، للعرض والحساب */
export function splitPayment(paid: number, due: number): { applied: number; overpay: number } {
  const p = Math.max(0, round(paid));
  const d = Math.max(0, round(due));
  const applied = round(Math.min(p, d));
  return { applied, overpay: round(Math.max(0, p - d)) };
}

/** تطبيق القرار على المبلغ المدفوع */
export function resolvePayment(paid: number, due: number, choice: OverpaymentChoice): PaymentSplit {
  const { applied, overpay } = splitPayment(paid, due);
  if (choice === "ignore") {
    return { applied, overpay: 0, recorded: applied, hasOverpay: overpay > 0.009 };
  }
  return { applied, overpay, recorded: round(applied + overpay), hasOverpay: overpay > 0.009 };
}

/** هل المبلغ أكبر من المستحق لدرجة تستدعي سؤال المستخدم؟ */
export function needsOverpaymentDecision(paid: number, due: number): boolean {
  return splitPayment(paid, due).overpay > 0.009;
}
