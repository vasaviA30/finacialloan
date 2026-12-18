import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function detectSoftwareWebGL(): { supported: boolean; isSoftware: boolean } {
  if (typeof window === 'undefined') return { supported: false, isSoftware: true };
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftware: true };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render|Mesa OffScreen/i.test(renderer);
    return { supported: true, isSoftware };
  } catch {
    return { supported: false, isSoftware: true };
  }
}

function ProceduralEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const target = pmrem.fromScene(env, 0.04);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Central TrustLend Shield & Calibration Rings */
function TrustCore({ reducedMotion }: { reducedMotion: boolean }) {
  const outerRing = useRef<THREE.Mesh>(null);
  const innerRing = useRef<THREE.Mesh>(null);
  const crystal = useRef<THREE.Mesh>(null);

  const shieldGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 1.35);
    s.lineTo(1.02, 0.9);
    s.lineTo(1.02, -0.05);
    s.quadraticCurveTo(1.0, -0.95, 0, -1.42);
    s.quadraticCurveTo(-1.0, -0.95, -1.02, -0.05);
    s.lineTo(-1.02, 0.9);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 4,
    });
    geo.center();
    return geo;
  }, []);

  useEffect(() => () => shieldGeo.dispose(), [shieldGeo]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const dt = Math.min(delta, 0.05);
    if (outerRing.current) outerRing.current.rotation.z += dt * 0.22;
    if (innerRing.current) innerRing.current.rotation.y -= dt * 0.35;
    if (crystal.current) {
      crystal.current.rotation.y += dt * 0.5;
      crystal.current.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.06;
    }
  });

  return (
    <group position={[1.1, 0.15, 0]}>
      {/* Grounding pedestal */}
      <mesh position={[0, -2.05, 0]} receiveShadow>
        <cylinderGeometry args={[1.65, 1.95, 0.18, 40]} />
        <meshStandardMaterial color="#0e2444" metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh position={[0, -1.94, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.55, 1.66, 48]} />
        <meshStandardMaterial color="#C8962E" emissive="#C8962E" emissiveIntensity={0.45} metalness={0.8} roughness={0.25} />
      </mesh>

      {/* Beveled metallic shield shell */}
      <mesh geometry={shieldGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#132C52" metalness={0.78} roughness={0.26} />
      </mesh>
      {/* Inner recessed teal emblem */}
      <mesh ref={crystal} position={[0, 0, 0.26]} castShadow>
        <octahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial color="#14B8A6" emissive="#0F766E" emissiveIntensity={0.95} metalness={0.25} roughness={0.18} />
      </mesh>

      {/* Orbiting brass & teal calibration rings */}
      <mesh ref={outerRing} rotation={[0.4, 0.2, 0]}>
        <torusGeometry args={[1.72, 0.028, 14, 72]} />
        <meshStandardMaterial color="#C8962E" metalness={0.88} roughness={0.22} />
      </mesh>
      <mesh ref={innerRing} rotation={[1.15, -0.3, 0]}>
        <torusGeometry args={[1.45, 0.022, 12, 64]} />
        <meshStandardMaterial color="#14B8A6" emissive="#0D9488" emissiveIntensity={0.4} metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}

/** Borrower Hub — scholar figure with mortarboard cap on stepped plinth */
function BorrowerHub({ reducedMotion }: { reducedMotion: boolean }) {
  const halo = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (reducedMotion || !halo.current) return;
    halo.current.position.y = 1.48 + Math.sin(state.clock.elapsedTime * 1.6) * 0.05;
  });
  return (
    <group position={[-2.9, -1.9, 0.6]}>
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.92, 1.08, 0.28, 32]} />
        <meshStandardMaterial color="#10284b" metalness={0.68} roughness={0.36} />
      </mesh>
      <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.68, 0.78, 0.14, 28]} />
        <meshStandardMaterial color="#0F766E" metalness={0.55} roughness={0.35} />
      </mesh>
      {/* Stylized torso */}
      <mesh position={[0, 0.92, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.38, 0.95, 24]} />
        <meshStandardMaterial color="#1E3F70" metalness={0.42} roughness={0.4} />
      </mesh>
      {/* Head */}
      <mesh position={[0, 1.62, 0]} castShadow>
        <sphereGeometry args={[0.22, 24, 24]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.2} roughness={0.45} />
      </mesh>
      {/* Graduation cap */}
      <mesh position={[0, 1.84, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <boxGeometry args={[0.56, 0.05, 0.56]} />
        <meshStandardMaterial color="#C8962E" metalness={0.85} roughness={0.25} />
      </mesh>
      {/* Verification halo */}
      <mesh ref={halo} position={[0, 1.48, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.62, 0.018, 10, 48]} />
        <meshStandardMaterial color="#14B8A6" emissive="#14B8A6" emissiveIntensity={0.6} />
      </mesh>
    </group>
  );
}

