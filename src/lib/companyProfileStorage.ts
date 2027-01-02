import { APP_LOGO_SRC, freshLogoUrl } from "@/lib/branding";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_company_profile_v1";

export type CompanyProfile = {
  nameAr: string;
  nameEn: string;
  phone: string;
  email: string;
  address: string;
  taxNumber?: string;
  logoUrl?: string;
};

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  nameAr: "أبناء محمد التمنه",
  nameEn: "Abnaa Mohamed El-Temna",
  phone: "01012345678",
  email: "info@temna.com",
  address: "القاهرة - مدينة نصر",
  logoUrl: APP_LOGO_SRC,
};

export function loadCompanyProfile(): CompanyProfile {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return { ...DEFAULT_COMPANY_PROFILE };
    const p = JSON.parse(raw) as Partial<CompanyProfile>;
    return { ...DEFAULT_COMPANY_PROFILE, ...p, logoUrl: freshLogoUrl(p.logoUrl) };
  } catch {
    return { ...DEFAULT_COMPANY_PROFILE };
  }
}

export function saveCompanyProfile(profile: CompanyProfile) {
  void writeBusinessRaw(KEY, JSON.stringify(profile));
}
