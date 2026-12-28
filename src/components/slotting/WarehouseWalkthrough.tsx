import { Suspense, useEffect, useMemo, useRef, useState, type MutableRefObject, type TouchEvent } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WebGlCanvasGuard } from "@/components/container3d/WebGlCanvasGuard";
import { WarehouseScene } from "@/components/slotting/WarehouseViewer3D";
import { describeBinLocation, occupiedBinIds } from "@/lib/slotting/locationLabels";
import { allBins, type PlannedPlacement, type ProductLocation, type WarehouseLayout } from "@/lib/slotting/layoutStorage";
import { EYE_HEIGHT_M, aimedBin, buildColliders, findSpawn, moveWithCollision } from "@/lib/slotting/walkPhysics";

const M = 1000;
const WALK_SPEED = 1.6;
const RUN_SPEED = 3.4;
const LABEL_RADIUS_M = 3;

type Item = { name: string; sku: string; qty: number };

type Props = {
  layout: WarehouseLayout;
  locations: ProductLocation[];
  placements?: PlannedPlacement[];
  floors: WarehouseLayout[];
  onFloorChange: (layoutId: string) => void;
  onClose: () => void;
};

type Input = {
  keys: Set<string>;
  /** اتجاه الحركة من عصاية الموبايل: x يمين، y لقدام */
  stick: { x: number; y: number };
  yaw: number;
  pitch: number;
};

function Player({
  layout,
  input,
  occupied,
  onNear,
  onAim,
}: {
  layout: WarehouseLayout;
  input: MutableRefObject<Input>;
  occupied: Set<string>;
  onNear: (binIds: string[]) => void;
  onAim: (binId: string | null) => void;
}) {
  const camera = useThree((s) => s.camera);
  const colliders = useMemo(() => buildColliders(layout), [layout]);
  const pos = useRef({ x: 0, z: 0 });
  const tick = useRef(0);
  const occBins = useMemo(() => allBins(layout).filter((b) => occupied.has(b.id)), [layout, occupied]);

  useEffect(() => {
    const s = findSpawn(layout, colliders);
    pos.current = { x: s.x, z: s.z };
    input.current.yaw = s.yaw;
    input.current.pitch = 0;
    camera.rotation.order = "YXZ";
  }, [layout, colliders, camera, input]);

  useFrame((_, dt) => {
    const inp = input.current;
    const k = inp.keys;
    let fwd = inp.stick.y;
    let side = inp.stick.x;
    if (k.has("KeyW") || k.has("ArrowUp")) fwd += 1;
    if (k.has("KeyS") || k.has("ArrowDown")) fwd -= 1;
    if (k.has("KeyD")) side += 1;
    if (k.has("KeyA")) side -= 1;
    if (k.has("ArrowLeft")) inp.yaw += 1.8 * dt;
    if (k.has("ArrowRight")) inp.yaw -= 1.8 * dt;
    const len = Math.hypot(fwd, side);
    if (len > 0.01) {
      const speed = (k.has("ShiftLeft") || k.has("ShiftRight") ? RUN_SPEED : WALK_SPEED) * Math.min(1, len);
      const f = fwd / Math.max(1, len);
      const s = side / Math.max(1, len);
      const sin = Math.sin(inp.yaw);
      const cos = Math.cos(inp.yaw);
      const dx = (-sin * f + cos * s) * speed * Math.min(dt, 0.05);
      const dz = (-cos * f - sin * s) * speed * Math.min(dt, 0.05);
      pos.current = moveWithCollision(pos.current, dx, dz, colliders);
    }
    camera.position.set(pos.current.x, EYE_HEIGHT_M, pos.current.z);
    camera.rotation.set(inp.pitch, inp.yaw, 0);

    tick.current += 1;
    if (tick.current % 8 === 0) {
      const dir: [number, number, number] = [
        -Math.sin(inp.yaw) * Math.cos(inp.pitch),
        Math.sin(inp.pitch),
        -Math.cos(inp.yaw) * Math.cos(inp.pitch),
      ];
      const hit = aimedBin(layout, [pos.current.x, EYE_HEIGHT_M, pos.current.z], dir);
      onAim(hit?.bin.id ?? null);
      const near = occBins
        .filter((b) => Math.hypot((b.x + b.lengthMm / 2) / M - pos.current.x, (b.y + b.widthMm / 2) / M - pos.current.z) < LABEL_RADIUS_M)
        .map((b) => b.id);
      onNear(near);
    }
  });
  return null;
}

