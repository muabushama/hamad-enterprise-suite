export type Box3 = { x: number; y: number; z: number; l: number; w: number; h: number };

export type Orientation3 = {
  code: string;
  l: number;
  w: number;
  h: number;
};

const DEFS: Array<{ code: string; pick: (l: number, w: number, h: number) => [number, number, number] }> = [
  { code: "LWH", pick: (l, w, h) => [l, w, h] },
  { code: "LHW", pick: (l, w, h) => [l, h, w] },
  { code: "WLH", pick: (l, w, h) => [w, l, h] },
  { code: "WHL", pick: (l, w, h) => [w, h, l] },
  { code: "HLW", pick: (l, w, h) => [h, l, w] },
  { code: "HWL", pick: (l, w, h) => [h, w, l] },
];

export function productOrientations(dims: { lengthMm: number; widthMm: number; heightMm: number }, keepUpright = false): Orientation3[] {
  const all = DEFS.map((d) => {
    const [l, w, h] = d.pick(dims.lengthMm, dims.widthMm, dims.heightMm);
    return { code: d.code, l, w, h };
  });
  const list = keepUpright ? all.filter((o) => o.code === "LWH" || o.code === "WLH") : all;
  const seen = new Set<string>();
  const unique: Orientation3[] = [];
  for (const o of list) {
    const key = `${o.l}x${o.w}x${o.h}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(o);
  }
  return unique.length ? unique : [all[0]];
}

export function boxesOverlap(a: Box3, b: Box3): boolean {
  return (
    a.x < b.x + b.l &&
    b.x < a.x + a.l &&
    a.y < b.y + b.w &&
    b.y < a.y + a.w &&
    a.z < b.z + b.h &&
    b.z < a.z + a.h
  );
}

export function volumeMm3(l: number, w: number, h: number): number {
  return Math.max(0, l) * Math.max(0, w) * Math.max(0, h);
}

export function freeVolumeInBin(bin: { lengthMm: number; widthMm: number; heightMm: number; maxVolumeMm3?: number }, usedMm3: number): number {
  const cap = bin.maxVolumeMm3 || volumeMm3(bin.lengthMm, bin.widthMm, bin.heightMm);
  return Math.max(0, cap - usedMm3);
}
