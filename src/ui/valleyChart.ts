import { VERTICAL_SCALE, WORLD_HALF, type Land } from '../nature/Land';

const SIZE = 300;
/** Height (m of land) between contours. */
const CONTOUR = 100 / VERTICAL_SCALE;

/** A small shaded chart of the valley, painted once and reused beneath the logbook's place and sighting maps. */
export function valleyChart(land: Land): () => HTMLCanvasElement {
  let canvas: HTMLCanvasElement | null = null;
  return () => {
    if (canvas) return canvas;
    canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d')!;
    const img = g.createImageData(SIZE, SIZE);
    const step = (WORLD_HALF * 2) / SIZE;
    const h = new Float32Array((SIZE + 1) * (SIZE + 1));
    for (let j = 0; j <= SIZE; j++) for (let i = 0; i <= SIZE; i++) h[j * (SIZE + 1) + i] = land.height(-WORLD_HALF + i * step, -WORLD_HALF + j * step);
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const k = j * (SIZE + 1) + i;
        const x = -WORLD_HALF + i * step;
        const z = -WORLD_HALF + j * step;
        const slope = (h[k] - h[k + 1] + h[k] - h[k + SIZE + 1]) / step;
        const line = Math.floor(h[k] / CONTOUR) !== Math.floor(h[k + 1] / CONTOUR) || Math.floor(h[k] / CONTOUR) !== Math.floor(h[k + SIZE + 1] / CONTOUR);
        const wet = land.waterAt(x, z) !== null;
        const shade = 1 + Math.max(-0.16, Math.min(0.1, slope * 0.22));
        const [r, gr, b] = wet ? [142, 170, 178] : line ? [176, 146, 108] : [226, 218, 188];
        img.data.set([r * shade, gr * shade, b * shade, 255], (j * SIZE + i) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  };
}
