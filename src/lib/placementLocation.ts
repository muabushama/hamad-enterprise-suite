import { SIDE_LOCATION_LABEL } from "@/lib/warehouses";

/** هل القيمة تشير لتخزين على «جانب» (بدون رف/عمود)؟ */
export function isSideStorageMarker(v?: string): boolean {
  const t = (v || "").trim();
  return t === SIDE_LOCATION_LABEL || t === "SIDE" || t.toLowerCase() === "side";
}

/** موقع استلام مؤقت من فاتورة شراء — لسه محتاج تسكين */
export function isUnplacedLocation(bayName?: string, shelfName?: string): boolean {
  const incomplete = (v?: string) => {
    const t = (v || "").trim();
    // «شرطة» = بانتظار تسكين مسؤول المخزن
    return !t || t === "غير محدد" || t === "شرطة";
  };
  if (incomplete(bayName)) return true;
  // مخزّن على جانب = مسكّن (الرف = «جانب»)
  if (isSideStorageMarker(shelfName)) return false;
  return incomplete(shelfName);
}