/** Lender Vault Hub — architectural institution with columns and spoked vault wheel */
function LenderVaultHub() {
  const cols: Array<[number, number]> = [
    [-0.58, 0.42],
    [0.58, 0.42],
    [-0.58, -0.42],
    [0.58, -0.42],
  ];
  return (
    <group position={[5.1, -1.9, 0.45]} rotation={[0, -0.35, 0]}>
      <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.75, 0.28, 1.35]} />
        <meshStandardMaterial color="#10284b" metalness={0.7} roughness={0.34} />
      </mesh>
      {/* Core vault block */}
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.18, 1.28, 0.92]} />
        <meshStandardMaterial color="#163561" metalness={0.72} roughness={0.3} />
      </mesh>
      {/* Columns */}
      {cols.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.92, z]} castShadow>
          <cylinderGeometry args={[0.075, 0.085, 1.32, 16]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.55} roughness={0.35} />
        </mesh>
      ))}
      {/* Roof pediment */}
      <mesh position={[0, 1.66, 0]} castShadow>
        <boxGeometry args={[1.65, 0.18, 1.22]} />
        <meshStandardMaterial color="#C8962E" metalness={0.82} roughness={0.26} />
      </mesh>
      {/* Vault door dial */}
      <mesh position={[0, 0.92, 0.49]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.3, 0.3, 0.06, 28]} />
        <meshStandardMaterial color="#0F766E" emissive="#047857" emissiveIntensity={0.45} metalness={0.8} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.92, 0.54]}>
        <boxGeometry args={[0.36, 0.04, 0.04]} />
        <meshStandardMaterial color="#C8962E" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, 0.92, 0.54]}>
        <boxGeometry args={[0.04, 0.36, 0.04]} />
        <meshStandardMaterial color="#C8962E" metalness={0.9} roughness={0.2} />
      </mesh>
    </group>
  );
}

