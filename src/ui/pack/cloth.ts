/** Waxed canvas, leather, linen and card, painted once into small tiles that repeat. */

type Rgb = readonly [number, number, number];

const SIZE = 192;

/** Smooth noise that meets itself at the edges of the tile. */
function noise(cells: number, seed: number): (x: number, y: number) => number {
  const at = (i: number, j: number) => {
    const n = Math.sin(((i + cells) % cells) * 127.1 + ((j + cells) % cells) * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  return (x, y) => {
    const u = (x / SIZE) * cells;
    const v = (y / SIZE) * cells;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const s = (u - i) ** 2 * (3 - 2 * (u - i));
    const t = (v - j) ** 2 * (3 - 2 * (v - j));
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

function tile(base: Rgb, shade: (x: number, y: number) => number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  const img = g.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = shade(x, y);
      img.data.set([base[0] * k, base[1] * k, base[2] * k, 255], (y * SIZE + x) * 4);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Threads over and under, `n` pixels wide. */
const weave = (x: number, y: number, n: number) => {
  const over = (Math.floor(x / n) + Math.floor(y / n)) % 2 === 0;
  const across = ((over ? y : x) % n) / Math.max(1, n - 1);
  return (over ? 0.035 : -0.035) + (across - 0.5) * -0.05;
};

/** Paints the cloths and hands them to the stylesheet as `--pk-canvas`, `--pk-leather`, `--pk-linen` and `--pk-card`. */
export function layCloth(): void {
  const wax = noise(3, 1);
  const crease = noise(6, 2);
  const nap = noise(48, 3);
  const slub = noise(96, 4);
  const pores = noise(64, 5);
  const wrinkle = noise(24, 6);
  const fibre = noise(80, 7);
  const cloths = {
    canvas: tile([104, 95, 66], (x, y) => 0.86 + wax(x, y) * 0.2 + (Math.abs(crease(x, y) - 0.5) < 0.03 ? 0.03 : 0) + (nap(x, y) - 0.5) * 0.09 + (slub(x * 0.25, y) - 0.5) * 0.06 + weave(x, y, 2)),
    leather: tile([92, 58, 34], (x, y) => 0.82 + wax(y, x) * 0.24 + (wrinkle(x, y) - 0.5) * 0.16 - Math.max(0, pores(x, y) - 0.66) * 0.5),
    linen: tile([222, 208, 172], (x, y) => 0.95 + (wax(x, y) - 0.5) * 0.06 + (nap(x, y) - 0.5) * 0.05 + weave(x, y, 2) * 0.8),
    card: tile([228, 208, 164], (x, y) => 0.96 + (wax(x, y) - 0.5) * 0.09 + (fibre(x * 0.3, y) - 0.5) * 0.07 - Math.max(0, slub(x, y) - 0.88) * 0.5),
  };
  for (const [name, c] of Object.entries(cloths)) {
    c.toBlob((b) => b && document.documentElement.style.setProperty(`--pk-${name}`, `url(${URL.createObjectURL(b)})`));
  }
}
