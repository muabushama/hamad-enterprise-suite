import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_serials_v1";

export type SerialRow = {
  id: string;
  chassisNo: string;
  motorNo: string;
  batteryExpiry: string;
  product: string;
  category: string;
  warehouse: string;
  status: string;
  customer: string;
  soldDate: string;
  /** تاريخ إدخال السجل للفلترة */
  entryDate: string;
};

/** بيانات تجريبية قديمة — لا تُحمَّل تلقائياً، تُستثنى إن وُجدت محفوظة */
export const DEFAULT_SERIALS: SerialRow[] = [
  { id: "SN-001", chassisNo: "YD-T9-2026-00001", motorNo: "MOT-58921", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "in_stock", customer: "", soldDate: "", entryDate: "2026-01-10" },
  { id: "SN-002", chassisNo: "YD-T9-2026-00002", motorNo: "MOT-58922", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن المحل الرئيسي", status: "sold", customer: "أحمد محمد", soldDate: "2026-03-15", entryDate: "2026-01-12" },
  { id: "SN-003", chassisNo: "JP-TRK-2026-00001", motorNo: "MOT-74521", batteryExpiry: "", product: "تروسيكل Jinpeng", category: "تروسيكل", warehouse: "مخزن المكتب", status: "in_stock", customer: "", soldDate: "", entryDate: "2026-02-01" },
  { id: "SN-004", chassisNo: "GT-BK-2026-00001", motorNo: "", batteryExpiry: "", product: "دراجة Giant Escape", category: "دراجة هوائية", warehouse: "مخزن المحل الرئيسي", status: "reserved", customer: "خالد إبراهيم", soldDate: "", entryDate: "2026-02-20" },
  { id: "SN-005", chassisNo: "YD-T9-2026-00003", motorNo: "MOT-58923", batteryExpiry: "2028-01-15", product: "اسكوتر Yadea T9", category: "اسكوتر كهربائي", warehouse: "مخزن الفرع - الإسكندرية", status: "maintenance", customer: "سامي حسن", soldDate: "2026-01-20", entryDate: "2026-03-01" },
  { id: "SN-006", chassisNo: "YD-G5-2026-00001", motorNo: "MOT-63101", batteryExpiry: "2028-06-01", product: "اسكوتر Yadea G5", category: "اسكوتر كهربائي", warehouse: "مخزن المكتب", status: "assembly", customer: "", soldDate: "", entryDate: "2026-03-10" },
];

const SEED_SERIAL_IDS = new Set(DEFAULT_SERIALS.map((r) => r.id));
const SEED_CHASSIS = new Set(DEFAULT_SERIALS.map((r) => r.chassisNo.toLowerCase()));

function isSeedSerial(r: SerialRow): boolean {
  const chassis = String(r.chassisNo || "").trim().toLowerCase();
  if (SEED_SERIAL_IDS.has(r.id)) return true;
  if (chassis && SEED_CHASSIS.has(chassis)) return true;
  // أسماء المنتجات التجريبية المعروفة
  const product = String(r.product || "").trim();
  if (/Yadea|Jinpeng|Giant Escape/i.test(product)) return true;
  return false;
}

function normalizeRow(r: SerialRow): SerialRow {
  return {
    ...r,
    entryDate: r.entryDate || r.soldDate || "2026-01-01",
  };
}

/** يزيل الأرقام التسلسلية التجريبية ويحفظ النتيجة */
export function purgeSeedSerials(): number {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) {
      void writeBusinessRaw(KEY, "[]");
      return DEFAULT_SERIALS.length;
    }
    const parsed = JSON.parse(raw) as SerialRow[];
    if (!Array.isArray(parsed)) {
      void writeBusinessRaw(KEY, "[]");
      return DEFAULT_SERIALS.length;
    }
    const cleaned = parsed.filter((r) => !isSeedSerial(r)).map(normalizeRow);
    const removed = parsed.length - cleaned.length;
    void writeBusinessRaw(KEY, JSON.stringify(cleaned));
    return removed;
  } catch {
    void writeBusinessRaw(KEY, "[]");
    return DEFAULT_SERIALS.length;
  }
}

export function loadSerials(): SerialRow[] {
  try {
    // أول تحميل بعد التحديث: امسح التجريبية من التخزين إن وُجدت
    if (localStorage.getItem("erp_serials_seed_purged_v1") !== "1") {
      purgeSeedSerials();
      localStorage.setItem("erp_serials_seed_purged_v1", "1");
    }

    const raw = readBusinessRaw(KEY);
    if (!raw) {
      // لا نرجع بيانات تجريبية أبداً تلقائياً
      void writeBusinessRaw(KEY, "[]");
      return [];
    }
    const p = JSON.parse(raw) as SerialRow[];
    if (!Array.isArray(p)) return [];
    const cleaned = p.filter((r) => !isSeedSerial(r)).map(normalizeRow);
    if (cleaned.length !== p.length) {
      void writeBusinessRaw(KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveSerials(rows: SerialRow[]) {
  const cleaned = rows.filter((r) => !isSeedSerial(r));
  if (cleaned.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(cleaned));
}

/** للتوافق مع الاستيرادات القديمة — لم يعد يُستخدم كـ fallback */
export function getSeedSerialsForRestore(): SerialRow[] {
  if (isSeedDataDisabled()) return [];
  return DEFAULT_SERIALS.map(normalizeRow);
}
