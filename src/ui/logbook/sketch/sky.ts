import catalogue from '../../../data/stars.json';
import type { SkyRecord } from '../../../nature/types';

const RAD = Math.PI / 180;
const STARS = catalogue.stars as number[][];

/** A star chart in ink: the figure as it looks facing south, north at the top and east to the left. */
export function drawSky(g: CanvasRenderingContext2D, r: SkyRecord, width: number, height: number, silhouette: boolean): void {
  g.save();
  const ink = silhouette ? 'rgba(90, 80, 62, 0.28)' : '#2e3644';
  if (!r.lines.length) {
    const radius = Math.min(width, height) * 0.3;
    g.translate(width / 2, height / 2);
    g.beginPath();
    g.arc(0, 0, radius, 0, Math.PI * 2);
    g.fillStyle = silhouette ? 'rgba(90, 80, 62, 0.16)' : '#efe9d6';
    g.fill();
    g.strokeStyle = ink;
    g.lineWidth = Math.max(1, radius * 0.02);
    g.stroke();
    if (!silhouette) {
      g.clip();
      g.fillStyle = 'rgba(96, 98, 108, 0.42)';
      // The dark seas, roughly where the naked eye finds them.
      for (const [x, y, a, b, t] of [[-0.3, -0.38, 0.3, 0.24, 0.2], [0.22, -0.32, 0.2, 0.17, 0], [0.42, -0.08, 0.25, 0.18, 0.5], [0.68, -0.3, 0.09, 0.13, 0], [-0.58, -0.02, 0.24, 0.42, 0.1], [-0.2, 0.36, 0.24, 0.17, 0.2], [0.55, 0.2, 0.17, 0.14, 0]]) {
        g.beginPath();
        g.ellipse(x * radius, y * radius, a * radius, b * radius, t, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
    return;
  }
  const used = [...new Set(r.lines.flat())];
  const vec = (i: number) => {
    const [, ra, dec] = STARS[i];
    return [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
  };
  const c = used.map(vec).reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]);
  const len = Math.hypot(...c);
  const [cx, cy, cz] = c.map((v) => v / len);
  const flat = Math.hypot(cx, cy) || 1e-6;
  const east = [-cy / flat, cx / flat, 0];
  const north = [-cz * (cx / flat), -cz * (cy / flat), flat];
  const project = (i: number): [number, number] => {
    const v = vec(i);
    const k = 1 / (1 + v[0] * cx + v[1] * cy + v[2] * cz);
    return [-(v[0] * east[0] + v[1] * east[1]) * k, -(v[0] * north[0] + v[1] * north[1] + v[2] * north[2]) * k];
  };
  const pts = new Map(used.map((i) => [i, project(i)]));
  const xs = [...pts.values()].map((p) => p[0]);
  const ys = [...pts.values()].map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((width * 0.74) / Math.max(1e-3, x1 - x0), (height * 0.74) / Math.max(1e-3, y1 - y0));
  const at = (p: [number, number]): [number, number] => [width / 2 + (p[0] - (x0 + x1) / 2) * scale, height / 2 + (p[1] - (y0 + y1) / 2) * scale];
  const unit = Math.min(width, height) / 100;
  g.strokeStyle = silhouette ? ink : 'rgba(60, 76, 110, 0.55)';
  g.lineWidth = unit * 0.7;
  for (const [a, b] of r.lines) {
    g.beginPath();
    g.moveTo(...at(pts.get(a)!));
    g.lineTo(...at(pts.get(b)!));
    g.stroke();
  }
  g.fillStyle = ink;
  for (const [i, p] of pts) {
    g.beginPath();
    g.arc(...at(p), unit * Math.max(0.9, 3.4 - STARS[i][3] * 0.55), 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}
