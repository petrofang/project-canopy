import { soilCore } from '../sim/Diagnostics';
import type { Tile } from '../sim/Types';

const NEUTRAL_PAD = '#eadcb4';

/** Cobalt-chloride style moisture pad: blue (dry) → pink (wet). */
function moistureColor(m: number): string {
  const a = [62, 110, 196];
  const b = [226, 120, 168];
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * m));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Humus reagent pad: pale straw → deep umber with organic matter. */
function organicColor(o: number): string {
  const a = [228, 214, 168];
  const b = [70, 44, 22];
  const t = Math.min(1, o * 1.4);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export class LitmusOverlay {
  private raf = 0;

  render(container: HTMLElement, tile: Tile): void {
    cancelAnimationFrame(this.raf);
    const report = soilCore(tile);
    const isStream = tile.terrain === 'stream';
    container.innerHTML = `
      <div class="litmus">
        <div class="core-col">
          <div class="label">Soil core · 60 cm</div>
          <canvas class="core-canvas" width="120" height="300"></canvas>
        </div>
        <div class="strip-col">
          <div class="label">Test strip</div>
          <div class="strip">
            <div class="pad" data-pad="ph"><span>pH</span></div>
            <div class="pad" data-pad="moisture"><span>H₂O</span></div>
            <div class="pad" data-pad="organic"><span>OM</span></div>
          </div>
          <div class="ph-scale"><div class="ph-marker" style="left:0%"></div></div>
          <div class="ph-scale-labels"><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span></div>
        </div>
      </div>
      <dl class="readings">
        <dt>pH</dt><dd><b class="ph-value">—</b> <span class="muted">${report.phLabel}</span></dd>
        <dt>Moisture</dt><dd><div class="bar"><i style="width:${report.moisturePct}%;background:#4ea8de"></i></div>${report.moisturePct}%</dd>
        <dt>Organic</dt><dd><div class="bar"><i style="width:${report.organicPct}%;background:#9c6b3c"></i></div>${report.organicPct}%</dd>
        <dt>Nitrogen</dt><dd><div class="bar"><i style="width:${report.nitrogenPct}%;background:#7bc47f"></i></div>${report.nitrogenPct}%</dd>
        <dt>Sunlight</dt><dd><div class="bar"><i style="width:${report.sunlightPct}%;background:#f2c14e"></i></div>${report.sunlightPct}%</dd>
      </dl>
      <ul class="layers">${report.layers
        .map((l) => `<li><i style="background:${l.color}"></i><b>${l.name}</b> ${l.thicknessCm} cm · <span class="muted">${l.note}</span></li>`)
        .join('')}</ul>
      ${isStream ? '<p class="muted small">Streambed sediment core. Use the Kick-Net for water quality.</p>' : ''}`;

    const pads = container.querySelectorAll<HTMLElement>('.pad');
    pads.forEach((p) => (p.style.background = NEUTRAL_PAD));
    const strip = container.querySelector<HTMLElement>('.strip')!;
    strip.classList.remove('dipping');
    void strip.offsetWidth;
    strip.classList.add('dipping');

    const targets: Record<string, string> = {
      ph: report.phColor,
      moisture: moistureColor(tile.soil.moisture),
      organic: organicColor(tile.soil.organicMatter),
    };
    setTimeout(() => {
      pads.forEach((p, i) => {
        p.style.transitionDelay = `${i * 0.25}s`;
        p.style.background = targets[p.dataset.pad!];
      });
      const marker = container.querySelector<HTMLElement>('.ph-marker')!;
      marker.style.left = `${((report.ph - 4) / 4.5) * 100}%`;
    }, 650);

    const phValue = container.querySelector<HTMLElement>('.ph-value')!;
    const start = performance.now();
    const canvas = container.querySelector<HTMLCanvasElement>('.core-canvas')!;
    const animate = () => {
      const t = Math.min(1, (performance.now() - start) / 1300);
      const ease = 1 - Math.pow(1 - t, 3);
      phValue.textContent = (7 + (report.ph - 7) * ease).toFixed(2);
      this.drawCore(canvas, tile, ease);
      if (t < 1) this.raf = requestAnimationFrame(animate);
    };
    animate();
  }

  private drawCore(canvas: HTMLCanvasElement, tile: Tile, extract: number): void {
    const g = canvas.getContext('2d')!;
    const { width: W, height: H } = canvas;
    g.clearRect(0, 0, W, H);
    const report = soilCore(tile);
    const total = report.layers.reduce((s, l) => s + l.thicknessCm, 0);
    const coreW = 64;
    const x0 = (W - coreW) / 2;
    const top = 14 + (1 - extract) * (H - 20);

    g.save();
    g.beginPath();
    g.roundRect(x0, top, coreW, H - 24, 10);
    g.clip();
    let y = top;
    report.layers.forEach((layer, li) => {
      const h = (layer.thicknessCm / total) * (H - 24);
      g.fillStyle = layer.color;
      g.fillRect(x0, y, coreW, h + 1);
      // Grain, pebbles and roots.
      for (let i = 0; i < h * 1.4; i++) {
        const px = x0 + ((i * 37 + li * 11) % coreW);
        const py = y + ((i * 53 + li * 7) % Math.max(1, h));
        g.fillStyle = i % 3 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.08)';
        g.fillRect(px, py, 1.5, 1.5);
      }
      if (li >= 2) {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = 'rgba(160,150,135,0.8)';
          g.beginPath();
          g.ellipse(x0 + 10 + ((i * 23) % (coreW - 20)), y + 6 + ((i * 17) % Math.max(1, h - 10)), 4 + (i % 3), 3, i, 0, Math.PI * 2);
          g.fill();
        }
      }
      y += h;
    });
    if (tile.plants.length) {
      g.strokeStyle = 'rgba(232, 214, 176, 0.75)';
      g.lineWidth = 1.2;
      for (let r = 0; r < 4 + tile.plants.length * 3; r++) {
        g.beginPath();
        let rx = x0 + 8 + ((r * 19) % (coreW - 16));
        let ry = top;
        g.moveTo(rx, ry);
        for (let s = 0; s < 8; s++) {
          rx += Math.sin(r * 3 + s) * 4;
          ry += 10 + (r % 3) * 3;
          g.lineTo(rx, ry);
        }
        g.stroke();
      }
    }
    // Moisture sheen.
    const sheen = g.createLinearGradient(x0, 0, x0 + coreW, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.3, `rgba(200,230,255,${0.05 + tile.soil.moisture * 0.22})`);
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(x0, top, coreW, H);
    g.restore();

    g.strokeStyle = 'rgba(220, 230, 225, 0.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x0 - 3, top - 3, coreW + 6, H - 18, 12);
    g.stroke();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
  }
}
