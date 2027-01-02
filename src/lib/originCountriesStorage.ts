import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_origin_countries_v2";

export type OriginCountry = {
  id: string;
  name: string;
  code?: string;
};

/** كل دول العالم — الاسم بالعربية + كود ISO للبحث بالإنجليزي */
export const WORLD_COUNTRIES: OriginCountry[] = [
  { id: "OC-AF", name: "أفغانستان", code: "AF" },
  { id: "OC-AL", name: "ألبانيا", code: "AL" },
  { id: "OC-DZ", name: "الجزائر", code: "DZ" },
  { id: "OC-AD", name: "أندورا", code: "AD" },
  { id: "OC-AO", name: "أنغولا", code: "AO" },
  { id: "OC-AG", name: "أنتيغوا وباربودا", code: "AG" },
  { id: "OC-AR", name: "الأرجنتين", code: "AR" },
  { id: "OC-AM", name: "أرمينيا", code: "AM" },
  { id: "OC-AU", name: "أستراليا", code: "AU" },
  { id: "OC-AT", name: "النمسا", code: "AT" },
  { id: "OC-AZ", name: "أذربيجان", code: "AZ" },
  { id: "OC-BS", name: "الباهاما", code: "BS" },
  { id: "OC-BH", name: "البحرين", code: "BH" },
  { id: "OC-BD", name: "بنغلاديش", code: "BD" },
  { id: "OC-BB", name: "باربادوس", code: "BB" },
  { id: "OC-BY", name: "روسيا البيضاء", code: "BY" },
  { id: "OC-BE", name: "بلجيكا", code: "BE" },
  { id: "OC-BZ", name: "بليز", code: "BZ" },
  { id: "OC-BJ", name: "بنين", code: "BJ" },
  { id: "OC-BT", name: "بوتان", code: "BT" },
  { id: "OC-BO", name: "بوليفيا", code: "BO" },
  { id: "OC-BA", name: "البوسنة والهرسك", code: "BA" },
  { id: "OC-BW", name: "بوتسوانا", code: "BW" },
  { id: "OC-BR", name: "البرازيل", code: "BR" },
  { id: "OC-BN", name: "بروناي", code: "BN" },
  { id: "OC-BG", name: "بلغاريا", code: "BG" },
  { id: "OC-BF", name: "بوركينا فاسو", code: "BF" },
  { id: "OC-BI", name: "بوروندي", code: "BI" },
  { id: "OC-CV", name: "الرأس الأخضر", code: "CV" },
  { id: "OC-KH", name: "كمبوديا", code: "KH" },
  { id: "OC-CM", name: "الكاميرون", code: "CM" },
  { id: "OC-CA", name: "كندا", code: "CA" },
  { id: "OC-CF", name: "جمهورية أفريقيا الوسطى", code: "CF" },
  { id: "OC-TD", name: "تشاد", code: "TD" },
  { id: "OC-CL", name: "تشيلي", code: "CL" },
  { id: "OC-CN", name: "الصين", code: "CN" },
  { id: "OC-CO", name: "كولومبيا", code: "CO" },
  { id: "OC-KM", name: "جزر القمر", code: "KM" },
  { id: "OC-CG", name: "الكونغو", code: "CG" },
  { id: "OC-CD", name: "جمهورية الكونغو الديمقراطية", code: "CD" },
  { id: "OC-CR", name: "كوستاريكا", code: "CR" },
  { id: "OC-CI", name: "ساحل العاج", code: "CI" },
  { id: "OC-HR", name: "كرواتيا", code: "HR" },
  { id: "OC-CU", name: "كوبا", code: "CU" },
  { id: "OC-CY", name: "قبرص", code: "CY" },
  { id: "OC-CZ", name: "التشيك", code: "CZ" },
  { id: "OC-DK", name: "الدنمارك", code: "DK" },
  { id: "OC-DJ", name: "جيبوتي", code: "DJ" },
  { id: "OC-DM", name: "دومينيكا", code: "DM" },
  { id: "OC-DO", name: "جمهورية الدومينيكان", code: "DO" },
  { id: "OC-EC", name: "الإكوادور", code: "EC" },
  { id: "OC-EG", name: "مصر", code: "EG" },
  { id: "OC-SV", name: "السلفادور", code: "SV" },
  { id: "OC-GQ", name: "غينيا الاستوائية", code: "GQ" },
  { id: "OC-ER", name: "إريتريا", code: "ER" },
  { id: "OC-EE", name: "إستونيا", code: "EE" },
  { id: "OC-SZ", name: "إسواتيني", code: "SZ" },
  { id: "OC-ET", name: "إثيوبيا", code: "ET" },
  { id: "OC-FJ", name: "فيجي", code: "FJ" },
  { id: "OC-FI", name: "فنلندا", code: "FI" },
  { id: "OC-FR", name: "فرنسا", code: "FR" },
  { id: "OC-GA", name: "الغابون", code: "GA" },
  { id: "OC-GM", name: "غامبيا", code: "GM" },
  { id: "OC-GE", name: "جورجيا", code: "GE" },
  { id: "OC-DE", name: "ألمانيا", code: "DE" },
  { id: "OC-GH", name: "غانا", code: "GH" },
  { id: "OC-GR", name: "اليونان", code: "GR" },
  { id: "OC-GD", name: "غرينادا", code: "GD" },
  { id: "OC-GT", name: "غواتيمالا", code: "GT" },
  { id: "OC-GN", name: "غينيا", code: "GN" },
  { id: "OC-GW", name: "غينيا بيساو", code: "GW" },
  { id: "OC-GY", name: "غيانا", code: "GY" },
  { id: "OC-HT", name: "هايتي", code: "HT" },
  { id: "OC-HN", name: "هندوراس", code: "HN" },
  { id: "OC-HU", name: "المجر", code: "HU" },
  { id: "OC-IS", name: "آيسلندا", code: "IS" },
  { id: "OC-IN", name: "الهند", code: "IN" },
  { id: "OC-ID", name: "إندونيسيا", code: "ID" },
  { id: "OC-IR", name: "إيران", code: "IR" },
  { id: "OC-IQ", name: "العراق", code: "IQ" },
  { id: "OC-IE", name: "أيرلندا", code: "IE" },
  { id: "OC-IT", name: "إيطاليا", code: "IT" },
  { id: "OC-JM", name: "جامايكا", code: "JM" },
  { id: "OC-JP", name: "اليابان", code: "JP" },
  { id: "OC-JO", name: "الأردن", code: "JO" },
  { id: "OC-KZ", name: "كازاخستان", code: "KZ" },
  { id: "OC-KE", name: "كينيا", code: "KE" },
  { id: "OC-KI", name: "كيريباتي", code: "KI" },
  { id: "OC-KP", name: "كوريا الشمالية", code: "KP" },
  { id: "OC-KR", name: "كوريا الجنوبية", code: "KR" },
  { id: "OC-KW", name: "الكويت", code: "KW" },
  { id: "OC-KG", name: "قيرغيزستان", code: "KG" },
  { id: "OC-LA", name: "لاوس", code: "LA" },
  { id: "OC-LV", name: "لاتفيا", code: "LV" },
  { id: "OC-LB", name: "لبنان", code: "LB" },
  { id: "OC-LS", name: "ليسوتو", code: "LS" },
  { id: "OC-LR", name: "ليبيريا", code: "LR" },
  { id: "OC-LY", name: "ليبيا", code: "LY" },
  { id: "OC-LI", name: "ليختنشتاين", code: "LI" },
  { id: "OC-LT", name: "ليتوانيا", code: "LT" },
  { id: "OC-LU", name: "لوكسمبورغ", code: "LU" },
  { id: "OC-MG", name: "مدغشقر", code: "MG" },
  { id: "OC-MW", name: "ملاوي", code: "MW" },
  { id: "OC-MY", name: "ماليزيا", code: "MY" },
  { id: "OC-MV", name: "المالديف", code: "MV" },
  { id: "OC-ML", name: "مالي", code: "ML" },
  { id: "OC-MT", name: "مالطا", code: "MT" },
  { id: "OC-MH", name: "جزر مارشال", code: "MH" },
  { id: "OC-MR", name: "موريتانيا", code: "MR" },
  { id: "OC-MU", name: "موريشيوس", code: "MU" },
  { id: "OC-MX", name: "المكسيك", code: "MX" },
  { id: "OC-FM", name: "ميكرونيزيا", code: "FM" },
  { id: "OC-MD", name: "مولدوفا", code: "MD" },
  { id: "OC-MC", name: "موناكو", code: "MC" },
  { id: "OC-MN", name: "منغوليا", code: "MN" },
  { id: "OC-ME", name: "الجبل الأسود", code: "ME" },
  { id: "OC-MA", name: "المغرب", code: "MA" },
  { id: "OC-MZ", name: "موزمبيق", code: "MZ" },
  { id: "OC-MM", name: "ميانمار", code: "MM" },
  { id: "OC-NA", name: "ناميبيا", code: "NA" },
  { id: "OC-NR", name: "ناورو", code: "NR" },
  { id: "OC-NP", name: "نيبال", code: "NP" },
  { id: "OC-NL", name: "هولندا", code: "NL" },
  { id: "OC-NZ", name: "نيوزيلندا", code: "NZ" },
  { id: "OC-NI", name: "نيكاراغوا", code: "NI" },
  { id: "OC-NE", name: "النيجر", code: "NE" },
  { id: "OC-NG", name: "نيجيريا", code: "NG" },
  { id: "OC-MK", name: "مقدونيا الشمالية", code: "MK" },
  { id: "OC-NO", name: "النرويج", code: "NO" },
  { id: "OC-OM", name: "عُمان", code: "OM" },
  { id: "OC-PK", name: "باكستان", code: "PK" },
  { id: "OC-PW", name: "بالاو", code: "PW" },
  { id: "OC-PS", name: "فلسطين", code: "PS" },
  { id: "OC-PA", name: "بنما", code: "PA" },
  { id: "OC-PG", name: "بابوا غينيا الجديدة", code: "PG" },
  { id: "OC-PY", name: "باراغواي", code: "PY" },
  { id: "OC-PE", name: "بيرو", code: "PE" },
  { id: "OC-PH", name: "الفلبين", code: "PH" },
  { id: "OC-PL", name: "بولندا", code: "PL" },
  { id: "OC-PT", name: "البرتغال", code: "PT" },
  { id: "OC-QA", name: "قطر", code: "QA" },
  { id: "OC-RO", name: "رومانيا", code: "RO" },
  { id: "OC-RU", name: "روسيا", code: "RU" },
  { id: "OC-RW", name: "رواندا", code: "RW" },
  { id: "OC-KN", name: "سانت كيتس ونيفيس", code: "KN" },
  { id: "OC-LC", name: "سانت لوسيا", code: "LC" },
  { id: "OC-VC", name: "سانت فنسنت والغرينادين", code: "VC" },
  { id: "OC-WS", name: "ساموا", code: "WS" },
  { id: "OC-SM", name: "سان مارينو", code: "SM" },
  { id: "OC-ST", name: "ساو تومي وبرينسيبي", code: "ST" },
  { id: "OC-SA", name: "السعودية", code: "SA" },
  { id: "OC-SN", name: "السنغال", code: "SN" },
  { id: "OC-RS", name: "صربيا", code: "RS" },
  { id: "OC-SC", name: "سيشل", code: "SC" },
  { id: "OC-SL", name: "سيراليون", code: "SL" },
  { id: "OC-SG", name: "سنغافورة", code: "SG" },
  { id: "OC-SK", name: "سلوفاكيا", code: "SK" },
  { id: "OC-SI", name: "سلوفينيا", code: "SI" },
  { id: "OC-SB", name: "جزر سليمان", code: "SB" },
  { id: "OC-SO", name: "الصومال", code: "SO" },
  { id: "OC-ZA", name: "جنوب أفريقيا", code: "ZA" },
  { id: "OC-SS", name: "جنوب السودان", code: "SS" },
  { id: "OC-ES", name: "إسبانيا", code: "ES" },
  { id: "OC-LK", name: "سريلانكا", code: "LK" },
  { id: "OC-SD", name: "السودان", code: "SD" },
  { id: "OC-SR", name: "سورينام", code: "SR" },
  { id: "OC-SE", name: "السويد", code: "SE" },
  { id: "OC-CH", name: "سويسرا", code: "CH" },
  { id: "OC-SY", name: "سوريا", code: "SY" },
  { id: "OC-TW", name: "تايوان", code: "TW" },
  { id: "OC-TJ", name: "طاجيكستان", code: "TJ" },
  { id: "OC-TZ", name: "تنزانيا", code: "TZ" },
  { id: "OC-TH", name: "تايلاند", code: "TH" },
  { id: "OC-TL", name: "تيمور الشرقية", code: "TL" },
  { id: "OC-TG", name: "توغو", code: "TG" },
  { id: "OC-TO", name: "تونغا", code: "TO" },
  { id: "OC-TT", name: "ترينيداد وتوباغو", code: "TT" },
  { id: "OC-TN", name: "تونس", code: "TN" },
  { id: "OC-TR", name: "تركيا", code: "TR" },
  { id: "OC-TM", name: "تركمانستان", code: "TM" },
  { id: "OC-TV", name: "توفالو", code: "TV" },
  { id: "OC-UG", name: "أوغندا", code: "UG" },
  { id: "OC-UA", name: "أوكرانيا", code: "UA" },
  { id: "OC-AE", name: "الإمارات", code: "AE" },
  { id: "OC-GB", name: "المملكة المتحدة", code: "GB" },
  { id: "OC-US", name: "الولايات المتحدة", code: "US" },
  { id: "OC-UY", name: "الأوروغواي", code: "UY" },
  { id: "OC-UZ", name: "أوزبكستان", code: "UZ" },
  { id: "OC-VU", name: "فانواتو", code: "VU" },
  { id: "OC-VA", name: "الفاتيكان", code: "VA" },
  { id: "OC-VE", name: "فنزويلا", code: "VE" },
  { id: "OC-VN", name: "فيتنام", code: "VN" },
  { id: "OC-YE", name: "اليمن", code: "YE" },
  { id: "OC-ZM", name: "زامبيا", code: "ZM" },
  { id: "OC-ZW", name: "زيمبابوي", code: "ZW" },
  { id: "OC-HK", name: "هونغ كونغ", code: "HK" },
  { id: "OC-MO", name: "ماكاو", code: "MO" },
  { id: "OC-XK", name: "كوسوفو", code: "XK" },
];

