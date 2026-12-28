import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Grid, Html, OrbitControls } from "@react-three/drei";
import { WebGlCanvasGuard } from "@/components/container3d/WebGlCanvasGuard";
import type { Bin, Level, Rack, WarehouseLayout, PlannedPlacement, ProductLocation } from "@/lib/slotting/layoutStorage";
import { occupiedBinIds, visualZones } from "@/lib/slotting/locationLabels";

const MM = 1000;

export type WarehouseViewPreset = "iso" | "top" | "front" | "side";

type Props = {
  layout: WarehouseLayout;
  placements?: PlannedPlacement[];
  locations?: ProductLocation[];
  highlightBinId?: string | null;
  heatmap?: boolean;
  wireframe?: boolean;
  showLabels?: boolean;
  hideWalls?: boolean;
  view?: WarehouseViewPreset;
  onBinClick?: (binId: string) => void;
  className?: string;
};

function camFor(view: WarehouseViewPreset, layout: WarehouseLayout): [number, number, number] {
  const lx = layout.lengthMm / MM;
  const ly = layout.heightMm / MM;
  const lz = layout.widthMm / MM;
  if (view === "top") return [lx / 2, Math.max(lx, lz) * 1.15, lz / 2];
  if (view === "front") return [lx / 2, ly * 0.7, lz * 1.7];
  if (view === "side") return [lx * 1.65, ly * 0.7, lz / 2];
  return [lx * 0.85, ly * 1.15, lz * 0.95];
}

function CameraRig({ view, layout }: { view: WarehouseViewPreset; layout: WarehouseLayout }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const [x, y, z] = camFor(view, layout);
    camera.position.set(x, y, z);
    camera.lookAt(layout.lengthMm / MM / 2, 0.35, layout.widthMm / MM / 2);
    camera.updateProjectionMatrix();
  }, [view, layout, camera]);
  return null;
}

function Floor({ layout, hideWalls, showLabels = true }: { layout: WarehouseLayout; hideWalls?: boolean; showLabels?: boolean }) {
  const l = layout.lengthMm / MM;
  const w = layout.widthMm / MM;
  const h = layout.heightMm / MM;
  const zones = visualZones(layout);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[l / 2, 0, w / 2]} receiveShadow>
        <planeGeometry args={[l, w]} />
        <meshStandardMaterial color="#9aa3ad" />
      </mesh>
      <Grid
        position={[l / 2, 0.012, w / 2]}
        args={[l, w]}
        cellSize={1}
        cellThickness={0.5}
        sectionSize={5}
        sectionThickness={1.1}
        cellColor="#cbd5e1"
        sectionColor="#64748b"
        fadeDistance={80}
        infiniteGrid={false}
      />
      {zones.map((z) => (
        <group key={z.id}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[(z.x + z.lengthMm / 2) / MM, 0.02, (z.y + z.widthMm / 2) / MM]}>
            <planeGeometry args={[z.lengthMm / MM, z.widthMm / MM]} />
            <meshStandardMaterial color={z.color} transparent opacity={0.28} />
          </mesh>
          {showLabels && (
            <Html position={[(z.x + z.lengthMm / 2) / MM, 0.12, (z.y + z.widthMm / 2) / MM]} center style={{ pointerEvents: "none" }}>
              <span className="rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-sm whitespace-nowrap">
                {z.name}
              </span>
            </Html>
          )}
        </group>
      ))}
      {!hideWalls && (
        <>
          <mesh position={[l / 2, h / 2, 0.04]} receiveShadow>
            <boxGeometry args={[l, h, 0.08]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
          <mesh position={[0.04, h / 2, w / 2]} receiveShadow>
            <boxGeometry args={[0.08, h, w]} />
            <meshStandardMaterial color="#f1f5f9" />
          </mesh>
        </>
      )}
    </group>
  );
}

