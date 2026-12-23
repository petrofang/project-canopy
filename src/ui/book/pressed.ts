/** Leaves pressed between the pages: a real outline of the species, dried brown, held down with a strip of tape. */
import { leafOutline, type LeafKind } from '../../world/trees/LeafShapes';
import { drawSpecimen } from '../../world/trees/LeafAtlas';

/** Colours a few weeks between the pages leave: base, edge. */
const DRIED: Partial<Record<LeafKind, [string, string]>> = {
  maple: ['#a8603a', '#7d4027'],
  redOak: ['#8c5a38', '#643c24'],
  beech: ['#b98a52', '#8c6236'],
  birch: ['#b89a4e', '#8d7234'],
  elm: ['#9a8a4c', '#6f6232'],
  alder: ['#7f8455', '#565c38'],
};

function sized(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  return { g, w, h };
}

/** Paints the leaf named in `data-leaf`. */
export function paintLeaf(canvas: HTMLCanvasElement): void {
  const at = sized(canvas);
  const kind = canvas.dataset.leaf as LeafKind;
  if (!at) return;
  const { g, w, h } = at;
  const shape = leafOutline(kind);
  if (!DRIED[kind]) {
    drawSpecimen(g, kind, w, h);
    return;
  }
  const [base, edge] = DRIED[kind]!;
  const size = Math.min(w, h) * 0.78;
  g.translate(w / 2 - size * 0.08, h / 2 + size * 0.42);
  g.rotate(0.2);
  const path = new Path2D();
  shape.poly.forEach(([x, y], i) => (i ? path.lineTo(x * size, -y * size) : path.moveTo(x * size, -y * size)));
  path.closePath();
  g.save();
  g.shadowColor = 'rgba(70, 45, 20, 0.35)';
  g.shadowBlur = size * 0.03;
  g.shadowOffsetX = size * 0.012;
  g.shadowOffsetY = size * 0.018;
  g.fillStyle = base;
  g.fill(path);
  g.restore();
  g.save();
  g.clip(path);
  const glow = g.createRadialGradient(0, -size * 0.45, size * 0.05, 0, -size * 0.45, size * 0.72);
  glow.addColorStop(0, 'rgba(255, 226, 160, 0.34)');
  glow.addColorStop(0.65, 'rgba(255, 226, 160, 0)');
  glow.addColorStop(1, edge);
  g.fillStyle = glow;
  g.fillRect(-size, -size * 1.2, size * 2, size * 1.5);
  // Blotches where the damp got to it.
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const r = Math.sqrt(i / 26) * size * 0.55;
    g.fillStyle = i % 3 ? 'rgba(70, 36, 18, 0.09)' : 'rgba(255, 224, 160, 0.09)';
    g.beginPath();
    g.ellipse(Math.cos(a) * r, -size * 0.45 + Math.sin(a) * r, size * (0.02 + (i % 5) * 0.012), size * 0.02, a, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(60, 30, 16, 0.5)';
  g.lineCap = 'round';
  shape.veins.forEach(([from, to], i) => {
    g.lineWidth = Math.max(0.6, size * (i ? 0.0055 : 0.011));
    g.beginPath();
    g.moveTo(from[0] * size, -from[1] * size);
    g.lineTo(to[0] * size, -to[1] * size);
    g.stroke();
  });
  g.restore();
  g.strokeStyle = edge;
  g.lineWidth = Math.max(1, size * 0.013);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(size * 0.015, size * 0.1, -size * 0.03, size * 0.19);
  g.stroke();
  // The tape across the stalk.
  g.translate(-size * 0.005, size * 0.1);
  g.rotate(-0.34);
  g.fillStyle = 'rgba(222, 208, 160, 0.72)';
  g.fillRect(-size * 0.17, -size * 0.035, size * 0.34, size * 0.075);
  g.fillStyle = 'rgba(255, 255, 255, 0.16)';
  g.fillRect(-size * 0.17, -size * 0.035, size * 0.34, size * 0.02);
}

/** Paints a sprig of the tree named in `data-specimen`. */
export function paintSpecimen(canvas: HTMLCanvasElement): void {
  const at = sized(canvas);
  if (at) drawSpecimen(at.g, canvas.dataset.specimen as LeafKind, at.w, at.h);
}
