/**
 * The one place in the book kept for a map.
 *
 * `mountSheet` is the whole of it: it is handed one empty element (`.bk-sheet`, sized by the page) and what to show,
 * and fills the element. Whoever brings a better map replaces the body of this function and nothing else; the book
 * passes it on as `BookContext.sheet`. It must never show where the player is.
 */
import { WORLD_HALF, type Land } from '../../nature/Land';
import type { Expedition } from '../../nature/Expedition';
import { valleyChart } from '../valleyChart';

export interface SheetView {
  /** Place to bring to the middle and mark, or null for the whole valley. */
  place: string | null;
}

export function mountSheet(land: Land, expedition: Expedition): (host: HTMLElement, view: SheetView) => void {
  const chart = valleyChart(land);
  return (host, view) => {
    const size = Math.floor(Math.min(host.clientWidth, host.clientHeight));
    if (size < 40) return;
    const canvas = document.createElement('canvas');
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.height = Math.round(size * dpr);
    canvas.style.width = canvas.style.height = `${size}px`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'A small chart of the valley with the places you know');
    host.replaceChildren(canvas);
    const g = canvas.getContext('2d')!;
    g.scale(dpr, dpr);
    const half = view.place ? 260 : WORLD_HALF;
    const at = view.place ? land.places.find((p) => p.id === view.place) : undefined;
    const clamp = (v: number) => Math.max(-WORLD_HALF + half, Math.min(WORLD_HALF - half, v));
    const [cx, cz] = [clamp(at?.x ?? 0), clamp(at?.z ?? 0)];
    const map = (x: number, z: number): [number, number] => [((x - cx + half) / (half * 2)) * size, ((z - cz + half) / (half * 2)) * size];
    const [x0, y0] = map(-WORLD_HALF, -WORLD_HALF);
    const [x1, y1] = map(WORLD_HALF, WORLD_HALF);
    g.drawImage(chart(), x0, y0, x1 - x0, y1 - y0);
    for (const e of expedition.logbook.entries) {
      if (e.kind === 'place') continue;
      for (const s of expedition.logbook.dataFor(e)?.sites ?? []) {
        const [x, y] = map(s.x, s.z);
        g.fillStyle = 'rgba(92, 112, 66, 0.55)';
        g.beginPath();
        g.arc(x, y, size / 260, 0, Math.PI * 2);
        g.fill();
      }
    }
    const font = Math.max(12, size / 38);
    g.font = `italic ${font}px Georgia, serif`;
    g.textBaseline = 'middle';
    const shown = land.places.filter((p) => expedition.visited.has(p.id) || expedition.revealed.has(p.id));
    const dot = font * 0.42;
    const boxes = shown.map((p): [number, number, number, number] => {
      const [x, y] = map(p.x, p.z);
      return [x - dot - 1, y - dot - 1, dot * 2 + 2, dot * 2 + 2];
    });
    for (const p of shown) {
      const visited = expedition.visited.has(p.id);
      const [x, y] = map(p.x, p.z);
      if (x < 0 || y < 0 || x > size || y > size) continue;
      g.strokeStyle = visited ? '#5a3f24' : 'rgba(90, 63, 36, 0.65)';
      g.lineWidth = p.id === view.place ? 2.4 : 1.3;
      g.setLineDash(visited ? [] : [3, 3]);
      g.beginPath();
      g.arc(x, y, dot, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      if (visited) {
        g.fillStyle = '#8a5a32';
        g.beginPath();
        g.arc(x, y, dot * 0.45, 0, Math.PI * 2);
        g.fill();
      }
      const w = g.measureText(p.name).width;
      const h = font * 1.15;
      // First spot around the marker where the name covers no other.
      const spots: Array<[number, number]> = [[x + dot * 1.6, y], [x - dot * 1.6 - w, y], [x - w / 2, y - h], [x - w / 2, y + h], [x + dot, y - h * 0.8], [x + dot, y + h * 0.8]];
      const free = spots.find(([lx, ly]) => lx > 2 && lx + w < size - 2 && boxes.every(([bx, by, bw, bh]) => lx > bx + bw || lx + w < bx || ly - h / 2 > by + bh || ly + h / 2 < by)) ?? spots[x + dot * 2 + w > size ? 1 : 0];
      boxes.push([free[0], free[1] - h / 2, w, h]);
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(236, 227, 203, 0.85)';
      g.strokeText(p.name, free[0], free[1]);
      g.fillStyle = visited ? '#2c261c' : '#6b5f49';
      g.fillText(p.name, free[0], free[1]);
    }
  };
}
