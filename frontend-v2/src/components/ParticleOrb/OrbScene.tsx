"use client";

import React from 'react';
import { Canvas } from '@react-three/fiber';
import ParticleOrb from './ParticleOrb';

type Props = {
  audioAmplitude: number;
  aiState: number;
  isTextVisible?: boolean;
};

export default function OrbScene({ audioAmplitude, aiState, isTextVisible = false }: Props) {
  return (
    <div className="w-full h-full relative">
      <Canvas
        style={{ width: '100%', height: '100%', display: 'block' }}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        dpr={[1, 2]}
        camera={{ position: [0, 1.5, 6.8], fov: 46 }}
      >
        <ambientLight intensity={0.6} />
        <ParticleOrb audioAmplitude={audioAmplitude} aiState={aiState} isTextVisible={isTextVisible} />
      </Canvas>
    </div>
  );
}
