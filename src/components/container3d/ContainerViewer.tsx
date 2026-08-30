import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import * as THREE from "three";
import type { ContainerType } from "@/lib/container/containerTypesStorage";
import type { PackedBlock } from "@/lib/container/engineTypes";
import type { AnalyzedSpace } from "@/lib/container/emptySpace";
import { weightHeatmap } from "@/lib/container/weight";
import { heatColor, productColor, STATUS_COLOR } from "@/components/container3d/palette";
import { bindWebGlContextGuard, WebGlCanvasGuard } from "@/components/container3d/WebGlCanvasGuard";

export type ViewPreset = "iso" | "top" | "front" | "side";
export type WallMode = "solid" | "transparent" | "hidden" | "cutaway";

export type ViewerSettings = {
  view: ViewPreset;
  wallMode: WallMode;
  wireframe: boolean;
  showHeatmap: boolean;
  showSpaces: boolean;
  showLabels: boolean;
};

export const DEFAULT_VIEWER_SETTINGS: ViewerSettings = {
  view: "iso",
  wallMode: "transparent",
  wireframe: false,
  showHeatmap: false,
  showSpaces: false,
  showLabels: false,
};

type Props = {
  container: ContainerType;
  blocks: PackedBlock[];
  settings?: ViewerSettings;
  selectedBlockId?: string | null;
  onSelectBlock?: (blockId: string | null) => void;
  /** يفعّل السحب والإفلات */
  onMoveBlock?: (blockId: string, next: { x: number; y: number; z: number }) => void;
  /** حالة صلاحية الكتلة المحرّكة الآن */
  dragStatus?: "valid" | "warning" | "invalid" | null;
  /** حد ترتيب التحميل للمحاكاة — يعرض الكتل حتى هذا الترتيب */
  sequenceLimit?: number;
  spaces?: AnalyzedSpace[];
  onSelectSpace?: (space: AnalyzedSpace) => void;
  selectedSpaceId?: string | null;
  /** يُملأ بدالة تصوير المشهد PNG لاستخدامها في التقارير */
  captureRef?: React.MutableRefObject<(() => string | null) | null>;
  className?: string;
};

const MM = 1000;
/** فوق هذا العدد نعرض الكتلة كصندوق واحد بدل نسخة لكل قطعة (LOD) */
const INSTANCE_BUDGET = 6000;
const GRID_SNAP_MM = 50;

/** ذاكرة هندسة مشتركة — لا ننشئ Geometry لكل قطعة */
const geometryCache = new Map<string, THREE.BoxGeometry>();
function boxGeometry(l: number, w: number, h: number): THREE.BoxGeometry {
  const key = `${l}x${w}x${h}`;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(l / MM, h / MM, w / MM);
    geometryCache.set(key, geo);
  }
  return geo;
}

/** يسجّل دالة تصوير المشهد لاستخدامها في تقارير PDF */
function CaptureBridge({
  captureRef,
}: {
  captureRef: React.MutableRefObject<(() => string | null) | null>;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    captureRef.current = () => {
      try {
        gl.render(scene, camera);
        return gl.domElement.toDataURL("image/png");
      } catch {
        return null;
      }
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef, gl, scene, camera]);

  return null;
}

function CameraRig({ container, view }: { container: ContainerType; view: ViewPreset }) {
  const { camera } = useThree();
  const L = container.innerLengthMm / MM;
  const W = container.innerWidthMm / MM;
  const H = container.innerHeightMm / MM;

  useEffect(() => {
    const cx = L / 2;
    const cy = H / 2;
    const cz = W / 2;
    const span = Math.max(L, W, H);
    switch (view) {
      case "top":
        camera.position.set(cx, span * 1.5, cz + 0.01);
        break;
      case "front":
        camera.position.set(cx, cy, cz + span * 1.6);
        break;
      case "side":
        camera.position.set(L + span * 1.1, cy, cz);
        break;
      default:
        camera.position.set(L * 0.95 + span * 0.5, H + span * 0.7, W + span * 0.85);
    }
    camera.lookAt(cx, cy, cz);
    camera.updateProjectionMatrix();
  }, [camera, view, L, W, H]);

  return null;
}

