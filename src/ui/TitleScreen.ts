export type TitleChoice = 'continue' | 'naturalist' | 'expedition' | 'sandbox';

/** Opening screen shown while the 3D world streams in behind it. */
export class TitleScreen {
  private readonly root: HTMLElement;

  constructor(parent: HTMLElement, hasSave: boolean) {
    this.root = document.createElement('div');
    this.root.className = 'title-screen';
    this.root.innerHTML = `
      <div class="title-card glass">
        <h1>Project Canopy</h1>
        <p class="subtitle">A field naturalist's year in the north woods</p>
        <p class="lede">For forty years Maren Thorne kept the logbook of one New England valley, from the brook to the bald summit.
        She left her pages where she stopped, and one question she never answered. Learn to read the land, write down what you find,
        and work out what silenced the brook.</p>
        <div class="title-actions">
          ${hasSave ? '<button data-choice="continue" class="primary">Continue</button>' : ''}
          <button data-choice="naturalist" class="${hasSave ? '' : 'primary'}">Begin the field book
            <small>Explore, identify and solve the valley's seventeen mysteries. No deadlines.</small></button>
          <button data-choice="expedition">Restoration challenge
            <small>Heal the stream against the clock: storms, invasives, beavers and seven deadlines.</small></button>
          <button data-choice="sandbox">Sandbox
            <small>Seasons only. Wander and experiment.</small></button>
        </div>
        <p class="muted small">Everything you carry is in your pack, on <b>B</b>. Best with headphones.</p>
        ${matchMedia('(any-pointer: fine)').matches ? '' : '<p class="small needs-keys">You will need a keyboard, and a mouse or trackpad, to walk here. It will not work on a phone or tablet alone.</p>'}
        <p class="loading-note muted small">Loading 3D watershed…</p>
      </div>`;
    parent.appendChild(this.root);
  }

  setLoaded(backend: string): void {
    const note = this.root.querySelector('.loading-note');
    if (note) note.textContent = `Renderer ready · ${backend}`;
  }

  /** The valley cannot be drawn, so there is nothing to choose. */
  setFailed(): void {
    const note = this.root.querySelector('.loading-note');
    note?.classList.add('failed');
    if (note) note.textContent = 'The valley could not be loaded. Reload the page to try again. If it still fails, use an up-to-date Chrome or Edge on a laptop or desktop, with hardware acceleration switched on.';
    this.root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((b) => (b.disabled = true));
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
