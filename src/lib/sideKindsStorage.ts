import { markSystemDataActive } from "@/lib/systemDataBackup";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_side_kinds_v1";

/** نوع جانبين للبيع الفردي: الاسم الأول = الرصيد أ، الثاني = الرصيد ب */
export type SideKind = {
  id: string;
  labelA: string;
  labelB: string;
};

export const DEFAULT_SIDE_KINDS: SideKind[] = [
  { id: "left_right", labelA: "يمين", labelB: "شمال" },
  { id: "front_back", labelA: "أمامي", labelB: "خلفي" },
];

function normalize(row: Partial<SideKind>): SideKind | null {
  const id = String(row.id || "").trim();
  const labelA = String(row.labelA || "").trim();
  const labelB = String(row.labelB || "").trim();
  if (!id || !labelA || !labelB) return null;
  return { id, labelA, labelB };
}

export function loadSideKinds(): SideKind[] {
  const byId = new Map<string, SideKind>();
  for (const row of DEFAULT_SIDE_KINDS) byId.set(row.id, { ...row });
  try {
    const raw = readBusinessRaw(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SideKind>[];
      if (Array.isArray(parsed)) {
        for (const row of parsed) {
          const kind = normalize(row);
          if (kind) byId.set(kind.id, kind);
        }
      }
    }
  } catch {
    /* defaults stay */
  }
  const defaults = DEFAULT_SIDE_KINDS.map((row) => byId.get(row.id)!);
  const custom = [...byId.values()].filter((row) => !DEFAULT_SIDE_KINDS.some((d) => d.id === row.id));
  return [...defaults, ...custom];
}

export function saveSideKinds(rows: SideKind[]) {
  const clean = rows.map(normalize).filter((row): row is SideKind => !!row);
  if (clean.length) markSystemDataActive();
  void writeBusinessRaw(KEY, JSON.stringify(clean));
  try {
    window.dispatchEvent(new Event("erp-side-kinds-updated"));
  } catch {
    /* ignore */
  }
}

export function sideKindTitle(kind: Pick<SideKind, "labelA" | "labelB">): string {
  return `${kind.labelA} و ${kind.labelB}`;
}

export function sideLabels(kind?: string | null): { a: string; b: string; pair: string } {
  const rows = loadSideKinds();
  const hit = (kind && rows.find((row) => row.id === kind)) || rows[0] || DEFAULT_SIDE_KINDS[0];
  return {
    a: hit.labelA,
    b: hit.labelB,
    pair: `جوز (${hit.labelA}+${hit.labelB})`,
  };
}

export function sideKeyLabel(kind: string | undefined, key: "a" | "b" | "pair"): string {
  return sideLabels(kind)[key];
}

export function newSideKindId(): string {
  return `SK-${Date.now().toString(36)}`;
}
