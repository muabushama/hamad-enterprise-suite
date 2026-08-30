import type { Bin } from "@/lib/slotting/layoutStorage";
import { productOrientations, volumeMm3, type Orientation3 } from "@/lib/slotting/geometry";

export type FitCandidate = {
  orientation: Orientation3;
  fits: boolean;
  leftoverMm3: number;
};

export function itemFitsBin(
  item: { lengthMm: number; widthMm: number; heightMm: number; keepUpright?: boolean },
  bin: Bin,
  usedMm3 = 0
): FitCandidate[] {
  const orients = productOrientations(item, item.keepUpright);
  return orients.map((orientation) => {
    const fitsDims =
      orientation.l <= bin.lengthMm &&
      orientation.w <= bin.widthMm &&
      orientation.h <= bin.heightMm;
    const vol = volumeMm3(orientation.l, orientation.w, orientation.h);
    const leftover = (bin.maxVolumeMm3 || volumeMm3(bin.lengthMm, bin.widthMm, bin.heightMm)) - usedMm3 - vol;
    return { orientation, fits: fitsDims && leftover >= 0, leftoverMm3: leftover };
  });
}

export function bestFit(item: { lengthMm: number; widthMm: number; heightMm: number; keepUpright?: boolean }, bin: Bin, usedMm3 = 0): FitCandidate | null {
  const ok = itemFitsBin(item, bin, usedMm3).filter((c) => c.fits);
  if (!ok.length) return null;
  ok.sort((a, b) => a.leftoverMm3 - b.leftoverMm3);
  return ok[0];
}
