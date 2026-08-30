import type { WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { allBins } from "@/lib/slotting/layoutStorage";

type Cell = { x: number; y: number; walkable: boolean };

function grid(layout: WarehouseLayout, cellMm = 500): { cells: Cell[][]; cellMm: number; cols: number; rows: number } {
  const cols = Math.max(1, Math.ceil(layout.lengthMm / cellMm));
  const rows = Math.max(1, Math.ceil(layout.widthMm / cellMm));
  const blocked = new Set<string>();
  for (const rack of layout.racks) {
    const x0 = Math.floor(rack.x / cellMm);
    const y0 = Math.floor(rack.y / cellMm);
    const x1 = Math.floor((rack.x + rack.lengthMm) / cellMm);
    const y1 = Math.floor((rack.y + rack.widthMm) / cellMm);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) blocked.add(`${x},${y}`);
  }
  for (const ob of layout.obstacles) {
    const x0 = Math.floor(ob.x / cellMm);
    const y0 = Math.floor(ob.y / cellMm);
    const x1 = Math.floor((ob.x + ob.lengthMm) / cellMm);
    const y1 = Math.floor((ob.y + ob.widthMm) / cellMm);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) blocked.add(`${x},${y}`);
  }
  const cells: Cell[][] = [];
  for (let y = 0; y < rows; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < cols; x++) {
      row.push({ x, y, walkable: !blocked.has(`${x},${y}`) });
    }
    cells.push(row);
  }
  return { cells, cellMm, cols, rows };
}

function toCell(mm: number, cellMm: number, max: number): number {
  return Math.max(0, Math.min(max - 1, Math.floor(mm / cellMm)));
}

export type PickPath = {
  distanceMm: number;
  points: { x: number; y: number }[];
};

export function calculatePickPath(layout: WarehouseLayout, fromBinId: string, toBinId: string): PickPath {
  const bins = allBins(layout);
  const from = bins.find((b) => b.id === fromBinId) || bins[0];
  const to = bins.find((b) => b.id === toBinId);
  if (!from || !to) return { distanceMm: 0, points: [] };
  const { cells, cellMm, cols, rows } = grid(layout);
  const sx = toCell(from.x, cellMm, cols);
  const sy = toCell(from.y, cellMm, rows);
  const tx = toCell(to.x, cellMm, cols);
  const ty = toCell(to.y, cellMm, rows);
  const start = { x: sx, y: sy };
  const goal = { x: tx, y: ty };
  const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
  const open: { x: number; y: number; g: number; f: number }[] = [{ ...start, g: 0, f: Math.abs(tx - sx) + Math.abs(ty - sy) }];
  const came = new Map<string, string>();
  const gScore = new Map<string, number>([[key(start), 0]]);
  const seen = new Set<string>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (open.length) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift()!;
    if (cur.x === goal.x && cur.y === goal.y) {
      const points: { x: number; y: number }[] = [];
      let k = key(cur);
      while (k) {
        const [x, y] = k.split(",").map(Number);
        points.push({ x: x * cellMm, y: y * cellMm });
        k = came.get(k) || "";
      }
      points.reverse();
      let dist = 0;
      for (let i = 1; i < points.length; i++) dist += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      return { distanceMm: dist, points };
    }
    const ck = key(cur);
    if (seen.has(ck)) continue;
    seen.add(ck);
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const walkable = cells[ny][nx].walkable || (nx === goal.x && ny === goal.y) || (nx === start.x && ny === start.y);
      if (!walkable) continue;
      const nk = `${nx},${ny}`;
      const g = (gScore.get(ck) || 0) + cellMm;
      if (g < (gScore.get(nk) ?? Infinity)) {
        came.set(nk, ck);
        gScore.set(nk, g);
        open.push({ x: nx, y: ny, g, f: g + (Math.abs(tx - nx) + Math.abs(ty - ny)) * cellMm });
      }
    }
  }
  return {
    distanceMm: Math.hypot(to.x - from.x, to.y - from.y),
    points: [
      { x: from.x, y: from.y },
      { x: to.x, y: to.y },
    ],
  };
}

export function shortestPickTour(layout: WarehouseLayout, binIds: string[]): PickPath {
  if (binIds.length < 2) return { distanceMm: 0, points: [] };
  let total = 0;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < binIds.length - 1; i++) {
    const seg = calculatePickPath(layout, binIds[i], binIds[i + 1]);
    total += seg.distanceMm;
    points.push(...seg.points);
  }
  return { distanceMm: total, points };
}
