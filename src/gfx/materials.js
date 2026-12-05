import * as THREE from 'three';
import { plateTexture, woodTexture, crackTexture, hazardTexture, glowTexture, clockFaceTexture } from './textures.js';

let M = null;
export function getMaterials() {
  if (M) return M;
  const plate = plateTexture();
  const wood = woodTexture();
  const crack = crackTexture();
  const hazard = hazardTexture();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  M = {
    tex: { plate, wood, crack, hazard, glow: glowTexture(), clock: clockFaceTexture() },
    brass: std({ color: 0xd9a64a, metalness: 0.92, roughness: 0.34, map: plate, bumpMap: plate, bumpScale: 0.6 }),
    copper: std({ color: 0xc8744a, metalness: 0.9, roughness: 0.38, map: plate, bumpMap: plate, bumpScale: 0.6 }),
    stone: std({ color: 0x8c8276, metalness: 0.45, roughness: 0.6, map: plate, bumpMap: plate, bumpScale: 0.9 }),
    iron: std({ color: 0x45434a, metalness: 0.75, roughness: 0.5, map: plate, bumpMap: plate, bumpScale: 0.7 }),
    wood: std({ color: 0xfff2e0, metalness: 0.0, roughness: 0.72, map: wood, bumpMap: wood, bumpScale: 0.5 }),
    red: std({ color: 0xa8321f, metalness: 0.45, roughness: 0.42, map: plate }),
    hazard: std({ color: 0xffffff, metalness: 0.3, roughness: 0.5, map: hazard }),
    crumble: std({ color: 0xc9b89a, metalness: 0.35, roughness: 0.7, map: crack, bumpMap: crack, bumpScale: 1.2 }),
    glass: std({ color: 0x5ff2dc, metalness: 0.35, roughness: 0.18, emissive: 0x16b39a, emissiveIntensity: 0.85, transparent: true, opacity: 0.82, map: plate }),
    glassRim: std({ color: 0xbffff4, emissive: 0x3fffe0, emissiveIntensity: 1.3, metalness: 0.2, roughness: 0.3 }),
    gold: std({ color: 0xffd36b, metalness: 1.0, roughness: 0.18, emissive: 0x7a4b00, emissiveIntensity: 0.55 }),
    bronze: std({ color: 0xc7864f, metalness: 0.95, roughness: 0.3, emissive: 0x3a1a00, emissiveIntensity: 0.4 }),
    lampOff: std({ color: 0x4a3a22, emissive: 0x1a1006, metalness: 0.2, roughness: 0.4 }),
    lampOn: std({ color: 0xfff0c0, emissive: 0xffb43a, emissiveIntensity: 2.2, metalness: 0.0, roughness: 0.3 }),
    ivory: std({ color: 0xffffff, map: null, metalness: 0.1, roughness: 0.5 }),
    eye: new THREE.MeshBasicMaterial({ color: 0x8ff6ff }),
    dark: std({ color: 0x1c1712, metalness: 0.6, roughness: 0.6 }),
    bg: std({ color: 0x9a7240, metalness: 0.85, roughness: 0.45, map: plate }),
    bgCopper: std({ color: 0x9a5434, metalness: 0.85, roughness: 0.45, map: plate }),
  };
  M.clockFace = std({ color: 0xffffff, map: M.tex.clock, metalness: 0.05, roughness: 0.5 });
  return M;
}

// Bump mapping is cheap on real GPUs but very costly in software rasterisers; only use it on High.
export function setBump(on) {
  const m = getMaterials();
  for (const k of Object.keys(m)) {
    const mat = m[k];
    if (!mat || !mat.isMaterial) continue;
    if (mat.userData.bump === undefined) mat.userData.bump = mat.bumpMap || null;
    const want = on ? mat.userData.bump : null;
    if (mat.bumpMap !== want) { mat.bumpMap = want; mat.needsUpdate = true; }
  }
}

export function matFor(name, immune) {
  const m = getMaterials();
  if (immune) return m.glass;
  return m[name] || m.brass;
}