function MetalRack({
  rack,
  occ,
  highlightBinId,
  heatmap,
  showLabels,
  onBinClick,
}: {
  rack: Rack;
  occ: Set<string>;
  highlightBinId?: string | null;
  heatmap?: boolean;
  showLabels?: boolean;
  onBinClick?: (binId: string) => void;
}) {
  const l = rack.lengthMm / MM;
  const w = rack.widthMm / MM;
  const h = Math.max(rack.heightMm / MM, 1.6);
  const x0 = rack.x / MM;
  const z0 = rack.y / MM;
  const post = 0.042;
  const posts: [number, number, number][] = [
    [x0 + post / 2, h / 2, z0 + post / 2],
    [x0 + l - post / 2, h / 2, z0 + post / 2],
    [x0 + post / 2, h / 2, z0 + w - post / 2],
    [x0 + l - post / 2, h / 2, z0 + w - post / 2],
  ];

  return (
    <group>
      {posts.map((p, i) => (
        <mesh key={`p-${rack.id}-${i}`} position={p} castShadow>
          <boxGeometry args={[post, h, post]} />
          <meshStandardMaterial color="#f4f4f5" metalness={0.45} roughness={0.35} />
        </mesh>
      ))}
      {rack.levels.map((level: Level) => (
        <mesh
          key={level.id}
          position={[x0 + l / 2, (level.z + 18) / MM, z0 + w / 2]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[Math.max(0.2, l - 0.03), 0.026, Math.max(0.2, w - 0.03)]} />
          <meshStandardMaterial color="#fafafa" metalness={0.25} roughness={0.45} />
        </mesh>
      ))}
      {showLabels && (
        <Html position={[x0 + l / 2, h + 0.12, z0 + w / 2]} center style={{ pointerEvents: "none" }}>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-white">{rack.code}</span>
        </Html>
      )}
      {showLabels &&
        rack.levels.map((level) => (
          <Html
            key={`lv-${level.id}`}
            position={[x0 - 0.12, (level.z + level.heightMm / 2) / MM, z0 + w / 2]}
            center
            style={{ pointerEvents: "none" }}
          >
            <span className="rounded bg-sky-700 px-1 text-[9px] font-bold text-white">
              {String.fromCharCode(64 + level.index + 1)}
            </span>
          </Html>
        ))}
      {rack.levels.flatMap((level) =>
        level.bins.map((bin: Bin, bi) => {
          const filled = occ.has(bin.id);
          const hot = highlightBinId === bin.id;
          const color = hot ? "#22c55e" : heatmap && filled ? "#f97316" : filled ? "#3b82f6" : "#e2e8f0";
          const bl = bin.lengthMm / MM;
          const bw = bin.widthMm / MM;
          const cartonH = filled || hot ? Math.max(0.12, (bin.heightMm / MM) * 0.42) : 0.04;
          const y = (bin.z + 40) / MM + cartonH / 2;
          return (
            <group key={bin.id}>
              <mesh
                position={[(bin.x + bin.lengthMm / 2) / MM, y, (bin.y + bin.widthMm / 2) / MM]}
                onClick={(e) => {
                  e.stopPropagation();
                  onBinClick?.(bin.id);
                }}
                onPointerOver={() => {
                  document.body.style.cursor = "pointer";
                }}
                onPointerOut={() => {
                  document.body.style.cursor = "auto";
                }}
                castShadow
              >
                <boxGeometry args={[Math.max(0.08, bl * 0.86), cartonH, Math.max(0.08, bw * 0.78)]} />
                <meshStandardMaterial
                  color={color}
                  transparent
                  opacity={filled || hot ? 0.92 : 0.22}
                  metalness={filled ? 0.05 : 0.2}
                  roughness={0.5}
                />
              </mesh>
              {showLabels && level.index === 0 && (
                <Html
                  position={[(bin.x + bin.lengthMm / 2) / MM, 0.08, (bin.y + bin.widthMm / 2) / MM]}
                  center
                  style={{ pointerEvents: "none" }}
                >
                  <span className="text-[9px] font-bold text-slate-600">{String(bi + 1).padStart(2, "0")}</span>
                </Html>
              )}
            </group>
          );
        })
      )}
    </group>
  );
}

type SceneProps = {
  layout: WarehouseLayout;
  occ: Set<string>;
  highlightBinId?: string | null;
  heatmap?: boolean;
  wireframe?: boolean;
  showLabels?: boolean;
  hideWalls?: boolean;
  onBinClick?: (binId: string) => void;
};

