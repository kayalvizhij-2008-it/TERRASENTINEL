import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import * as THREE from "three";
import { TextureLoader } from "three";

interface EarthSceneProps {
  progress: MutableRefObject<number>;
  reduced?: boolean;
}

function Stars() {
  const geometry = useMemo(() => {
    const count = 1400;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      const radius = 9 + Math.random() * 16;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.035} color="#b6b8d1" sizeAttenuation transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

function Satellite() {
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!group.current) return;
    const t = clock.getElapsedTime() * 0.22;
    group.current.position.set(Math.cos(t) * 2.05, Math.sin(t * 0.9) * 0.5, Math.sin(t) * 2.05);
    group.current.rotation.y = -t + Math.PI / 2;
  });
  return (
    <group ref={group}>
      <mesh>
        <boxGeometry args={[0.065, 0.065, 0.12]} />
        <meshStandardMaterial color="#f3f0e8" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0.15, 0, 0]}>
        <boxGeometry args={[0.2, 0.006, 0.09]} />
        <meshStandardMaterial color="#38ddf2" emissive="#38ddf2" emissiveIntensity={0.5} metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[-0.15, 0, 0]}>
        <boxGeometry args={[0.2, 0.006, 0.09]} />
        <meshStandardMaterial color="#38ddf2" emissive="#38ddf2" emissiveIntensity={0.5} metalness={0.5} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Globe({ progress, reduced }: EarthSceneProps) {
  const earth = useRef<THREE.Mesh>(null);
  const clouds = useRef<THREE.Mesh>(null);
  const group = useRef<THREE.Group>(null);
  const scanned = useRef(0);

  // Textures are loaded imperatively rather than through Suspense: a suspended
  // scene can stay empty on a cold load if the loader promise is dropped during
  // a StrictMode double-mount. This always resolves to a visible globe.
  const [dayMap, setDayMap] = useState<THREE.Texture | null>(null);
  const [cloudMap, setCloudMap] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    const loader = new TextureLoader();
    let alive = true;
    loader.load("/textures/earth_atmos_2048.jpg", (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      if (alive) setDayMap(texture);
    }, undefined, (error) => {
      console.error("[EarthScene] day texture failed", error);
    });
    loader.load("/textures/earth_clouds_1024.png", (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      if (alive) setCloudMap(texture);
    });
    return () => {
      alive = false;
    };
  }, []);

  useFrame((state, delta) => {
    const target = progress.current;
    scanned.current += (target - scanned.current) * Math.min(1, delta * 3.2);
    const eased = scanned.current;

    if (group.current) {
      group.current.rotation.z = -0.32 + eased * 0.18;
      group.current.position.y = -eased * 0.18;
      group.current.scale.setScalar(1 + eased * 0.16);
    }
    if (!reduced) {
      if (earth.current) earth.current.rotation.y += delta * 0.035;
      if (clouds.current) clouds.current.rotation.y += delta * 0.048;
    }
    const camera = state.camera;
    camera.position.z = 5.9 - eased * 1.5;
    camera.position.y = 0.1 + eased * 0.5;
    camera.lookAt(0, 0, 0);
  });

  return (
    <group ref={group}>
      <mesh ref={earth}>
        <sphereGeometry args={[1.25, 96, 96]} />
        {/* The material is re-created when the texture arrives: three compiles the
            shader from the material at creation time, so a map assigned to an
            existing material is not sampled until it recompiles. */}
        {dayMap ? (
          <meshStandardMaterial
            key="day"
            map={dayMap}
            roughness={0.92}
            metalness={0}
            emissiveMap={dayMap}
            emissive="#ffffff"
            emissiveIntensity={0.22}
          />
        ) : (
          <meshStandardMaterial key="empty" color="#0e1e2b" roughness={1} metalness={0} />
        )}
      </mesh>
      <mesh ref={clouds}>
        <sphereGeometry args={[1.262, 64, 64]} />
        {cloudMap ? (
          <meshStandardMaterial
            key="clouds"
            map={cloudMap}
            transparent
            opacity={0.18}
            depthWrite={false}
            roughness={1}
          />
        ) : null}
      </mesh>
      <mesh>
        <sphereGeometry args={[1.34, 64, 64]} />
        <meshBasicMaterial color="#38ddf2" transparent opacity={0.045} side={THREE.BackSide} />
      </mesh>
      <Satellite />
    </group>
  );
}

export default function EarthScene({ progress, reduced = false }: EarthSceneProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(circle_at_50%_45%,#0d1d2a_0%,#0a1520_45%,#060a14_100%)]">
      <Canvas
        camera={{ position: [0, 0.1, 5.9], fov: 42 }}
        dpr={[1, 1.8]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        className="!absolute inset-0"
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[3.2, 1.8, 4.4]} intensity={2.1} color="#fff6e4" />
        <directionalLight position={[-4, -1.2, 2.4]} intensity={0.45} color="#38ddf2" />
        <Globe progress={progress} reduced={reduced} />
        <Stars />
      </Canvas>
    </div>
  );
}