function NearLabels({ layout, binIds, itemsByBin }: { layout: WarehouseLayout; binIds: string[]; itemsByBin: Map<string, Item[]> }) {
  const bins = useMemo(() => {
    const set = new Set(binIds);
    return allBins(layout).filter((b) => set.has(b.id));
  }, [layout, binIds]);
  return (
    <>
      {bins.map((b) => {
        const items = itemsByBin.get(b.id) || [];
        if (!items.length) return null;
        return (
          <Html
            key={b.id}
            position={[(b.x + b.lengthMm / 2) / M, (b.z + b.heightMm * 0.55) / M, (b.y + b.widthMm / 2) / M]}
            center
            distanceFactor={4}
            style={{ pointerEvents: "none" }}
          >
            <div className="max-w-[180px] rounded-md bg-slate-900/85 px-2 py-1 text-[11px] leading-tight text-white shadow" dir="rtl">
              {items.slice(0, 2).map((it, i) => (
                <p key={i} className="truncate"><b>{it.name}</b> · {it.qty}</p>
              ))}
              {items.length > 2 && <p className="text-white/70">+{items.length - 2} منتج</p>}
            </div>
          </Html>
        );
      })}
    </>
  );
}

export function WarehouseWalkthrough({ layout, locations, placements = [], floors, onFloorChange, onClose }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<Input>({ keys: new Set(), stick: { x: 0, y: 0 }, yaw: 0, pitch: 0 });
  const [locked, setLocked] = useState(false);
  const [near, setNear] = useState<string[]>([]);
  const [aim, setAim] = useState<string | null>(null);
  const [stickUi, setStickUi] = useState<{ ox: number; oy: number; x: number; y: number } | null>(null);
  const touch = useRef<{ move?: number; look?: number; ox: number; oy: number; lx: number; ly: number }>({ ox: 0, oy: 0, lx: 0, ly: 0 });

  const occupied = useMemo(() => occupiedBinIds(placements, locations), [placements, locations]);
  const itemsByBin = useMemo(() => {
    const map = new Map<string, Item[]>();
    const add = (binId: string, it: Item) => map.set(binId, [...(map.get(binId) || []), it]);
    locations.forEach((l) => add(l.binId, { name: l.name, sku: l.sku, qty: l.qty }));
    placements
      .filter((p) => !locations.some((l) => l.productId === p.productId))
      .forEach((p) => add(p.binId, { name: p.name, sku: p.sku, qty: p.qty }));
    return map;
  }, [locations, placements]);

  const aimInfo = aim ? describeBinLocation(layout, aim) : null;
  const aimItems = aim ? itemsByBin.get(aim) || [] : [];

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Escape" && !document.pointerLockElement) {
        onClose();
        return;
      }
      input.current.keys.add(e.code);
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    };
    const up = (e: KeyboardEvent) => input.current.keys.delete(e.code);
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== wrap.current) return;
      const inp = input.current;
      inp.yaw -= e.movementX * 0.0024;
      inp.pitch = Math.max(-1.3, Math.min(1.3, inp.pitch - e.movementY * 0.0024));
    };
    const lockChange = () => setLocked(document.pointerLockElement === wrap.current);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousemove", move);
    document.addEventListener("pointerlockchange", lockChange);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousemove", move);
      document.removeEventListener("pointerlockchange", lockChange);
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, [onClose]);

  const isTouch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

  const requestLock = () => {
    if (isTouch) return;
    wrap.current?.requestPointerLock?.();
  };

  const onTouchStart = (e: TouchEvent) => {
    const w = wrap.current?.clientWidth || window.innerWidth;
    for (const t of Array.from(e.changedTouches)) {
      if (t.clientX < w / 2 && touch.current.move === undefined) {
        touch.current.move = t.identifier;
        touch.current.ox = t.clientX;
        touch.current.oy = t.clientY;
        setStickUi({ ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY });
      } else if (touch.current.look === undefined) {
        touch.current.look = t.identifier;
        touch.current.lx = t.clientX;
        touch.current.ly = t.clientY;
      }
    }
  };
  const onTouchMove = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === touch.current.move) {
        const dx = t.clientX - touch.current.ox;
        const dy = t.clientY - touch.current.oy;
        const r = Math.min(1, Math.hypot(dx, dy) / 60);
        const a = Math.atan2(dy, dx);
        input.current.stick = { x: Math.cos(a) * r, y: -Math.sin(a) * r };
        setStickUi((s) => (s ? { ...s, x: t.clientX, y: t.clientY } : s));
      } else if (t.identifier === touch.current.look) {
        const inp = input.current;
        inp.yaw -= (t.clientX - touch.current.lx) * 0.006;
        inp.pitch = Math.max(-1.3, Math.min(1.3, inp.pitch - (t.clientY - touch.current.ly) * 0.006));
        touch.current.lx = t.clientX;
        touch.current.ly = t.clientY;
      }
    }
  };
  const onTouchEnd = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === touch.current.move) {
        touch.current.move = undefined;
        input.current.stick = { x: 0, y: 0 };
        setStickUi(null);
      } else if (t.identifier === touch.current.look) {
        touch.current.look = undefined;
      }
    }
  };

  return (
    <div
      ref={wrap}
      className="fixed inset-0 z-[80] touch-none select-none bg-black"
      onClick={requestLock}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <WebGlCanvasGuard>
        <Canvas camera={{ fov: 72, near: 0.05, far: 120 }}>
          <Suspense fallback={null}>
            <color attach="background" args={["#dfe5ec"]} />
            <ambientLight intensity={0.9} />
            <directionalLight position={[8, 14, 6]} intensity={0.9} />
            <hemisphereLight args={["#ffffff", "#94a3b8", 0.45]} />
            <WarehouseScene layout={layout} occ={occupied} highlightBinId={aim} showLabels={false} />
            <NearLabels layout={layout} binIds={near} itemsByBin={itemsByBin} />
            <Player
              layout={layout}
              input={input}
              occupied={occupied}
              onNear={(ids) => setNear((prev) => (prev.join() === ids.join() ? prev : ids))}
              onAim={(id) => setAim((prev) => (prev === id ? prev : id))}
            />
          </Suspense>
        </Canvas>
      </WebGlCanvasGuard>

      <div className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2">
        <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-white/90 mix-blend-difference" />
        <div className="absolute left-0 top-1/2 h-0.5 w-full -translate-y-1/2 bg-white/90 mix-blend-difference" />
      </div>

      <div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/60 to-transparent p-3 text-white" dir="rtl">
        <div className="flex flex-wrap items-center gap-1">
          <p className="text-sm font-bold">{layout.name}</p>
          {floors.length > 1 &&
            floors.map((f) => (
              <Button
                key={f.id}
                size="sm"
                variant={f.id === layout.id ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs text-white"
                onClick={(e) => { e.stopPropagation(); onFloorChange(f.id); }}
              >
                {f.floorName || f.name}
              </Button>
            ))}
        </div>
        <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); onClose(); }}>
          <X className="h-4 w-4" /> خروج
        </Button>
      </div>

      {!locked && !isTouch && (
        <div className="pointer-events-none absolute inset-x-0 bottom-24 mx-auto w-fit rounded-lg bg-black/70 px-4 py-2 text-center text-sm text-white" dir="rtl">
          اضغط على الشاشة للبدء · WASD أو الأسهم للحركة · Shift للجري · الماوس للبص · Esc للخروج
        </div>
      )}
      {isTouch && !stickUi && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 mx-auto w-fit rounded-lg bg-black/60 px-3 py-1.5 text-center text-xs text-white" dir="rtl">
          اسحب على الشمال للحركة · واسحب على اليمين للبص
        </div>
      )}
      {stickUi && (
        <div className="pointer-events-none absolute" style={{ left: stickUi.ox - 50, top: stickUi.oy - 50 }}>
          <div className="relative h-[100px] w-[100px] rounded-full border-2 border-white/60 bg-white/10">
            <div
              className="absolute h-10 w-10 rounded-full bg-white/70"
              style={{
                left: 30 + Math.max(-40, Math.min(40, stickUi.x - stickUi.ox)),
                top: 30 + Math.max(-40, Math.min(40, stickUi.y - stickUi.oy)),
              }}
            />
          </div>
        </div>
      )}

      {aimInfo && (
        <div className="pointer-events-none absolute bottom-4 right-4 w-64 rounded-lg bg-white/95 p-3 text-xs shadow-lg" dir="rtl">
          <p className="font-bold">رف {aimInfo.rackCode} · مستوى {aimInfo.levelLetter} · باكية {String(aimInfo.bayIndex).padStart(2, "0")}</p>
          <p className="font-mono text-[10px] text-muted-foreground">{aimInfo.code}</p>
          <p className="text-[11px] text-muted-foreground">{aimInfo.zoneName}</p>
          <div className="mt-1 space-y-0.5 border-t pt-1">
            {aimItems.length ? (
              aimItems.map((it, i) => (
                <p key={i} className="flex justify-between gap-2">
                  <span className="truncate font-semibold">{it.name}</span>
                  <span>{it.qty}</span>
                </p>
              ))
            ) : (
              <p className="text-muted-foreground">باكية فاضية</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
