export type TitleChoice = 'continue' | 'campaign' | 'sandbox';

/** Opening screen shown while the 3D world streams in behind it. */
export class TitleScreen {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement, hasSave: boolean) {
    this.root = document.createElement('div');
    this.root.className = 'title-screen';
    this.root.innerHTML = `
      <div class="title-card glass">
        <h1>Project Canopy</h1>
        <p class="subtitle">Watershed restoration field survey</p>
        <p class="lede">A silted, sun-baked stream winds through cleared meadow. Shade it, stabilize its banks and
        aerate its riffles until sensitive species return.</p>
        <div class="title-actions">
          ${hasSave ? '<button data-choice="continue" class="primary">Continue survey</button>' : ''}
          <button data-choice="campaign" class="${hasSave ? '' : 'primary'}">New campaign
            <small>Seasons, storms, invasives and beavers. Six crew actions a day. Seven objectives.</small></button>
          <button data-choice="sandbox">Sandbox
            <small>Seasons only. Unlimited crew, no objectives or disturbances.</small></button>
        </div>
        <p class="loading-note muted small">Loading 3D watershed…</p>
      </div>`;
    parent.appendChild(this.root);
  }

  setLoaded(backend: string): void {
    const note = this.root.querySelector('.loading-note');
    if (note) note.textContent = `Renderer ready · ${backend}`;
  }

  choose(): Promise<TitleChoice> {
    return new Promise((resolve) => {
      this.root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((b) =>
        b.addEventListener('click', () => {
          this.root.classList.add('leaving');
          setTimeout(() => this.root.remove(), 450);
          resolve(b.dataset.choice as TitleChoice);
        }),
      );
    });
  }
}
