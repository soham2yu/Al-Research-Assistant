'use client';

import { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { vertexShader, fragmentShader } from '@/shaders/shaders';
import gsap from 'gsap';

interface ParticleOrbProps {
  audioAmplitude: number;
  aiState: number;
  isTextVisible?: boolean;
}

const PARTICLE_COUNT = 22000;
const AMBIENT_COUNT = 900;

export default function ParticleOrb({ audioAmplitude, aiState, isTextVisible = false }: ParticleOrbProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const coreRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const ambientRef = useRef<THREE.Points>(null);

  const scaleTarget = useRef({ scale: 1.0 });
  const splitTarget = useRef({ split: 0.0 });
  const rotationSpeedRef = useRef(1.0);

  useEffect(() => {
    const targetScale = aiState === 3 ? 0.92 : aiState === 2 ? 1.08 : 1.0;
    gsap.killTweensOf(scaleTarget.current);
    gsap.to(scaleTarget.current, {
      scale: targetScale,
      duration: 1.0,
      ease: 'power2.inOut',
    });

    const targetSplit = aiState === 2 ? 0.5 : 0.0;
    gsap.killTweensOf(splitTarget.current);
    gsap.to(splitTarget.current, {
      split: targetSplit,
      duration: 1.3,
      ease: 'power2.inOut',
    });
  }, [aiState]);

  useEffect(() => {
    gsap.to(rotationSpeedRef, {
      current: isTextVisible ? 0.3 : 1.0,
      duration: 1.0,
      ease: 'power2.inOut',
    });
  }, [isTextVisible]);

  // Spiral Neural Accretion Disk
  const { positions, sizes, randoms } = useMemo(() => {
    const count = PARTICLE_COUNT;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const randoms = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const arm = i % 3;
      const t = Math.pow(Math.random(), 1.25);
      const radius = 0.78 + t * 2.9;
      const spiralOffset = radius * 1.15 + (arm * Math.PI * 2) / 3;
      const scatter = (Math.random() - 0.5) * (0.45 + t * 1.1);
      const angle = spiralOffset + scatter;

      const thickness = 0.08 + 0.68 * Math.max(0, 1.0 - radius / 3.7);
      const warp = Math.sin(angle * 2.0) * 0.12;
      const y = (Math.random() - 0.5) * thickness * 1.45 + warp;

      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      const coreBoost = 1.05 - t * 0.4;
      sizes[i] = (Math.random() * 0.065 + 0.032) * coreBoost;

      randoms[i * 3] = Math.random();
      randoms[i * 3 + 1] = Math.random();
      randoms[i * 3 + 2] = Math.random();
    }

    return { positions, sizes, randoms };
  }, []);

  // Inward-drifting stardust
  const ambientData = useMemo(() => {
    const pos = new Float32Array(AMBIENT_COUNT * 3);
    const seed = new Float32Array(AMBIENT_COUNT);
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 4.2 + Math.random() * 5.0;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = r * Math.cos(phi);
      seed[i] = Math.random();
    }
    return { pos, seed };
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uAmplitude: { value: 0 },
      uState: { value: 0 },
      uScale: { value: 1.0 },
      uSplit: { value: 0.0 },
      uColorStart: { value: new THREE.Color('#7c3aed') },
      uColorEnd: { value: new THREE.Color('#38bdf8') },
    }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = t;
      materialRef.current.uniforms.uAmplitude.value = THREE.MathUtils.lerp(
        materialRef.current.uniforms.uAmplitude.value,
        audioAmplitude,
        0.12
      );
      materialRef.current.uniforms.uState.value = aiState;
      materialRef.current.uniforms.uScale.value = scaleTarget.current.scale;
      materialRef.current.uniforms.uSplit.value = splitTarget.current.split;
    }

    if (pointsRef.current) {
      const speed = rotationSpeedRef.current;
      pointsRef.current.rotation.y += 0.0018 * speed;
      pointsRef.current.rotation.x = 0.25 + Math.sin(t * 0.3) * 0.08 * speed;
    }

    if (coreRef.current) {
      const pulse = 1.0 + Math.sin(t * 2.4) * 0.08 + audioAmplitude * 0.28;
      coreRef.current.scale.setScalar(pulse);
      coreRef.current.rotation.y = t * 0.55;
      coreRef.current.rotation.x = t * 0.22;
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * 0.4;
      ring1Ref.current.rotation.x = Math.PI / 2.4 + Math.sin(t * 0.5) * 0.15;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.z = -t * 0.35;
      ring2Ref.current.rotation.y = Math.cos(t * 0.4) * 0.3;
    }

    if (ambientRef.current) {
      const posAttr = ambientRef.current.geometry.getAttribute('position');
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        const ix = i * 3;
        let x = arr[ix];
        let y = arr[ix + 1];
        let z = arr[ix + 2];
        const dist = Math.max(0.1, Math.sqrt(x * x + y * y + z * z));
        const speed = 0.012 + ambientData.seed[i] * 0.014;
        x += (-x / dist) * speed;
        y += (-y / dist) * speed;
        z += (-z / dist) * speed;
        if (dist < 0.85) {
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const r = 4.8 + Math.random() * 4.5;
          x = r * Math.sin(phi) * Math.cos(theta);
          y = r * Math.sin(phi) * Math.sin(theta);
          z = r * Math.cos(phi);
        }
        arr[ix] = x;
        arr[ix + 1] = y;
        arr[ix + 2] = z;
      }
      posAttr.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Layered 3D Neural Core + Geodesic Lattice + Orbital Gyro Rings */}
      <group ref={coreRef}>
        <mesh>
          <sphereGeometry args={[0.16, 24, 24]} />
          <meshBasicMaterial color="#e0e7ff" transparent opacity={0.22} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.38, 24, 24]} />
          <meshBasicMaterial color="#8b5cf6" transparent opacity={0.24} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.78, 24, 24]} />
          <meshBasicMaterial color="#4f46e5" transparent opacity={0.10} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
        <mesh>
          <icosahedronGeometry args={[0.62, 1]} />
          <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.26} blending={THREE.AdditiveBlending} depthWrite={false} />
        </mesh>
      </group>

      <mesh ref={ring1Ref}>
        <torusGeometry args={[1.45, 0.011, 8, 96]} />
        <meshBasicMaterial color="#a855f7" transparent opacity={0.48} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={ring2Ref} rotation={[Math.PI / 3, 0.4, 0]}>
        <torusGeometry args={[2.05, 0.010, 8, 96]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.38} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh rotation={[Math.PI / 2.6, -0.35, 0.2]}>
        <torusGeometry args={[2.65, 0.012, 8, 96]} />
        <meshBasicMaterial color="#6366f1" transparent opacity={0.24} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>

      {/* Spiral Accretion Particle Disk */}
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={PARTICLE_COUNT} array={positions} itemSize={3} />
          <bufferAttribute attach="attributes-aSize" count={PARTICLE_COUNT} array={sizes} itemSize={1} />
          <bufferAttribute attach="attributes-aRandom" count={PARTICLE_COUNT} array={randoms} itemSize={3} />
        </bufferGeometry>
        <shaderMaterial
          ref={materialRef}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          transparent={true}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Ambient Inward-Drifting Stardust */}
      <points ref={ambientRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={AMBIENT_COUNT} array={ambientData.pos} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial
          color="#a5b4fc"
          size={0.055}
          transparent={true}
          opacity={0.55}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          sizeAttenuation={true}
        />
      </points>
    </group>
  );
}
