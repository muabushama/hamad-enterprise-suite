import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ContainerType } from "@/lib/container/containerTypesStorage";
import { bindWebGlContextGuard, WebGlCanvasGuard } from "@/components/container3d/WebGlCanvasGuard";

const M = 1000;

/* ============================ ألوان الحاويات ============================ */

/** ألوان طلاء واقعية للحاويات — تُوزّع بثبات حسب معرّف النوع */
const HULL_COLORS = ["#1f5fa8", "#a8412f", "#2f7d5c", "#5b6472", "#b07a1f", "#4c3f7a"];

export function containerHullColor(type: ContainerType): string {
  const key = type.id || type.name;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return HULL_COLORS[h % HULL_COLORS.length];
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  if (amount >= 0) c.lerp(new THREE.Color("#ffffff"), amount);
  else c.lerp(new THREE.Color("#000000"), -amount);
  return `#${c.getHexString()}`;
}

/* ===================== نسيج التضليع (Corrugation) ===================== */

/**
 * ينشئ نسيجاً مضلعاً يحاكي صفائح الحاوية المموّجة — بديل خفيف عن نمذجة كل ضلع
 * كمجسم مستقل، فيبقى العرض سريعاً مهما تعدد الحاويات على الشاشة.
 */
function corrugationTexture(hex: string, stripes = 16): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);

  const period = size / stripes;
  for (let i = 0; i < stripes; i++) {
    const x = i * period;
    const g = ctx.createLinearGradient(x, 0, x + period, 0);
    g.addColorStop(0, shade(hex, -0.34));
    g.addColorStop(0.18, shade(hex, -0.1));
    g.addColorStop(0.42, shade(hex, 0.16));
    g.addColorStop(0.58, shade(hex, 0.16));
    g.addColorStop(0.82, shade(hex, -0.1));
    g.addColorStop(1, shade(hex, -0.34));
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, period, size);
  }
  // خطوط أفقية خفيفة تحاكي وصلات الصفائح
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.fillRect(0, size - 6, size, 4);
  ctx.fillRect(0, 2, size, 3);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** مواد الأوجه الستة لصندوق: تضليع على الوجهين المرئيين وسطح سادة على الباقي */
