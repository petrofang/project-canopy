import * as THREE from 'three/webgpu';

/** Tools kept for looking and measuring, as simple shapes for the lower right of the view. */
export type FieldKind = 'loupe' | 'borer' | 'tape' | 'ear' | 'tracks';

type Mat = (color: number, roughness?: number, metalness?: number) => THREE.MeshStandardMaterial;
type Add = (geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], r?: [number, number, number]) => THREE.Mesh;

export function buildFieldTool(kind: FieldKind, add: Add, mat: Mat): void {
  const steel = mat(0x9a9c9e, 0.35, 0.8);
  const brass = mat(0xa8874e, 0.4, 0.7);
  switch (kind) {
    case 'loupe':
      add(new THREE.TorusGeometry(0.034, 0.006, 8, 28), steel, [-0.02, 0.05, 0], [0.2, 0.5, 0]);
      add(new THREE.CylinderGeometry(0.032, 0.032, 0.006, 24), Object.assign(mat(0xcfe0e2, 0.05), { transparent: true, opacity: 0.35 }), [-0.02, 0.05, 0], [Math.PI / 2 + 0.2, 0, 0.5]);
      add(new THREE.CapsuleGeometry(0.02, 0.06, 4, 12).scale(1, 1, 0.45), mat(0x2c2622, 0.7), [0.02, -0.025, 0], [0, 0.5, 0.6]);
      break;
    case 'borer':
      add(new THREE.CylinderGeometry(0.013, 0.013, 0.27, 12), mat(0x35506e, 0.45, 0.4), [0, 0.1, 0], [0, 0, Math.PI / 2]);
      add(new THREE.CylinderGeometry(0.0065, 0.0065, 0.36, 10), steel, [0, -0.08, 0]);
      add(new THREE.ConeGeometry(0.0085, 0.04, 10), steel, [0, -0.27, 0], [Math.PI, 0, 0]);
      add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 12), steel, [0, 0.1, 0]);
      break;
    case 'tape':
      add(new THREE.CylinderGeometry(0.052, 0.052, 0.026, 28), mat(0x7c3a26, 0.65), [0, 0, 0], [Math.PI / 2, 0, 0.3]);
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.034, 16), brass, [0, 0, 0], [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.12, 0.013, 0.0012), mat(0xe4d9b6, 0.7), [0.07, -0.05, 0.004], [0, 0, -0.1]);
      break;
    case 'ear':
      add(new THREE.CylinderGeometry(0.012, 0.075, 0.24, 24, 1, true), Object.assign(brass.clone(), { side: THREE.DoubleSide }), [0, 0.02, -0.02], [-1.1, 0, 0]);
      add(new THREE.TorusGeometry(0.075, 0.004, 8, 30), brass, [0, -0.035, -0.125], [0.47, 0, 0]);
      break;
    case 'tracks':
      add(new THREE.BoxGeometry(0.17, 0.062, 0.0025), mat(0xe9e2cb, 0.8), [-0.02, 0, 0], [-0.5, 0.15, 0.12]);
      for (let i = 0; i < 9; i++) add(new THREE.BoxGeometry(0.0018, i % 2 ? 0.012 : 0.02, 0.001), mat(0x2b2620, 0.9), [-0.094 + i * 0.0182, 0.016 + i * 0.0022, 0.012], [-0.5, 0.15, 0.12]);
      break;
  }
}