/** Floating Blockchain Ledger Chain */
function BlockchainArc({ reducedMotion }: { reducedMotion: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const blocks = useMemo(
    () => [
      new THREE.Vector3(-2.4, 0.9, -2.5),
      new THREE.Vector3(-0.7, 1.55, -3.1),
      new THREE.Vector3(1.1, 1.9, -3.35),
      new THREE.Vector3(2.9, 1.55, -3.1),
      new THREE.Vector3(4.5, 0.95, -2.5),
      new THREE.Vector3(5.8, 0.1, -1.6),
    ],
    [],
  );

  useFrame((state) => {
    if (reducedMotion || !groupRef.current) return;
    groupRef.current.children.forEach((child, idx) => {
      if (idx < blocks.length) {
        child.position.y = blocks[idx].y + Math.sin(state.clock.elapsedTime * 1.1 + idx * 0.7) * 0.1;
        child.rotation.y = state.clock.elapsedTime * 0.25 + idx * 0.4;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {blocks.map((pos, i) => (
        <group key={i} position={[pos.x, pos.y, pos.z]}>
          <mesh castShadow>
            <boxGeometry args={[0.62, 0.62, 0.62]} />
            <meshStandardMaterial color="#0d213f" metalness={0.8} roughness={0.25} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.65, 0.1, 0.65]} />
            <meshStandardMaterial color="#14B8A6" emissive="#0D9488" emissiveIntensity={0.85} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.1, 0.65, 0.65]} />
            <meshStandardMaterial color="#C8962E" metalness={0.85} roughness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Layered AI Neural Network Constellation */
function NeuralNetworkCluster({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const { nodes, lineGeo } = useMemo(() => {
    const layers = [
      [-1.0, 3],
      [0.0, 4],
      [1.0, 3],
    ];
    const pts: Array<THREE.Vector3[]> = [];
    const flat: THREE.Vector3[] = [];
    for (const [x, count] of layers) {
      const col: THREE.Vector3[] = [];
      for (let i = 0; i < count; i++) {
        const y = (i - (count - 1) / 2) * 0.56;
        const v = new THREE.Vector3(x, y, 0);
        col.push(v);
        flat.push(v);
      }
      pts.push(col);
    }
    const segs: number[] = [];
    for (let l = 0; l < pts.length - 1; l++) {
      for (const a of pts[l]) {
        for (const b of pts[l + 1]) {
          segs.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3));
    return { nodes: flat, lineGeo: geo };
  }, []);

  useEffect(() => () => lineGeo.dispose(), [lineGeo]);

  useFrame((state) => {
    if (reducedMotion || !ref.current) return;
    ref.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.35) * 0.18;
  });

  return (
    <group ref={ref} position={[1.1, 2.85, -1.0]}>
      <lineSegments geometry={lineGeo}>
        <lineBasicMaterial color="#14B8A6" transparent opacity={0.45} />
      </lineSegments>
      {nodes.map((n, i) => (
        <mesh key={i} position={[n.x, n.y, n.z]}>
          <sphereGeometry args={[0.095, 16, 16]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#C8962E' : '#14B8A6'}
            emissive={i % 2 === 0 ? '#B4831D' : '#0F766E'}
            emissiveIntensity={0.85}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Floating Verified Digital Document Slab */
function VerifiedDocumentSlab({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (reducedMotion || !ref.current) return;
    ref.current.position.y = -0.35 + Math.sin(state.clock.elapsedTime * 1.3 + 1.2) * 0.08;
  });
  return (
    <group ref={ref} position={[-1.05, -0.35, 1.9]} rotation={[0.08, 0.42, -0.05]}>
      <mesh castShadow>
        <boxGeometry args={[0.92, 1.18, 0.05]} />
        <meshStandardMaterial color="#f8fafc" metalness={0.15} roughness={0.35} transparent opacity={0.92} />
      </mesh>
      {/* Document text lines */}
      {[0.32, 0.14, -0.04].map((y, idx) => (
        <mesh key={idx} position={[0, y, 0.035]}>
          <boxGeometry args={[idx === 0 ? 0.54 : 0.68, 0.055, 0.015]} />
          <meshStandardMaterial color={idx === 0 ? '#0B1D39' : '#64748b'} />
        </mesh>
      ))}
      {/* Emerald verification seal */}
      <mesh position={[0.2, -0.34, 0.04]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.025, 24]} />
        <meshStandardMaterial color="#059669" emissive="#059669" emissiveIntensity={0.55} />
      </mesh>
    </group>
  );
}

/** Curved Secure Conduits + InstancedMesh Flowing Packets */
function SecureConduits({ reducedMotion }: { reducedMotion: boolean }) {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const curves = useMemo(
    () => [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.3, -0.7, 0.55),
        new THREE.Vector3(-0.9, 0.4, 0.75),
        new THREE.Vector3(0.4, 0.15, 0.1),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.85, 0.15, 0.1),
        new THREE.Vector3(3.15, 0.55, 0.65),
        new THREE.Vector3(4.5, -0.75, 0.45),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(1.1, 1.35, -0.1),
        new THREE.Vector3(1.1, 2.05, -0.55),
        new THREE.Vector3(1.1, 2.45, -0.95),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.4, 0.9, -2.5),
        new THREE.Vector3(-0.7, 1.55, -3.1),
        new THREE.Vector3(1.1, 1.9, -3.35),
        new THREE.Vector3(2.9, 1.55, -3.1),
        new THREE.Vector3(4.5, 0.95, -2.5),
        new THREE.Vector3(5.8, 0.1, -1.6),
      ]),
    ],
    [],
  );

  const tubeGeos = useMemo(() => curves.map((c) => new THREE.TubeGeometry(c, 36, 0.024, 8, false)), [curves]);
  useEffect(() => () => tubeGeos.forEach((g) => g.dispose()), [tubeGeos]);

  const packetCount = 28;
  useFrame((state) => {
    if (!instRef.current) return;
    const tBase = reducedMotion ? 0.35 : state.clock.elapsedTime * 0.2;
    for (let i = 0; i < packetCount; i++) {
      const curve = curves[i % curves.length];
      const u = (tBase + i / packetCount) % 1;
      const pos = curve.getPointAt(u);
      dummy.position.copy(pos);
      const s = 0.75 + 0.35 * Math.sin((tBase + i) * 4);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instRef.current.setMatrixAt(i, dummy.matrix);
    }
    instRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {tubeGeos.map((geo, i) => (
        <mesh key={i} geometry={geo}>
          <meshStandardMaterial
            color={i === 3 ? '#C8962E' : '#14B8A6'}
            emissive={i === 3 ? '#B4831D' : '#0F766E'}
            emissiveIntensity={0.5}
            transparent
            opacity={0.78}
          />
        </mesh>
      ))}
      <instancedMesh ref={instRef} args={[undefined, undefined, packetCount]}>
        <sphereGeometry args={[0.065, 10, 10]} />
        <meshStandardMaterial color="#FAF3E3" emissive="#C8962E" emissiveIntensity={1.2} />
      </instancedMesh>
    </group>
  );
}

function SceneFloor() {
  return (
    <group position={[1.1, -2.18, -0.4]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[18, 64]} />
        <meshStandardMaterial color="#061224" metalness={0.35} roughness={0.85} />
      </mesh>
      <gridHelper args={[26, 26, '#132C52', '#0B1D39']} position={[0, 0.01, 0]} />
    </group>
  );
}

class CanvasErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function StaticNetworkFallback() {
  return (
    <div className="absolute inset-0 bg-[#061224] overflow-hidden" aria-hidden="true">
      <svg viewBox="0 0 1440 900" className="h-full w-full object-cover" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="tlGlow" cx="68%" cy="48%" r="48%">
            <stop offset="0%" stopColor="#0F766E" stopOpacity="0.32" />
            <stop offset="55%" stopColor="#0B1D39" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#061224" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1440" height="900" fill="#061224" />
        <rect width="1440" height="900" fill="url(#tlGlow)" />
        {/* Architectural grid lines */}
        <g stroke="#132C52" strokeWidth="1" opacity="0.55">
          <line x1="0" y1="680" x2="1440" y2="680" />
          <line x1="0" y1="740" x2="1440" y2="740" />
          <line x1="0" y1="810" x2="1440" y2="810" />
          <line x1="720" y1="620" x2="120" y2="900" />
          <line x1="720" y1="620" x2="480" y2="900" />
          <line x1="720" y1="620" x2="960" y2="900" />
          <line x1="720" y1="620" x2="1320" y2="900" />
        </g>
        {/* Network arcs */}
        <path d="M560 540 Q760 360 960 440 T1280 510" fill="none" stroke="#14B8A6" strokeWidth="2.5" opacity="0.7" />
        <path d="M620 260 Q940 160 1240 280" fill="none" stroke="#C8962E" strokeWidth="2" opacity="0.65" />
        {/* Central trust shield emblem */}
        <g transform="translate(960 440)">
          <circle r="135" fill="none" stroke="#C8962E" strokeWidth="1.5" opacity="0.45" />
          <circle r="98" fill="none" stroke="#14B8A6" strokeWidth="1.5" opacity="0.55" />
          <path d="M0 -68 L54 -44 V6 C54 46 28 74 0 84 C-28 74 -54 46 -54 6 V-44 Z" fill="#132C52" stroke="#C8962E" strokeWidth="2.5" />
          <path d="M-18 10 L-4 24 L24 -8" fill="none" stroke="#14B8A6" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {/* Blockchain nodes */}
        {[
          [660, 245],
          [810, 200],
          [960, 185],
          [1110, 208],
          [1235, 268],
        ].map(([cx, cy], i) => (
          <g key={i} transform={`translate(${cx} ${cy})`}>
            <rect x="-18" y="-18" width="36" height="36" rx="6" fill="#0B1D39" stroke="#C8962E" strokeWidth="1.8" />
            <rect x="-18" y="-3" width="36" height="6" fill="#14B8A6" opacity="0.85" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function WelcomeScene3D({ skip3D }: { skip3D: boolean }) {
  const [glInfo] = useState(() => detectSoftwareWebGL());
  const [contextLost, setContextLost] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  if (skip3D || !glInfo.supported || contextLost || reducedMotion) {
    return <StaticNetworkFallback />;
  }

  return (
    <CanvasErrorBoundary fallback={<StaticNetworkFallback />}>
      <div className="absolute inset-0 bg-[#061224]">
        <Canvas
          dpr={glInfo.isSoftware ? 1 : [1, 2]}
          shadows={!glInfo.isSoftware}
          camera={{ position: [-2.4, 1.55, 11.8], fov: 40, near: 0.1, far: 80 }}
          gl={{
            antialias: !glInfo.isSoftware,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.24,
          }}
          onCreated={({ gl }) => {
            const el = gl.domElement;
            const onLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            el.addEventListener('webglcontextlost', onLost, false);
          }}
        >
          <color attach="background" args={['#061224']} />
          <fogExp2 attach="fog" args={['#061224', 0.03]} />
          <ProceduralEnvironment />
          <hemisphereLight args={['#a5c8ff', '#0b1d39', 1.35]} />
          <directionalLight
            position={[7, 10, 9]}
            intensity={2.95}
            color="#fff6e6"
            castShadow={!glInfo.isSoftware}
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
          />
          <directionalLight position={[-7, 4, 4]} intensity={1.45} color="#2DD4BF" />
          <directionalLight position={[2, -2, -6]} intensity={0.95} color="#C8962E" />

          <TrustCore reducedMotion={reducedMotion} />
          <BorrowerHub reducedMotion={reducedMotion} />
          <LenderVaultHub />
          <BlockchainArc reducedMotion={reducedMotion} />
          <NeuralNetworkCluster reducedMotion={reducedMotion} />
          <VerifiedDocumentSlab reducedMotion={reducedMotion} />
          <SecureConduits reducedMotion={reducedMotion} />
          <SceneFloor />

          <OrbitControls
            target={[-0.75, 0.2, -0.4]}
            enableZoom={false}
            enablePan={false}
            enableDamping={!glInfo.isSoftware}
            autoRotate={!glInfo.isSoftware && !reducedMotion}
            autoRotateSpeed={0.32}
            minPolarAngle={Math.PI * 0.34}
            maxPolarAngle={Math.PI * 0.54}
          />
        </Canvas>
      </div>
    </CanvasErrorBoundary>
  );
}