function useBoxMaterials(
  tex: THREE.Texture,
  plainHex: string,
  stripedFaces: number[]
): THREE.Material[] {
  return useMemo(() => {
    const striped = new THREE.MeshStandardMaterial({
      map: tex,
      metalness: 0.55,
      roughness: 0.52,
    });
    const plain = new THREE.MeshStandardMaterial({
      color: plainHex,
      metalness: 0.5,
      roughness: 0.6,
    });
    return [0, 1, 2, 3, 4, 5].map((f) => (stripedFaces.includes(f) ? striped : plain));
  }, [tex, plainHex, stripedFaces.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* ============================ أجزاء المجسم ============================ */

const STEEL_DARK = "#33383f";
const STEEL_MID = "#4a5058";

function Frame({ L, W, H }: { L: number; W: number; H: number }) {
  const post = 0.11;
  const castW = 0.17;
  const castH = 0.15;
  const corners: [number, number][] = [
    [L / 2 - post / 2, W / 2 - post / 2],
    [L / 2 - post / 2, -W / 2 + post / 2],
    [-L / 2 + post / 2, W / 2 - post / 2],
    [-L / 2 + post / 2, -W / 2 + post / 2],
  ];
  return (
    <group>
      {/* أعمدة الأركان */}
      {corners.map(([x, z], i) => (
        <mesh key={`p${i}`} position={[x, 0, z]} castShadow>
          <boxGeometry args={[post, H, post]} />
          <meshStandardMaterial color={STEEL_DARK} metalness={0.7} roughness={0.45} />
        </mesh>
      ))}
      {/* كتل الأركان العلوية والسفلية */}
      {corners.map(([x, z], i) => (
        <group key={`c${i}`}>
          <mesh position={[x, H / 2 - castH / 2, z]}>
            <boxGeometry args={[castW, castH, castW]} />
            <meshStandardMaterial color="#22262b" metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[x, -H / 2 + castH / 2, z]}>
            <boxGeometry args={[castW, castH, castW]} />
            <meshStandardMaterial color="#22262b" metalness={0.8} roughness={0.35} />
          </mesh>
        </group>
      ))}
      {/* المجاري الطولية العلوية والسفلية */}
      {[W / 2 - 0.05, -W / 2 + 0.05].map((z, i) => (
        <group key={`r${i}`}>
          <mesh position={[0, H / 2 - 0.06, z]}>
            <boxGeometry args={[L - 0.22, 0.12, 0.1]} />
            <meshStandardMaterial color={STEEL_MID} metalness={0.7} roughness={0.45} />
          </mesh>
          <mesh position={[0, -H / 2 + 0.07, z]}>
            <boxGeometry args={[L - 0.22, 0.14, 0.11]} />
            <meshStandardMaterial color={STEEL_MID} metalness={0.7} roughness={0.45} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Doors({
  L,
  W,
  H,
  color,
  open,
}: {
  L: number;
  W: number;
  H: number;
  color: string;
  open: boolean;
}) {
  const leafW = W / 2 - 0.14;
  const leafH = H - 0.3;
  const angle = open ? THREE.MathUtils.degToRad(105) : 0;
  const barMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#d8dce1", metalness: 0.85, roughness: 0.3 }),
    []
  );
  const panelMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: shade(color, -0.06),
        metalness: 0.55,
        roughness: 0.5,
      }),
    [color]
  );

  const leaf = (side: 1 | -1) => (
    // مفصلة الباب عند حرف الحاوية ليدور حولها فتحاً وغلقاً
    <group position={[L / 2, 0, side * (W / 2 - 0.09)]} rotation={[0, side * -angle, 0]}>
      <group position={[0.035, 0, side * -leafW / 2]}>
        <mesh material={panelMat} castShadow>
          <boxGeometry args={[0.07, leafH, leafW]} />
        </mesh>
        {/* قضبان الغلق الرأسية */}
        {[-0.28, 0.28].map((f, i) => (
          <group key={i} position={[0.06, 0, f * leafW]}>
            <mesh material={barMat}>
              <cylinderGeometry args={[0.026, 0.026, leafH - 0.1, 10]} />
            </mesh>
            <mesh position={[0.03, 0, 0]} material={barMat}>
              <boxGeometry args={[0.07, 0.13, 0.05]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );

  return (
    <group>
      {leaf(1)}
      {leaf(-1)}
      {/* لوحة CSC البيضاء على الباب */}
      {!open && (
        <mesh position={[L / 2 + 0.08, -H * 0.22, W * 0.28]}>
          <boxGeometry args={[0.012, 0.3, 0.42]} />
          <meshStandardMaterial color="#eceff3" roughness={0.8} />
        </mesh>
      )}
    </group>
  );
}

/**
 * لوح من ألواح الحاوية — إما مطلي بالتضليع أو شفاف لعرض الداخل.
 * نفصل الحالتين في عنصرين مستقلين بدل تمرير material فارغة.
 */
function Panel({
  position,
  args,
  mats,
  transparent,
  color,
}: {
  position: [number, number, number];
  args: [number, number, number];
  mats: THREE.Material[];
  transparent: boolean;
  color: string;
}) {
  if (transparent) {
    return (
      <mesh position={position}>
        <boxGeometry args={args} />
        <meshStandardMaterial
          color={color}
          transparent
          opacity={0.2}
          metalness={0.4}
          roughness={0.6}
          side={THREE.DoubleSide}
        />
      </mesh>
    );
  }
  return (
    <mesh position={position} material={mats} castShadow>
      <boxGeometry args={args} />
    </mesh>
  );
}

/** مجسم الحاوية الكامل — أبعاده الحقيقية من نوع الحاوية، مركزه نقطة الأصل */
export function ContainerModel3D({
  type,
  color,
  openDoors = false,
  showInterior = false,
}: {
  type: ContainerType;
  color?: string;
  openDoors?: boolean;
  showInterior?: boolean;
}) {
  const hull = color ?? containerHullColor(type);
  const Li = type.innerLengthMm / M;
  const Wi = type.innerWidthMm / M;
  const Hi = type.innerHeightMm / M;

  const wallT = 0.055;
  const floorT = 0.16;
  const roofT = 0.09;
  const endT = 0.08;

  const L = Li + endT * 2;
  const W = Wi + wallT * 2;
  const H = Hi + floorT + roofT;

  const sideTex = useMemo(() => corrugationTexture(hull, 16), [hull]);
  const endTex = useMemo(() => corrugationTexture(hull, 12), [hull]);
  const roofTex = useMemo(() => corrugationTexture(shade(hull, -0.12), 10), [hull]);

  /* كثافة التضليع تتبع طول الحاوية فيبقى عرض الأضلاع ثابتاً واقعياً */
  useEffect(() => {
    sideTex.repeat.set(Math.max(2, Li * 1.6), 1);
    endTex.repeat.set(Math.max(1.5, Wi * 1.4), 1);
    roofTex.repeat.set(Math.max(1.5, Wi * 1.2), 1);
  }, [sideTex, endTex, roofTex, Li, Wi]);

  useEffect(
    () => () => {
      sideTex.dispose();
      endTex.dispose();
      roofTex.dispose();
    },
    [sideTex, endTex, roofTex]
  );

  const sideMats = useBoxMaterials(sideTex, shade(hull, -0.2), [4, 5]);
  const endMats = useBoxMaterials(endTex, shade(hull, -0.2), [0, 1]);
  const roofMats = useBoxMaterials(roofTex, shade(hull, -0.25), [2]);

  return (
    <group>
      {/* الأرضية الخشبية */}
      <mesh position={[0, -H / 2 + floorT / 2, 0]} receiveShadow>
        <boxGeometry args={[L - 0.1, floorT, W - 0.06]} />
        <meshStandardMaterial color="#8a6b46" roughness={0.9} metalness={0.05} />
      </mesh>

      {/* السقف */}
      <Panel
        position={[0, H / 2 - roofT / 2, 0]}
        args={[L - 0.14, roofT, W - 0.1]}
        mats={roofMats}
        transparent={showInterior}
        color={shade(hull, -0.15)}
      />

      {/* الجداران الجانبيان */}
      {[1, -1].map((s) => (
        <Panel
          key={`side${s}`}
          position={[0, floorT / 2 - roofT / 2, s * (Wi / 2 + wallT / 2)]}
          args={[Li + 0.02, Hi, wallT]}
          mats={sideMats}
          transparent={showInterior}
          color={hull}
        />
      ))}

      {/* الجدار الأمامي المغلق */}
      <Panel
        position={[-(Li / 2 + endT / 2), floorT / 2 - roofT / 2, 0]}
        args={[endT, Hi, W - 0.02]}
        mats={endMats}
        transparent={showInterior}
        color={hull}
      />

      <Frame L={L} W={W} H={H} />
      <Doors L={L} W={W} H={H} color={hull} open={openDoors} />
    </group>
  );
}

/* ======================= الكاميرا وحلقة الدوران ======================= */

/** يضبط مسافة الكاميرا لتظهر الحاوية كاملة أياً كان طولها ونسبة أبعاد الإطار */
function FitCamera({ radius }: { radius: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const aspect = Math.max(0.2, size.width / Math.max(1, size.height));
    const fovV = THREE.MathUtils.degToRad(camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
    const d = (radius / Math.sin(Math.min(fovV, fovH) / 2)) * 1.06;
    camera.position.set(d * 0.62, d * 0.42, d * 0.66);
    camera.lookAt(0, 0, 0);
    camera.far = d * 6;
    camera.updateProjectionMatrix();
    // في وضع الرسم عند الطلب لا يُعاد الرسم تلقائياً بعد تحريك الكاميرا
    invalidate();
  }, [camera, radius, size.width, size.height, invalidate]);

  return null;
}

/** يطلب رسمة جديدة عند تغيّر خصائص المجسم في وضع الرسم عند الطلب */
function Redraw({ token }: { token: string }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
  }, [token, invalidate]);
  return null;
}

function Spin({ enabled, group }: { enabled: boolean; group: React.RefObject<THREE.Group> }) {
  useFrame((_, delta) => {
    if (enabled && group.current) group.current.rotation.y += delta * 0.45;
  });
  return null;
}

/* ============================ عارض المعاينة ============================ */

/**
 * رسم متساوي القياس بدون WebGL — يظهر أبعاد الحاوية الحقيقية حتى لا نفتح
 * أربعة سياقات رسم في نفس الصفحة (حد المتصفح حوالي 8 سياقات).
 */
export function ContainerSilhouette({
  type,
  color,
}: {
  type: ContainerType;
  color?: string;
}) {
  const hull = color ?? containerHullColor(type);
  const L = type.innerLengthMm / 1000;
  const W = type.innerWidthMm / 1000;
  const H = type.innerHeightMm / 1000;
  const max = Math.max(L, W * 1.4, H * 1.2, 1);
  const lx = (L / max) * 92;
  const wy = (W / max) * 38;
  const hz = (H / max) * 48;
  const ox = 118 - lx / 2;
  const oy = 78 + hz / 2;
  const d = [
    `M ${ox} ${oy}`,
    `l ${lx} ${-wy * 0.45}`,
    `l 0 ${-hz}`,
    `l ${-lx} ${wy * 0.45}`,
    "z",
    `M ${ox} ${oy}`,
    `l 0 ${-hz}`,
    `l ${-wy * 0.7} ${-wy * 0.28}`,
    `l 0 ${hz}`,
    "z",
    `M ${ox} ${oy - hz}`,
    `l ${lx} ${-wy * 0.45}`,
    `l ${-wy * 0.7} ${-wy * 0.28}`,
    `l ${-lx} ${wy * 0.45}`,
    "z",
  ].join(" ");

  return (
    <svg viewBox="0 0 220 120" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`hull-${type.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shade(hull, 0.18)} />
          <stop offset="55%" stopColor={hull} />
          <stop offset="100%" stopColor={shade(hull, -0.28)} />
        </linearGradient>
      </defs>
      <path d={d} fill={`url(#hull-${type.id})`} stroke={shade(hull, -0.4)} strokeWidth="1.2" />
      {Array.from({ length: 7 }).map((_, i) => (
        <line
          key={i}
          x1={ox + 6 + i * (lx / 7)}
          y1={oy - 4}
          x2={ox + 6 + i * (lx / 7) + lx * 0.02}
          y2={oy - hz + 4}
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

/**
 * معاينة ثلاثية الأبعاد لحاوية فارغة.
 * لا تُركَّب Canvas إلا عندما live=true حتى لا تُستنزف سياقات WebGL.
 */
export function ContainerPreview3D({
  type,
  color,
  openDoors = false,
  showInterior = false,
  autoSpin = true,
  enableZoom = false,
  live = true,
  className,
}: {
  type: ContainerType;
  color?: string;
  openDoors?: boolean;
  showInterior?: boolean;
  autoSpin?: boolean;
  enableZoom?: boolean;
  live?: boolean;
  className?: string;
}) {
  const [hover, setHover] = useState(false);
  /** بعد أول سحب من المستخدم نوقف الدوران التلقائي ليبقى التحكم بيده */
  const [interacted, setInteracted] = useState(false);
  const group = useRef<THREE.Group>(null);
  const radius = useMemo(() => {
    const L = type.innerLengthMm / M;
    const W = type.innerWidthMm / M;
    const H = type.innerHeightMm / M;
    return Math.sqrt(L * L + W * W + H * H) / 2;
  }, [type]);

  if (!live) {
    return (
      <div className={className}>
        <ContainerSilhouette type={type} color={color} />
      </div>
    );
  }

  return (
    <div
      className={className}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onPointerDown={() => setInteracted(true)}
    >
      <WebGlCanvasGuard>
        <Canvas
          dpr={[1, 1.25]}
          frameloop={hover || autoSpin ? "always" : "demand"}
          camera={{ fov: 32, near: 0.1, far: 200 }}
          gl={{
            antialias: true,
            alpha: true,
            powerPreference: "low-power",
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={bindWebGlContextGuard}
        >
          <Suspense fallback={null}>
            <FitCamera radius={radius} />
            <ambientLight intensity={0.62} />
            <hemisphereLight args={["#dbe6f5", "#3b3f46", 0.5]} />
            <directionalLight position={[radius * 2, radius * 2.4, radius * 1.6]} intensity={1.15} />
            <directionalLight position={[-radius * 1.6, radius, -radius * 1.8]} intensity={0.4} />
            <group ref={group}>
              <ContainerModel3D
                type={type}
                color={color}
                openDoors={openDoors}
                showInterior={showInterior}
              />
            </group>
            <Spin enabled={autoSpin && hover && !interacted} group={group} />
            <Redraw token={`${type.id}|${openDoors}|${showInterior}|${color ?? ""}`} />
            <OrbitControls
              makeDefault
              enablePan={false}
              enableZoom={enableZoom}
              enableDamping
              dampingFactor={0.08}
              minDistance={radius * 1.1}
              maxDistance={radius * 5}
              target={[0, 0, 0]}
            />
          </Suspense>
        </Canvas>
      </WebGlCanvasGuard>
    </div>
  );
}