/** توافق مع الاستيرادات القديمة */
export const DEFAULT_ORIGIN_COUNTRIES = WORLD_COUNTRIES;

function sortAr(a: OriginCountry, b: OriginCountry) {
  return a.name.localeCompare(b.name, "ar");
}

const WORLD_NAME_SET = new Set(WORLD_COUNTRIES.map((c) => c.name));
const LEGACY_KEY = "erp_origin_countries_v1";
const DELETED_KEY = "erp_origin_countries_deleted_v1";
const MIGRATED_KEY = "erp_origin_countries_v1_migrated";

export function isWorldCountry(name: string): boolean {
  return WORLD_NAME_SET.has(name);
}

function loadDeletedCustomNames(): string[] {
  try {
    const raw = readBusinessRaw(DELETED_KEY);
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "string" && n.trim()) : [];
  } catch {
    return [];
  }
}

export function rememberDeletedOriginName(name: string) {
  const n = name.trim();
  if (!n || isWorldCountry(n)) return;
  const set = new Set(loadDeletedCustomNames());
  set.add(n);
  void writeBusinessRaw(DELETED_KEY, JSON.stringify([...set]));
}

export function forgetDeletedOriginName(name: string) {
  const n = name.trim();
  const next = loadDeletedCustomNames().filter((x) => x !== n);
  void writeBusinessRaw(DELETED_KEY, JSON.stringify(next));
}