/** الأرضية والحيطان والرفوف — مشتركة بين العرض المداري والتمشية بالمنظور الأول */
export function WarehouseScene({ layout, occ, highlightBinId, heatmap, wireframe, showLabels, hideWalls, onBinClick }: SceneProps) {
  // لو التخطيط جاي من رسم هندسي فالجدران الحقيقية تغني عن جدران المحيط الافتراضية
  const hasRealWalls = useMemo(() => layout.obstacles.some((o) => o.kind === "wall"), [layout.obstacles]);
  return (
    <>
            <Floor layout={layout} hideWalls={hideWalls || hasRealWalls} showLabels={showLabels} />
            {layout.obstacles.map((ob) => {
              const isWall = ob.kind === "wall";
              const isForbidden = ob.kind === "forbidden";
              // الجدران المستخرجة من الرسم تُرسم بكامل الارتفاع، والمناطق الممنوعة كطبقة أرضية
              const h = isForbidden ? 0.05 : ob.heightMm / MM;
              const y = isForbidden ? 0.03 : (ob.z + ob.heightMm / 2) / MM;
              return (
                <group key={ob.id}>
                  <mesh
                    position={[(ob.x + ob.lengthMm / 2) / MM, y, (ob.y + ob.widthMm / 2) / MM]}
                    castShadow={isWall}
                    receiveShadow={isWall}
                  >
                    <boxGeometry args={[ob.lengthMm / MM, h, ob.widthMm / MM]} />
                    <meshStandardMaterial
                      color={isWall ? "#d8dee7" : isForbidden ? "#f97316" : "#ef4444"}
                      transparent={!isWall}
                      opacity={isWall ? 1 : 0.35}
                      roughness={0.85}
                      wireframe={!!wireframe}
                    />
                  </mesh>
                  {isForbidden && showLabels && ob.label && (
                    <Html
                      position={[(ob.x + ob.lengthMm / 2) / MM, 0.3, (ob.y + ob.widthMm / 2) / MM]}
                      center
                      style={{ pointerEvents: "none" }}
                    >
                      <span className="whitespace-nowrap rounded bg-orange-100/95 px-1.5 py-0.5 text-[9px] font-bold text-orange-900">
                        {ob.label}
                      </span>
                    </Html>
                  )}
                </group>
              );
            })}
            {layout.racks.map((rack) => (
              <MetalRack
                key={rack.id}
                rack={rack}
                occ={occ}
                highlightBinId={highlightBinId}
                heatmap={heatmap}
                showLabels={showLabels}
                onBinClick={onBinClick}
              />
            ))}
    </>
  );
}

export function WarehouseViewer3D({
  layout,
  placements = [],
  locations = [],
  highlightBinId,
  heatmap,
  wireframe,
  showLabels = true,
  hideWalls,
  view = "iso",
  onBinClick,
  className,
}: Props) {
  const occ = useMemo(() => occupiedBinIds(placements, locations), [placements, locations]);
  const controls = useRef<any>(null);
  const target: [number, number, number] = [layout.lengthMm / MM / 2, 0.4, layout.widthMm / MM / 2];

  return (
    <div className={className || "h-[420px] rounded-lg border bg-[#eef2f6]"}>
      <WebGlCanvasGuard>
        <Canvas shadows camera={{ position: camFor(view, layout), fov: 42, near: 0.1, far: 200 }}>
          <Suspense fallback={null}>
            <color attach="background" args={["#e8edf3"]} />
            <CameraRig view={view} layout={layout} />
            <ambientLight intensity={0.85} />
            <directionalLight position={[10, 16, 8]} intensity={1.15} castShadow shadow-mapSize={[1024, 1024]} />
            <hemisphereLight args={["#ffffff", "#94a3b8", 0.35]} />
            <WarehouseScene
              layout={layout}
              occ={occ}
              highlightBinId={highlightBinId}
              heatmap={heatmap}
              wireframe={wireframe}
              showLabels={showLabels}
              hideWalls={hideWalls}
              onBinClick={onBinClick}
            />
            <OrbitControls ref={controls} makeDefault target={target} maxPolarAngle={Math.PI / 2.05} />
          </Suspense>
        </Canvas>
      </WebGlCanvasGuard>
    </div>
  );
}