function ContainerShell({
  container,
  wallMode,
}: {
  container: ContainerType;
  wallMode: WallMode;
}) {
  const L = container.innerLengthMm / MM;
  const W = container.innerWidthMm / MM;
  const H = container.innerHeightMm / MM;

  const edges = useMemo(() => {
    const geo = new THREE.BoxGeometry(L, H, W);
    return new THREE.EdgesGeometry(geo);
  }, [L, H, W]);

  const showWalls = wallMode !== "hidden";
  const opacity = wallMode === "solid" ? 0.5 : 0.14;

  return (
    <group position={[L / 2, H / 2, W / 2]}>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color="#0f172a" />
      </lineSegments>

      {/* الأرضية دائماً مرئية */}
      <mesh position={[0, -H / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[L, W]} />
        <meshStandardMaterial color="#cbd5e1" side={THREE.DoubleSide} />
      </mesh>

      {showWalls && (
        <>
          {/* الجانب البعيد */}
          <mesh position={[0, 0, -W / 2]}>
            <planeGeometry args={[L, H]} />
            <meshStandardMaterial color="#94a3b8" transparent opacity={opacity} side={THREE.DoubleSide} />
          </mesh>
          {/* الجانب القريب — يُخفى في وضع القطع */}
          {wallMode !== "cutaway" && (
            <mesh position={[0, 0, W / 2]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[L, H]} />
              <meshStandardMaterial color="#94a3b8" transparent opacity={opacity} side={THREE.DoubleSide} />
            </mesh>
          )}
          {/* مقدمة الحاوية */}
          <mesh position={[-L / 2, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial color="#94a3b8" transparent opacity={opacity} side={THREE.DoubleSide} />
          </mesh>
          {/* السقف */}
          {wallMode !== "cutaway" && (
            <mesh position={[0, H / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[L, W]} />
              <meshStandardMaterial color="#e2e8f0" transparent opacity={opacity * 0.7} side={THREE.DoubleSide} />
            </mesh>
          )}
        </>
      )}

      {/* إطار فتحة الباب عند نهاية الطول */}
      <DoorFrame container={container} />
    </group>
  );
}

function DoorFrame({ container }: { container: ContainerType }) {
  const L = container.innerLengthMm / MM;
  const W = container.innerWidthMm / MM;
  const H = container.innerHeightMm / MM;
  const dw = Math.min(container.doorWidthMm, container.innerWidthMm) / MM;
  const dh = Math.min(container.doorHeightMm, container.innerHeightMm) / MM;

  const geo = useMemo(() => {
    const shape = new THREE.PlaneGeometry(dw, dh);
    return new THREE.EdgesGeometry(shape);
  }, [dw, dh]);

  return (
    <group position={[L / 2 + 0.004, -H / 2 + dh / 2, 0]} rotation={[0, Math.PI / 2, 0]}>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color="#dc2626" linewidth={2} />
      </lineSegments>
      <mesh>
        <planeGeometry args={[dw, dh]} />
        <meshBasicMaterial color="#dc2626" transparent opacity={0.06} side={THREE.DoubleSide} />
      </mesh>
      {W > 0 ? null : null}
    </group>
  );
}

/** كتلة واحدة كـ InstancedMesh — نسخة لكل قطعة فعلية */
function CargoBlock({
  block,
  selected,
  wireframe,
  heatRatio,
  useHeat,
  lod,
  onSelect,
  onDragStart,
  dragStatus,
  dragging,
  showLabel,
}: {
  block: PackedBlock;
  selected: boolean;
  wireframe: boolean;
  heatRatio: number;
  useHeat: boolean;
  lod: boolean;
  onSelect?: (id: string) => void;
  onDragStart?: (event: ThreeEvent<PointerEvent>, block: PackedBlock) => void;
  dragStatus?: "valid" | "warning" | "invalid" | null;
  dragging: boolean;
  showLabel: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const gap = 0.994;

  const color = useMemo(() => {
    if (dragging && dragStatus) return STATUS_COLOR[dragStatus];
    if (useHeat) return heatColor(heatRatio);
    return productColor(block.productId, block.color);
  }, [dragging, dragStatus, useHeat, heatRatio, block.productId, block.color]);

  const geometry = useMemo(
    () =>
      lod
        ? boxGeometry(block.blockL, block.blockW, block.blockH)
        : boxGeometry(block.itemL, block.itemW, block.itemH),
    [lod, block.blockL, block.blockW, block.blockH, block.itemL, block.itemW, block.itemH]
  );

  const count = lod ? 1 : block.count;

  const edgeGeo = useMemo(
    () =>
      new THREE.EdgesGeometry(
        new THREE.BoxGeometry(block.blockL / MM, block.blockH / MM, block.blockW / MM)
      ),
    [block.blockL, block.blockH, block.blockW]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    if (lod) {
      matrix.makeTranslation(
        (block.x + block.blockL / 2) / MM,
        (block.z + block.blockH / 2) / MM,
        (block.y + block.blockW / 2) / MM
      );
      mesh.setMatrixAt(0, matrix);
    } else {
      let i = 0;
      for (let iz = 0; iz < block.nz; iz++) {
        for (let iy = 0; iy < block.ny; iy++) {
          for (let ix = 0; ix < block.nx; ix++) {
            matrix.makeScale(gap, gap, gap);
            matrix.setPosition(
              (block.x + ix * block.itemL + block.itemL / 2) / MM,
              (block.z + iz * block.itemH + block.itemH / 2) / MM,
              (block.y + iy * block.itemW + block.itemW / 2) / MM
            );
            mesh.setMatrixAt(i++, matrix);
          }
        }
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }, [block, lod, count]);

  return (
    <group>
      <instancedMesh
        ref={meshRef}
        args={[geometry, undefined, count]}
        castShadow
        onPointerDown={(e) => {
          if (!onDragStart) return;
          e.stopPropagation();
          onDragStart(e, block);
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(block.id);
        }}
      >
        <meshStandardMaterial
          color={color}
          wireframe={wireframe}
          transparent={dragging}
          opacity={dragging ? 0.75 : 1}
          emissive={selected ? new THREE.Color("#38bdf8") : new THREE.Color("#000000")}
          emissiveIntensity={selected ? 0.35 : 0}
          roughness={0.62}
          metalness={0.05}
        />
      </instancedMesh>

      {selected && (
        <lineSegments
          position={[
            (block.x + block.blockL / 2) / MM,
            (block.z + block.blockH / 2) / MM,
            (block.y + block.blockW / 2) / MM,
          ]}
          geometry={edgeGeo}
        >
          <lineBasicMaterial color="#0ea5e9" />
        </lineSegments>
      )}

      {showLabel && (
        <Html
          position={[
            (block.x + block.blockL / 2) / MM,
            (block.z + block.blockH) / MM + 0.08,
            (block.y + block.blockW / 2) / MM,
          ]}
          center
          style={{ pointerEvents: "none" }}
        >
          <div className="rounded bg-slate-900/85 px-1.5 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
            {block.sku} × {block.count}
          </div>
        </Html>
      )}
    </group>
  );
}

function EmptySpaceBoxes({
  spaces,
  selectedSpaceId,
  onSelectSpace,
}: {
  spaces: AnalyzedSpace[];
  selectedSpaceId?: string | null;
  onSelectSpace?: (space: AnalyzedSpace) => void;
}) {
  return (
    <group>
      {spaces.map((s) => {
        const selected = s.id === selectedSpaceId;
        const color =
          s.klass === "large" ? "#22c55e" : s.klass === "medium" ? "#eab308" : s.klass === "small" ? "#f97316" : "#94a3b8";
        return (
          <mesh
            key={s.id}
            position={[(s.x + s.l / 2) / MM, (s.z + s.h / 2) / MM, (s.y + s.w / 2) / MM]}
            onClick={(e) => {
              e.stopPropagation();
              onSelectSpace?.(s);
            }}
          >
            <boxGeometry args={[s.l / MM, s.h / MM, s.w / MM]} />
            <meshStandardMaterial
              color={color}
              transparent
              opacity={selected ? 0.4 : 0.16}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function HeatFloor({ container, blocks }: { container: ContainerType; blocks: PackedBlock[] }) {
  const cells = useMemo(() => weightHeatmap(blocks, container, 14), [blocks, container]);
  const W = container.innerWidthMm / MM;
  return (
    <group>
      {cells.map((cell, i) => {
        const l = (cell.to - cell.from) / MM;
        return (
          <mesh
            key={i}
            position={[(cell.from + (cell.to - cell.from) / 2) / MM, 0.006, W / 2]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[l * 0.97, W]} />
            <meshBasicMaterial color={heatColor(cell.ratio)} transparent opacity={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

/** طبقة سحب: تُسقط المؤشر على مستوى أفقي عند ارتفاع الكتلة المحرّكة */
function DragPlane({
  container,
  planeY,
  onDrag,
  onDrop,
}: {
  container: ContainerType;
  planeY: number;
  onDrag: (point: { x: number; y: number }) => void;
  onDrop: () => void;
}) {
  const L = container.innerLengthMm / MM;
  const W = container.innerWidthMm / MM;
  return (
    <mesh
      position={[L / 2, planeY, W / 2]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerMove={(e) => {
        e.stopPropagation();
        onDrag({ x: e.point.x * MM, y: e.point.z * MM });
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        onDrop();
      }}
    >
      <planeGeometry args={[L * 3, W * 3]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}

export function ContainerViewer({
  container,
  blocks,
  settings = DEFAULT_VIEWER_SETTINGS,
  selectedBlockId,
  onSelectBlock,
  onMoveBlock,
  dragStatus,
  sequenceLimit,
  spaces,
  onSelectSpace,
  selectedSpaceId,
  captureRef,
  className,
}: Props) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const visibleBlocks = useMemo(
    () =>
      typeof sequenceLimit === "number"
        ? blocks.filter((b) => b.sequence <= sequenceLimit)
        : blocks,
    [blocks, sequenceLimit]
  );

  const totalPieces = visibleBlocks.reduce((s, b) => s + b.count, 0);
  const lod = totalPieces > INSTANCE_BUDGET;

  const heatByBlock = useMemo(() => {
    const max = Math.max(1, ...visibleBlocks.map((b) => b.totalWeightKg));
    const map = new Map<string, number>();
    for (const b of visibleBlocks) map.set(b.id, b.totalWeightKg / max);
    return map;
  }, [visibleBlocks]);

  const draggingBlock = visibleBlocks.find((b) => b.id === draggingId) || null;

  const handleDragStart = onMoveBlock
    ? (event: ThreeEvent<PointerEvent>, block: PackedBlock) => {
        setDraggingId(block.id);
        onSelectBlock?.(block.id);
        dragOffset.current = {
          dx: event.point.x * MM - block.x,
          dy: event.point.z * MM - block.y,
        };
      }
    : undefined;

  const handleDrag = (point: { x: number; y: number }) => {
    if (!draggingBlock || !onMoveBlock) return;
    const rawX = point.x - dragOffset.current.dx;
    const rawY = point.y - dragOffset.current.dy;
    const snap = (v: number) => Math.round(v / GRID_SNAP_MM) * GRID_SNAP_MM;
    onMoveBlock(draggingBlock.id, {
      x: snap(rawX),
      y: snap(rawY),
      z: draggingBlock.z,
    });
  };

  return (
    <div className={className ?? "h-[480px] w-full rounded-xl border bg-slate-50"}>
      <WebGlCanvasGuard>
      <Canvas
        key={container.id}
        shadows
        dpr={[1, 1.5]}
        gl={{
          preserveDrawingBuffer: !!captureRef,
          antialias: true,
          powerPreference: "default",
          failIfMajorPerformanceCaveat: false,
        }}
        camera={{ fov: 45, near: 0.05, far: 400 }}
        onCreated={bindWebGlContextGuard}
        onPointerMissed={() => {
          onSelectBlock?.(null);
          setDraggingId(null);
        }}
      >
        <color attach="background" args={["#f1f5f9"]} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[8, 14, 8]} intensity={1.05} castShadow />
        <directionalLight position={[-8, 8, -6]} intensity={0.4} />

        {captureRef && <CaptureBridge captureRef={captureRef} />}
        <CameraRig container={container} view={settings.view} />
        <OrbitControls
          makeDefault
          enablePan
          enableRotate={!draggingId}
          enableZoom
          target={[
            container.innerLengthMm / MM / 2,
            container.innerHeightMm / MM / 2,
            container.innerWidthMm / MM / 2,
          ]}
        />

        <Suspense fallback={null}>
          <ContainerShell container={container} wallMode={settings.wallMode} />

          {settings.showHeatmap && <HeatFloor container={container} blocks={visibleBlocks} />}

          {visibleBlocks.map((block) => (
            <CargoBlock
              key={block.id}
              block={block}
              selected={block.id === selectedBlockId}
              wireframe={settings.wireframe}
              heatRatio={heatByBlock.get(block.id) ?? 0}
              useHeat={settings.showHeatmap}
              lod={lod}
              onSelect={onSelectBlock}
              onDragStart={handleDragStart}
              dragStatus={dragStatus}
              dragging={block.id === draggingId}
              showLabel={settings.showLabels}
            />
          ))}

          {settings.showSpaces && spaces?.length ? (
            <EmptySpaceBoxes
              spaces={spaces}
              selectedSpaceId={selectedSpaceId}
              onSelectSpace={onSelectSpace}
            />
          ) : null}

          {draggingBlock && (
            <DragPlane
              container={container}
              planeY={(draggingBlock.z + 1) / MM}
              onDrag={handleDrag}
              onDrop={() => setDraggingId(null)}
            />
          )}
        </Suspense>
      </Canvas>
      </WebGlCanvasGuard>
    </div>
  );
}