function migrateLegacyOnce() {
  if (typeof localStorage === "undefined") return;
  if (localStorage.getItem(MIGRATED_KEY)) {
    localStorage.removeItem(LEGACY_KEY);
    return;
  }
  try {
    const legacy = readBusinessRaw(LEGACY_KEY);
    if (legacy) {
      const old = JSON.parse(legacy) as OriginCountry[];
      if (Array.isArray(old)) {
        const current = readBusinessRaw(KEY);
        const currentRows: OriginCountry[] = current ? JSON.parse(current) : [];
        const names = new Set((Array.isArray(currentRows) ? currentRows : []).map((c) => c.name));
        const deleted = new Set(loadDeletedCustomNames());
        const extras = old.filter(
          (c) => c?.name?.trim() && !isWorldCountry(c.name.trim()) && !names.has(c.name.trim()) && !deleted.has(c.name.trim())
        );
        if (extras.length) {
          void writeBusinessRaw(KEY, JSON.stringify([...(Array.isArray(currentRows) ? currentRows : []), ...extras]));
        }
      }
    }
  } catch {
    /* ignore */
  }
  localStorage.setItem(MIGRATED_KEY, "1");
  localStorage.removeItem(LEGACY_KEY);
}

function mergeWithWorld(extra: OriginCountry[] = []): OriginCountry[] {
  const byName = new Map<string, OriginCountry>();
  for (const c of WORLD_COUNTRIES) byName.set(c.name, c);
  for (const c of extra) {
    if (!c?.name?.trim()) continue;
    const name = c.name.trim();
    // لا تستبدل دول العالم ببيانات ناقصة — أضف فقط المخصص أو حدّث الكود
    if (byName.has(name) && isWorldCountry(name)) {
      const base = byName.get(name)!;
      byName.set(name, { ...base, code: c.code || base.code });
    } else {
      byName.set(name, {
        id: c.id || originId(),
        name,
        code: c.code,
      });
    }
  }
  return Array.from(byName.values()).sort(sortAr);
}

