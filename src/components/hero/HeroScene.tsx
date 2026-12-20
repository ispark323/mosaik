import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { WORK_TYPES } from '../../lib/content/schema';
import type { TypeCounts } from '../../lib/content/types';

const TILE_COUNT = 160;

function readTypeColors(): THREE.Color[] {
  const style = getComputedStyle(document.documentElement);
  return WORK_TYPES.map((t) => new THREE.Color(style.getPropertyValue(`--type-${t}`).trim() || '#888'));
}

/** Pick each tile's colour in proportion to how many works of each type exist. */
function weightedColors(counts: TypeCounts, palette: THREE.Color[], n: number): THREE.Color[] {
  const weights = WORK_TYPES.map((t) => counts[t] + 1);
  const sum = weights.reduce((a, b) => a + b, 0);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, () => {
    let r = rand() * sum;
    const i = weights.findIndex((w) => (r -= w) < 0);
    return palette[i === -1 ? 0 : i]!;
  });
}

function Tiles({ counts }: { counts: TypeCounts }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tiles = useMemo(() => {
    const palette = readTypeColors();
    const colors = weightedColors(counts, palette, TILE_COUNT);
    return colors.map((color, i) => {
      // Fibonacci sphere, flattened into a loose disc of tiles.
      const y = 1 - (i / (TILE_COUNT - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = i * 2.399963;
      return {
        color,
        base: new THREE.Vector3(Math.cos(theta) * radius * 4.2, y * 2.6, Math.sin(theta) * radius * 2),
        phase: i * 0.37,
        scale: 0.25 + ((i * 7919) % 100) / 260,
      };
    });
  }, [counts]);

  useFrame((state) => {
    const m = mesh.current;
    if (!m) return;
    const t = state.clock.elapsedTime;
    tiles.forEach((tile, i) => {
      dummy.position.set(
        tile.base.x + state.pointer.x * 0.4 * tile.scale,
        tile.base.y + Math.sin(t * 0.6 + tile.phase) * 0.15 + state.pointer.y * 0.3 * tile.scale,
        tile.base.z,
      );
      dummy.rotation.set(Math.sin(t * 0.3 + tile.phase) * 0.6, t * 0.2 + tile.phase, 0);
      dummy.scale.setScalar(tile.scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.rotation.y = t * 0.05 + state.pointer.x * 0.15;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, TILE_COUNT]}
      onUpdate={(m) => {
        tiles.forEach((tile, i) => m.setColorAt(i, tile.color));
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }}
    >
      <boxGeometry args={[1, 1, 0.12]} />
      <meshStandardMaterial roughness={0.35} metalness={0.1} />
    </instancedMesh>
  );
}

export default function HeroScene({ counts }: { counts: TypeCounts }) {
  return (
    <Canvas
      className="hero-canvas"
      camera={{ position: [0, 0, 8], fov: 45 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[4, 6, 5]} intensity={1.6} />
      <pointLight position={[-5, -3, 2]} intensity={20} />
      <Tiles counts={counts} />
    </Canvas>
  );
}
