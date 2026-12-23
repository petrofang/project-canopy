import { kickNetSample, waterQualityLabel } from '../sim/Diagnostics';
import type { Tile } from '../sim/Types';

interface Organism {
  kind: string;
  x: number;
  y: number;
  heading: number;
  speed: number;
  phase: number;
  scale: number;
  burst: number;
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  hue: string;
}

const SIZE = 460;
const R = SIZE / 2 - 14;

export class MicroscopeModal {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly info: HTMLElement;
  private organisms: Organism[] = [];
  private particles: Particle[] = [];
  private raf = 0;
  private last = 0;
  private open = false;
  /** Fired after the eyepiece closes (used to recapture the mouse). */
  onClose: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'microscope-backdrop hidden';
    this.root.innerHTML = `
      <div class="microscope glass">
        <button class="close" title="Close (Esc)">✕</button>
        <h2>Kick-Net Sample · Dark-field ×40</h2>
        <div class="microscope-body">
          <div class="eyepiece"><canvas width="${SIZE}" height="${SIZE}"></canvas></div>
          <div class="microscope-info"></div>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.info = this.root.querySelector('.microscope-info')!;
    this.root.querySelector('.close')!.addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open) this.close();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  show(tile: Tile): void {
    if (!tile.water) return;
    const w = tile.water;
    const sample = kickNetSample(tile);
    const rand = (() => {
      let s = tile.x * 7919 + tile.z * 104729 + 1;
      return () => ((s = (s * 16807) % 2147483647) / 2147483647);
    })();
    this.organisms = [];
    for (const spec of sample) {
      for (let i = 0; i < spec.count; i++) {
        const a = rand() * Math.PI * 2;
        const d = rand() * R * 0.75;
        this.organisms.push({
          kind: spec.speciesId,
          x: Math.cos(a) * d,
          y: Math.sin(a) * d,
          heading: rand() * Math.PI * 2,
          speed: spec.speciesId === 'midge_larva' ? 10 : spec.speciesId === 'caddisfly_larva' ? 5 : 14,
          phase: rand() * 10,
          scale: 0.85 + rand() * 0.35,
          burst: 0,
        });
      }
    }
    this.particles = [];
    const silt = Math.round(40 + w.turbidity * 380);
    for (let i = 0; i < silt; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * R;
      this.particles.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r: 0.6 + rand() * (1 + w.turbidity * 2.2),
        vx: (rand() - 0.5) * 6,
        vy: (rand() - 0.5) * 6,
        alpha: 0.15 + rand() * 0.45,
        hue: rand() < w.turbidity ? '176,140,90' : rand() < 0.5 ? '150,210,190' : '210,220,200',
      });
    }

    const counts = sample.map((s) => `<li class="tol-${s.tolerance}"><b>${s.count}×</b> ${s.name} <span class="muted">(${s.tolerance})</span></li>`).join('');
    this.info.innerHTML = `
      <div class="wq-badge wq-${waterQualityLabel(w).toLowerCase()}">${waterQualityLabel(w)}</div>
      <dl class="readings">
        <dt>Reach</dt><dd>(${tile.x}, ${tile.z})${tile.hasRiffle ? ' · riffle' : ''}</dd>
        <dt>Temp</dt><dd>${w.tempC.toFixed(1)} °C</dd>
        <dt>Diss. O₂</dt><dd>${w.dissolvedOxygen.toFixed(2)} mg/L</dd>
        <dt>In high summer</dt><dd>${w.summerC.toFixed(0)} °C, ${w.summerDO.toFixed(1)} mg/L</dd>
        <dt>Turbidity</dt><dd>${w.turbidity.toFixed(2)}</dd>
        <dt>Flow</dt><dd>${w.flow.toFixed(2)}</dd>
      </dl>
      <h3>Specimens</h3>
      <ul class="specimens">${counts || '<li class="muted">No macroinvertebrates — only silt.</li>'}</ul>
      <p class="muted small">They live here all year, so it is the hottest weeks that decide who they are. Tolerant taxa (midges) signal degraded water; sensitive taxa (dragonfly & stonefly nymphs) signal recovery.</p>`;

    this.root.classList.remove('hidden');
    this.open = true;
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt, now / 1000);
      this.draw(now / 1000);
      if (this.open) this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    cancelAnimationFrame(this.raf);
    this.root.classList.add('hidden');
    this.onClose?.();
  }

  private step(dt: number, t: number): void {
    for (const p of this.particles) {
      p.vx += (Math.random() - 0.5) * 8 * dt;
      p.vy += (Math.random() - 0.5) * 8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x * p.x + p.y * p.y > R * R) {
        p.x *= -0.95;
        p.y *= -0.95;
      }
    }
    for (const o of this.organisms) {
      o.heading += Math.sin(t * 0.7 + o.phase) * 0.6 * dt;
      if (o.kind === 'dragonfly_nymph') {
        // Jet-propulsion: expels water from its rectum in short bursts.
        o.burst = Math.max(0, o.burst - dt * 2);
        if (Math.random() < dt * 0.25) o.burst = 1;
      }
      const dist = Math.hypot(o.x, o.y);
      if (dist > R - 40) {
        const toCenter = Math.atan2(-o.y, -o.x);
        let diff = toCenter - o.heading;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        o.heading += diff * Math.min(1, dt * 2.5);
      }
      const v = o.speed * (1 + o.burst * 5) * (o.kind === 'midge_larva' ? 0.6 + Math.abs(Math.sin(t * 6 + o.phase)) : 1);
      o.x += Math.cos(o.heading) * v * dt;
      o.y += Math.sin(o.heading) * v * dt;
    }
  }

  private draw(t: number): void {
    const g = this.canvas.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, SIZE, SIZE);
    g.translate(SIZE / 2, SIZE / 2);

    g.save();
    g.beginPath();
    g.arc(0, 0, R, 0, Math.PI * 2);
    g.clip();
    const bg = g.createRadialGradient(0, 0, 0, 0, 0, R);
    bg.addColorStop(0, '#0f1714');
    bg.addColorStop(0.7, '#070b0a');
    bg.addColorStop(1, '#000');
    g.fillStyle = bg;
    g.fillRect(-R, -R, R * 2, R * 2);

    for (const p of this.particles) {
      g.fillStyle = `rgba(${p.hue},${p.alpha})`;
      g.beginPath();
      g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
    }

    for (const o of this.organisms) {
      g.save();
      g.translate(o.x, o.y);
      g.rotate(o.heading);
      g.scale(o.scale, o.scale);
      switch (o.kind) {
        case 'midge_larva':
          this.drawMidge(g, t, o);
          break;
        case 'caddisfly_larva':
          this.drawCaddis(g, t, o);
          break;
        case 'dragonfly_nymph':
          this.drawDragonNymph(g, t, o);
          break;
        case 'stonefly_larva':
          this.drawStonefly(g, t, o);
          break;
      }
      g.restore();
    }

    // Vignette, reticle and scale bar.
    const vig = g.createRadialGradient(0, 0, R * 0.6, 0, 0, R);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.85)');
    g.fillStyle = vig;
    g.fillRect(-R, -R, R * 2, R * 2);
    g.strokeStyle = 'rgba(180, 255, 220, 0.12)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-R, 0);
    g.lineTo(R, 0);
    g.moveTo(0, -R);
    g.lineTo(0, R);
    g.stroke();
    g.restore();

    g.strokeStyle = 'rgba(200, 255, 230, 0.6)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(R - 110, R - 40);
    g.lineTo(R - 50, R - 40);
    g.stroke();
    g.fillStyle = 'rgba(200, 255, 230, 0.7)';
    g.font = '11px system-ui';
    g.fillText('1 mm', R - 95, R - 46);

    g.lineWidth = 10;
    g.strokeStyle = '#1b1f1e';
    g.beginPath();
    g.arc(0, 0, R + 4, 0, Math.PI * 2);
    g.stroke();
  }

  /** Blood-red chironomid: thrashing figure-of-eight body. */
  private drawMidge(g: CanvasRenderingContext2D, t: number, o: Organism): void {
    const segs = 13;
    const len = 46;
    const thrash = Math.sin(t * 7 + o.phase);
    g.shadowColor = 'rgba(255, 40, 40, 0.8)';
    g.shadowBlur = 10;
    g.lineCap = 'round';
    let px = 0;
    let py = 0;
    for (let i = 0; i < segs; i++) {
      const u = i / (segs - 1);
      const x = len / 2 - u * len;
      const y = Math.sin(u * Math.PI * 2 + t * 9 + o.phase) * 7 * thrash * (0.3 + u);
      if (i > 0) {
        g.strokeStyle = i % 2 ? '#d42a2e' : '#b81c22';
        g.lineWidth = 5.5 - u * 2;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
      }
      px = x;
      py = y;
    }
    g.shadowBlur = 0;
    g.fillStyle = '#5a1a10';
    g.beginPath();
    g.arc(len / 2 + 2, 0, 3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e6555a';
    g.beginPath();
    g.arc(-len / 2, Math.sin(t * 9 + o.phase) * 2, 2, 0, Math.PI * 2);
    g.fill();
  }

  /** Case-building caddis with head and legs protruding from a pebble tube. */
  private drawCaddis(g: CanvasRenderingContext2D, t: number, o: Organism): void {
    g.shadowColor = 'rgba(220, 200, 160, 0.4)';
    g.shadowBlur = 6;
    g.fillStyle = '#6b5a42';
    g.beginPath();
    g.roundRect(-30, -9, 44, 18, 8);
    g.fill();
    g.shadowBlur = 0;
    for (let i = 0; i < 16; i++) {
      g.fillStyle = ['#8f8170', '#a5927a', '#5b4b3a', '#b3a58f'][i % 4];
      g.beginPath();
      g.ellipse(-26 + ((i * 11) % 38), -5 + ((i * 7) % 11), 3.4, 2.4, i, 0, Math.PI * 2);
      g.fill();
    }
    const legWave = Math.sin(t * 5 + o.phase);
    g.strokeStyle = '#d9c08a';
    g.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(16 + i * 2, s * 3);
        g.lineTo(22 + i * 3 + legWave * 2 * s, s * (11 + i));
        g.stroke();
      }
    }
    g.fillStyle = '#e8d39a';
    g.beginPath();
    g.ellipse(20, 0, 6, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3a2a12';
    g.beginPath();
    g.ellipse(24, 0, 3, 3.5, 0, 0, Math.PI * 2);
    g.fill();
  }

  /** Clubtail nymph: broad segmented abdomen, big eyes, six jointed legs. */
  private drawDragonNymph(g: CanvasRenderingContext2D, t: number, o: Organism): void {
    g.shadowColor = 'rgba(190, 220, 140, 0.45)';
    g.shadowBlur = 8;
    const stride = Math.sin(t * 6 + o.phase);
    g.strokeStyle = '#a39a62';
    g.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) {
        const phase = stride * (i % 2 ? 1 : -1) * s;
        const bx = 8 - i * 7;
        g.beginPath();
        g.moveTo(bx, s * 6);
        g.lineTo(bx + 4 + phase * 3, s * 16);
        g.lineTo(bx - 4 + phase * 5, s * 25);
        g.stroke();
      }
    }
    g.fillStyle = '#6f6a3a';
    g.beginPath();
    g.ellipse(-18, 0, 22, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(30, 25, 10, 0.6)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.ellipse(-18, 0, 22 - i * 3.5, 12 - i * 1.2, 0, Math.PI * 0.35, Math.PI * 0.65);
      g.stroke();
      g.beginPath();
      g.moveTo(-6 - i * 6, -11 + Math.abs(i - 2.5));
      g.lineTo(-6 - i * 6, 11 - Math.abs(i - 2.5));
      g.stroke();
    }
    g.fillStyle = '#7d7746';
    g.beginPath();
    g.ellipse(6, 0, 9, 8, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#7a6f3a';
    g.beginPath();
    g.ellipse(-6, 4, 6, 3, 0.3, 0, Math.PI * 2);
    g.ellipse(-6, -4, 6, 3, -0.3, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#84804c';
    g.beginPath();
    g.ellipse(16, 0, 6, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2b2a14';
    g.beginPath();
    g.arc(18, -6, 3.5, 0, Math.PI * 2);
    g.arc(18, 6, 3.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#c7bd7a';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(-40, 0);
    g.lineTo(-46 - o.burst * 6, -3);
    g.moveTo(-40, 0);
    g.lineTo(-46 - o.burst * 6, 3);
    g.stroke();
    if (o.burst > 0.2) {
      g.fillStyle = `rgba(200, 240, 255, ${o.burst * 0.35})`;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.arc(-48 - i * 6, Math.sin(i * 2 + t * 10) * 3, 2 - i * 0.3, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  /** Stonefly: slender, two long cerci, long antennae, wing pads. */
  private drawStonefly(g: CanvasRenderingContext2D, t: number, o: Organism): void {
    g.shadowColor = 'rgba(255, 220, 140, 0.45)';
    g.shadowBlur = 8;
    const stride = Math.sin(t * 7 + o.phase);
    const wave = Math.sin(t * 3 + o.phase);
    g.strokeStyle = '#e0b960';
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(-34, 0);
    g.quadraticCurveTo(-48, -4 + wave * 3, -62, -8 + wave * 5);
    g.moveTo(-34, 0);
    g.quadraticCurveTo(-48, 4 - wave * 3, -62, 8 - wave * 5);
    g.moveTo(22, -2);
    g.quadraticCurveTo(34, -6, 44, -14 + wave * 3);
    g.moveTo(22, 2);
    g.quadraticCurveTo(34, 6, 44, 14 - wave * 3);
    g.stroke();
    g.strokeStyle = '#caa04f';
    g.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      for (const s of [-1, 1]) {
        const ph = stride * (i % 2 ? 1 : -1) * s;
        const bx = 10 - i * 7;
        g.beginPath();
        g.moveTo(bx, s * 4);
        g.lineTo(bx + 2 + ph * 3, s * 12);
        g.lineTo(bx - 3 + ph * 4, s * 19);
        g.stroke();
      }
    }
    g.fillStyle = '#c9a04a';
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.ellipse(-8 - i * 3, 0, 3.4, 5.2 - i * 0.35, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.shadowBlur = 0;
    g.fillStyle = '#8a6a2a';
    for (let i = 0; i < 9; i += 2) g.fillRect(-10 - i * 3, -1, 2, 2);
    g.fillStyle = '#b48c3e';
    g.beginPath();
    g.ellipse(6, 0, 9, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#9c7832';
    g.beginPath();
    g.ellipse(2, 5, 5, 2.4, 0.4, 0, Math.PI * 2);
    g.ellipse(2, -5, 5, 2.4, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d2ad5a';
    g.beginPath();
    g.ellipse(18, 0, 5, 5.5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2a1e0c';
    g.beginPath();
    g.arc(19, -3.5, 1.6, 0, Math.PI * 2);
    g.arc(19, 3.5, 1.6, 0, Math.PI * 2);
    g.fill();
  }
}