/** يقرأ الإضافات المخصصة فقط من التخزين */
function loadCustomExtras(): OriginCountry[] {
  migrateLegacyOnce();
  const deleted = new Set(loadDeletedCustomNames());
  const extras: OriginCountry[] = [];
  try {
    const raw = readBusinessRaw(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as OriginCountry[];
      if (Array.isArray(parsed)) {
        for (const c of parsed) {
          const name = c?.name?.trim();
          if (name && !isWorldCountry(name) && !deleted.has(name)) {
            extras.push({
              id: c.id || originId(),
              name,
              code: c.code,
            });
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return extras;
}

/**
 * دائماً تُرجع كل دول العالم + أي إضافات مخصصة.
 * لا تعتمد على تعطيل الـ seed — دول المنشأ مرجع ثابت.
 */
export function loadOriginCountries(_fallback: OriginCountry[] = WORLD_COUNTRIES): OriginCountry[] {
  return mergeWithWorld(loadCustomExtras());
}

/** يثبّت كل الدول في localStorage فوراً — من غير كتابة لو القيمة نفسها */
export function ensureWorldCountriesPersisted(): OriginCountry[] {
  const all = mergeWithWorld(loadCustomExtras());
  const next = JSON.stringify(all);
  if (readBusinessRaw(KEY) !== next) {
    void writeBusinessRaw(KEY, next);
    markSystemDataActive();
  }
  return all;
}

export function saveOriginCountries(rows: OriginCountry[]) {
  // احفظ مع ضمان بقاء كل دول العالم
  const all = mergeWithWorld(rows);
  if (all.length > 0) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(all));
}

export function originId(): string {
  return `OC-${Date.now().toString(36)}`;
}

/** خيارات للـ SearchableSelect — value = اسم البلد */
export function originCountrySelectOptions(includeEmpty = true): {
  value: string;
  label: string;
  hint?: string;
}[] {
  const countries = ensureWorldCountriesPersisted();
  const opts = countries.map((c) => ({
    value: c.name,
    label: c.name,
    hint: c.code ? `${c.code}` : undefined,
  }));
  if (!includeEmpty) return opts;
  return [{ value: "", label: "— بدون تحديد —" }, ...opts];
}
