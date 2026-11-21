export type TitleChoice = 'continue' | 'expedition' | 'sandbox';

/** Opening screen shown while the 3D world streams in behind it. */
export class TitleScreen {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement, hasSave: boolean) {
    this.root = document.createElement('div');
    this.root.className = 'title-screen';
    this.root.innerHTML = `
      <div class="title-card glass">
        <h1>Project Canopy</h1>
        <p class="subtitle">A watershed restoration expedition</p>
        <p class="lede">At the head of a quiet valley, a silted, sun-baked stream winds through cleared meadow.
        Walk its banks, read its soil and water, and coax it back to life: shade, stone, roots and time.</p>
        <div class="title-actions">
          ${hasSave ? '<button data-choice="continue" class="primary">Continue expedition</button>' : ''}
          <button data-choice="expedition" class="${hasSave ? '' : 'primary'}">New expedition
            <small>Seasons, storms, invasives and beavers. Seven objectives with deadlines.</small></button>
          <button data-choice="sandbox">Sandbox expedition
            <small>Seasons only. No deadlines or disturbances. Wander and experiment.</small></button>
        </div>
        <p class="muted small">Best with headphones.</p>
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
